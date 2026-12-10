import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImageManipulator from 'expo-image-manipulator';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { DEFAULT_CATEGORIES, type CategoryDefinition } from '@/lib/categories';
import { DEMO_LISTINGS, DEMO_CONVERSATIONS, DEMO_MESSAGES } from '@/lib/demoData';
import { haversineKm, isSafeMediaUrl, slugifyTitle } from '@/lib/format';
import { isValidUuid } from '@/lib/validation';
import { computeQuotaSummary, type QuotaSummary } from '@/lib/subscription';
import { screenListingLocally, type ModerationResult } from '@/lib/moderation';
import {
  buildImageDataUri,
  type EnhanceImageResponse,
  type StudioPresetId,
} from '@/lib/studioEnhancer';
import type {
  AdminDashboardData,
  AdminListingItem,
  AdminReportItem,
  AdminSubscriptionItem,
  AdminUserItem,
  ChatMessage,
  ConversationSummary,
  Listing,
  ListingSearchParams,
  ListingStatus,
  UserProfile,
} from '@/types/models';

export class AiModerationError extends Error {
  listingId?: string;
  category?: string;

  constructor(message: string, listingId?: string, category?: string) {
    super(message);
    this.name = 'AiModerationError';
    this.listingId = listingId;
    this.category = category;
  }
}

const CACHE_LISTINGS_KEY = 'bechde_cached_listings_v1';
const CACHE_CATEGORIES_KEY = 'bechde_cached_categories_v1';

interface TimedCacheEntry<T> {
  value: T;
  expiresAt: number;
}

let categoriesMemoryCache: TimedCacheEntry<CategoryDefinition[]> | null = null;
const listingMemoryCache = new Map<string, TimedCacheEntry<Listing>>();
const CATEGORY_TTL_MS = 120_000;
const LISTING_TTL_MS = 20_000;

function withTimeout<T>(promise: PromiseLike<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Request timed out')), timeoutMs);
    Promise.resolve(promise).then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export function invalidateListingCache(listingId?: string) {
  if (listingId) {
    listingMemoryCache.delete(listingId);
  } else {
    listingMemoryCache.clear();
  }
}

export async function getCachedListings(): Promise<Listing[]> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_LISTINGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Listing[]) : [];
  } catch {
    return [];
  }
}

interface RawSearchRow {
  id: string;
  seller_id: string;
  category_id: string;
  category_name: string;
  category_slug: string;
  subcategory: string;
  slug: string;
  title: string;
  description: string;
  price: number;
  is_negotiable: boolean;
  show_phone: boolean;
  condition: string;
  attributes: Record<string, string | number | boolean> | null;
  images: string[] | null;
  thumbnail_url: string | null;
  state: string;
  city: string;
  locality: string;
  latitude: number;
  longitude: number;
  status: ListingStatus;
  is_featured: boolean;
  views_count: number;
  created_at: string;
  seller_name: string;
  seller_avatar: string | null;
  seller_verified: boolean;
  distance_km: number | null;
}

function mapSearchRow(row: RawSearchRow): Listing {
  const images = Array.isArray(row.images) ? row.images : [];
  return {
    id: row.id,
    sellerId: row.seller_id,
    categoryId: row.category_id,
    categoryName: row.category_name,
    categorySlug: row.category_slug,
    subcategory: row.subcategory,
    slug: row.slug,
    title: row.title,
    description: row.description,
    price: row.price,
    isNegotiable: row.is_negotiable,
    showPhone: row.show_phone,
    condition: row.condition,
    attributes: row.attributes ?? {},
    images,
    thumbnailUrl: row.thumbnail_url || images[0] || '',
    state: row.state,
    city: row.city,
    locality: row.locality,
    latitude: row.latitude,
    longitude: row.longitude,
    status: row.status,
    isFeatured: row.is_featured,
    viewsCount: row.views_count,
    likesCount: 0,
    contactsCount: 0,
    createdAt: row.created_at,
    sellerName: row.seller_name,
    sellerAvatar: row.seller_avatar,
    sellerVerified: row.seller_verified,
    distanceKm: row.distance_km,
  };
}

export async function fetchCategories(): Promise<CategoryDefinition[]> {
  if (!supabase) return DEFAULT_CATEGORIES;
  const now = Date.now();
  if (categoriesMemoryCache && categoriesMemoryCache.expiresAt > now) {
    return categoriesMemoryCache.value;
  }
  try {
    const { data, error } = await supabase
      .from('categories')
      .select('*')
      .order('sort_order', { ascending: true });
    if (error || !data || data.length === 0) return DEFAULT_CATEGORIES;
    const mapped = data.map((c) => ({
      id: c.id,
      name: c.name,
      nameHi: c.name_hi,
      slug: c.slug,
      icon: c.icon,
      description: c.description ?? '',
      sortOrder: c.sort_order ?? 0,
      subcategories: Array.isArray(c.subcategories) ? c.subcategories : [],
      attributeSchema: Array.isArray(c.attribute_schema) ? c.attribute_schema : [],
    }));
    categoriesMemoryCache = { value: mapped, expiresAt: now + CATEGORY_TTL_MS };
    AsyncStorage.setItem(CACHE_CATEGORIES_KEY, JSON.stringify(mapped)).catch(() => {});
    return mapped;
  } catch {
    const cached = await AsyncStorage.getItem(CACHE_CATEGORIES_KEY).catch(() => null);
    if (cached) {
      try {
        return JSON.parse(cached) as CategoryDefinition[];
      } catch {
        // ignore invalid cache
      }
    }
    return DEFAULT_CATEGORIES;
  }
}

export async function searchListings(params: ListingSearchParams): Promise<Listing[]> {
  if (!supabase) {
    let items = [...DEMO_LISTINGS];
    if (params.query?.trim()) {
      const q = params.query.trim().toLowerCase();
      items = items.filter(
        (l) =>
          l.title.toLowerCase().includes(q) ||
          l.description.toLowerCase().includes(q) ||
          l.city.toLowerCase().includes(q) ||
          l.locality.toLowerCase().includes(q)
      );
    }
    if (params.categorySlug) {
      items = items.filter((l) => l.categorySlug === params.categorySlug);
    }
    if (params.subcategory) {
      items = items.filter((l) => l.subcategory === params.subcategory);
    }
    if (params.city && params.city.toLowerCase() !== 'all india') {
      items = items.filter((l) => l.city.toLowerCase() === params.city!.toLowerCase());
    }
    if (params.minPrice !== undefined) {
      items = items.filter((l) => l.price >= params.minPrice!);
    }
    if (params.maxPrice !== undefined) {
      items = items.filter((l) => l.price <= params.maxPrice!);
    }
    if (params.condition) {
      items = items.filter((l) => l.condition.toLowerCase() === params.condition!.toLowerCase());
    }
    if (params.latitude !== undefined && params.longitude !== undefined) {
      items = items.map((l) => ({
        ...l,
        distanceKm: haversineKm(params.latitude!, params.longitude!, l.latitude, l.longitude),
      }));
      if (params.radiusKm && params.radiusKm > 0) {
        items = items.filter((l) => (l.distanceKm ?? Infinity) <= params.radiusKm!);
      }
    }
    if (params.sort === 'price_asc') items.sort((a, b) => a.price - b.price);
    else if (params.sort === 'price_desc') items.sort((a, b) => b.price - a.price);
    else if (params.sort === 'nearest') items.sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
    return items;
  }

  try {
    const { data, error } = await withTimeout(
      supabase.rpc('search_listings', {
        p_query: params.query?.trim() || null,
        p_category_slug: params.categorySlug || null,
        p_subcategory: params.subcategory || null,
        p_city: params.city || null,
        p_min_price: params.minPrice ?? null,
        p_max_price: params.maxPrice ?? null,
        p_condition: params.condition || null,
        p_lat: params.latitude ?? null,
        p_lng: params.longitude ?? null,
        p_radius_km: params.radiusKm ?? null,
        p_sort: params.sort ?? 'newest',
        p_limit: params.limit ?? 24,
        p_offset: params.offset ?? 0,
      }),
      8000
    );
    if (error) throw error;
    const mapped = ((data as RawSearchRow[]) ?? []).map(mapSearchRow);
    if (!params.query && !params.categorySlug && (params.offset ?? 0) === 0) {
      AsyncStorage.setItem(CACHE_LISTINGS_KEY, JSON.stringify(mapped)).catch(() => {});
    }
    return mapped;
  } catch (err) {
    const cached = await AsyncStorage.getItem(CACHE_LISTINGS_KEY).catch(() => null);
    if (cached) {
      try {
        return JSON.parse(cached) as Listing[];
      } catch {
        // ignore invalid cache
      }
    }
    throw err;
  }
}

export async function fetchListingById(id: string): Promise<Listing | null> {
  if (!supabase) {
    return DEMO_LISTINGS.find((l) => l.id === id || l.slug === id) ?? null;
  }
  const now = Date.now();
  const cached = listingMemoryCache.get(id);
  if (cached && cached.expiresAt > now) {
    supabase.rpc('increment_listing_views', { p_listing_id: cached.value.id }).then(() => {}, () => {});
    return cached.value;
  }
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
  const query = supabase
    .from('listings')
    .select(
      `
      *,
      category:categories(id, name, slug),
      seller:profiles!listings_seller_id_fkey(id, name, avatar_url, is_verified, created_at)
    `
    );
  const { data, error } = await (isUuid ? query.eq('id', id) : query.eq('slug', id)).maybeSingle();

  if (error || !data) return null;

  supabase.rpc('increment_listing_views', { p_listing_id: data.id }).then(() => {}, () => {});

  let sellerPhone: string | null = null;
  if (data.show_phone) {
    const { data: phoneData } = await supabase.rpc('get_listing_seller_phone', {
      p_listing_id: data.id,
    });
    if (typeof phoneData === 'string' && phoneData.trim()) {
      sellerPhone = phoneData.trim();
    }
  }

  const images: string[] = Array.isArray(data.images) ? data.images : [];
  const listing: Listing = {
    id: data.id,
    sellerId: data.seller_id,
    categoryId: data.category_id,
    categoryName: data.category?.name ?? '',
    categorySlug: data.category?.slug ?? '',
    subcategory: data.subcategory,
    slug: data.slug,
    title: data.title,
    description: data.description,
    price: data.price,
    isNegotiable: data.is_negotiable,
    showPhone: data.show_phone,
    condition: data.condition,
    attributes: data.attributes ?? {},
    images,
    thumbnailUrl: data.thumbnail_url || images[0] || '',
    state: data.state,
    city: data.city,
    locality: data.locality,
    latitude: data.latitude,
    longitude: data.longitude,
    status: data.status,
    isFeatured: data.is_featured,
    aiVerified: Boolean(data.ai_verified),
    aiModerationStatus: data.ai_moderation_status ?? 'PENDING',
    aiModerationReason: data.ai_moderation_reason ?? null,
    aiProvider: data.ai_provider ?? null,
    viewsCount: data.views_count,
    likesCount: data.likes_count ?? 0,
    contactsCount: data.contacts_count ?? 0,
    createdAt: data.created_at,
    sellerName: data.seller?.name ?? 'BechDe Seller',
    sellerAvatar: data.seller?.avatar_url ?? null,
    sellerVerified: Boolean(data.seller?.is_verified),
    sellerPhone,
    sellerMemberSince: data.seller?.created_at
      ? new Date(data.seller.created_at).getFullYear().toString()
      : '2026',
    distanceKm: null,
  };
  listingMemoryCache.set(data.id, { value: listing, expiresAt: now + LISTING_TTL_MS });
  if (data.slug) {
    listingMemoryCache.set(data.slug, { value: listing, expiresAt: now + LISTING_TTL_MS });
  }
  return listing;
}

export async function fetchSellerProfileAndListings(sellerId: string): Promise<{
  profile: UserProfile | null;
  listings: Listing[];
}> {
  if (!supabase) {
    const sellerListings = DEMO_LISTINGS.filter((l) => l.sellerId === sellerId);
    const first = sellerListings[0];
    return {
      profile: first
        ? {
            id: sellerId,
            name: first.sellerName,
            email: null,
            phone: null,
            avatarUrl: first.sellerAvatar,
            bio: 'Trusted local seller on BechDe.',
            city: first.city,
            state: first.state,
            isVerified: first.sellerVerified,
            isBanned: false,
            role: 'USER',
            preferredLang: 'en',
            createdAt: first.createdAt,
          }
        : null,
      listings: sellerListings,
    };
  }

  if (!isValidUuid(sellerId)) {
    return { profile: null, listings: [] };
  }

  const [{ data: pData }, { data: lData }] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, name, avatar_url, bio, city, state, is_verified, is_banned, role, preferred_lang, created_at')
      .eq('id', sellerId)
      .maybeSingle(),
    supabase
      .from('listings')
      .select('*, category:categories(name, slug)')
      .eq('seller_id', sellerId)
      .eq('status', 'ACTIVE')
      .order('created_at', { ascending: false }),
  ]);

  const profile: UserProfile | null = pData
    ? {
        id: pData.id,
        name: pData.name,
        email: null,
        phone: null,
        avatarUrl: pData.avatar_url,
        bio: pData.bio,
        city: pData.city,
        state: pData.state,
        isVerified: pData.is_verified,
        isBanned: pData.is_banned,
        role: pData.role,
        preferredLang: pData.preferred_lang,
        createdAt: pData.created_at,
      }
    : null;

  const listings: Listing[] = (lData ?? []).map((row) => {
    const images: string[] = Array.isArray(row.images) ? row.images : [];
    return {
      id: row.id,
      sellerId: row.seller_id,
      categoryId: row.category_id,
      categoryName: row.category?.name ?? '',
      categorySlug: row.category?.slug ?? '',
      subcategory: row.subcategory,
      slug: row.slug,
      title: row.title,
      description: row.description,
      price: row.price,
      isNegotiable: row.is_negotiable,
      showPhone: row.show_phone,
      condition: row.condition,
      attributes: row.attributes ?? {},
      images,
      thumbnailUrl: row.thumbnail_url || images[0] || '',
      state: row.state,
      city: row.city,
      locality: row.locality,
      latitude: row.latitude,
      longitude: row.longitude,
      status: row.status,
      isFeatured: row.is_featured,
      aiVerified: Boolean(row.ai_verified),
      aiModerationStatus: row.ai_moderation_status ?? 'PENDING',
      aiModerationReason: row.ai_moderation_reason ?? null,
      aiProvider: row.ai_provider ?? null,
      viewsCount: row.views_count,
      likesCount: row.likes_count ?? 0,
      contactsCount: row.contacts_count ?? 0,
      createdAt: row.created_at,
      sellerName: profile?.name ?? 'BechDe Seller',
      sellerAvatar: profile?.avatarUrl ?? null,
      sellerVerified: Boolean(profile?.isVerified),
      distanceKm: null,
    };
  });

  return { profile, listings };
}

export async function compressAndUploadImage(
  localUri: string,
  userId: string,
  bucket: 'listing-images' | 'avatars' = 'listing-images'
): Promise<string> {
  if (!supabase) {
    return localUri;
  }

  const manipulated = await ImageManipulator.manipulateAsync(
    localUri,
    [{ resize: { width: bucket === 'avatars' ? 512 : 1280 } }],
    { compress: 0.78, format: ImageManipulator.SaveFormat.JPEG }
  );

  const response = await fetch(manipulated.uri);
  const arrayBuffer = await response.arrayBuffer();
  const filePath = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;

  const { error } = await supabase.storage.from(bucket).upload(filePath, arrayBuffer, {
    contentType: 'image/jpeg',
    upsert: false,
  });
  if (error) throw error;

  const { data } = supabase.storage.from(bucket).getPublicUrl(filePath);
  return data.publicUrl;
}

export async function createOrUpdateListing(
  userId: string,
  payload: {
    id?: string;
    title: string;
    description: string;
    price: number;
    isNegotiable: boolean;
    showPhone: boolean;
    condition: string;
    categoryId: string;
    subcategory: string;
    attributes: Record<string, string | number | boolean>;
    images: string[];
    state: string;
    city: string;
    locality: string;
    latitude: number;
    longitude: number;
  }
): Promise<Listing> {
  if (!supabase) {
    throw new Error('Configure Supabase in .env to publish live ads to the marketplace.');
  }

  const localScreen = screenListingLocally({
    title: payload.title,
    description: payload.description,
    price: payload.price,
    subcategory: payload.subcategory,
  });
  if (!localScreen.approved) {
    throw new AiModerationError(localScreen.reason, payload.id, localScreen.category);
  }

  const uploadedUrls = await Promise.all(
    payload.images.map(async (uri) => {
      if (!isSafeMediaUrl(uri)) {
        throw new Error('Listing media must use safe HTTPS or local image URIs.');
      }
      const resolvedUrl = uri.startsWith('https://')
        ? uri
        : await compressAndUploadImage(uri, userId, 'listing-images');
      if (!resolvedUrl.startsWith('https://')) {
        throw new Error('Listing media upload must produce an HTTPS URL.');
      }
      return resolvedUrl;
    })
  );

  const record = {
    seller_id: userId,
    category_id: payload.categoryId,
    subcategory: payload.subcategory,
    title: payload.title.trim(),
    description: payload.description.trim(),
    price: Math.round(payload.price),
    is_negotiable: payload.isNegotiable,
    show_phone: payload.showPhone,
    condition: payload.condition,
    attributes: payload.attributes,
    images: uploadedUrls,
    thumbnail_url: uploadedUrls[0] ?? null,
    state: payload.state,
    city: payload.city,
    locality: payload.locality,
    latitude: payload.latitude,
    longitude: payload.longitude,
  };

  let targetId: string;

  if (payload.id) {
    const { data, error } = await supabase
      .from('listings')
      .update(record)
      .eq('id', payload.id)
      .eq('seller_id', userId)
      .select('id')
      .single();
    if (error) throw error;
    targetId = data.id;
  } else {
    const slug = slugifyTitle(payload.title);
    const { data, error } = await supabase
      .from('listings')
      .insert({ ...record, slug, status: 'PENDING' })
      .select('id')
      .single();
    if (error) {
      if (error.message?.includes('AD_LIMIT_REACHED')) {
        throw new Error('AD_LIMIT_REACHED');
      }
      throw error;
    }
    targetId = data.id;
  }

  invalidateListingCache(targetId);

  const { data: modData, error: modError } = await supabase.functions.invoke<ModerationResult>(
    'moderate-listing',
    {
      body: { listingId: targetId },
    }
  );

  if (modError) {
    throw new AiModerationError(
      'Ad saved for review, but AI verification could not complete right now. Please try again in My Ads.',
      targetId
    );
  }

  if (!modData?.approved) {
    throw new AiModerationError(
      modData?.reason || 'Your ad did not pass BechDe AI safety verification.',
      targetId,
      modData?.category
    );
  }

  invalidateListingCache(targetId);
  const verifiedListing = await fetchListingById(targetId);
  if (!verifiedListing) throw new Error('Listing verified but could not reload.');
  return verifiedListing;
}

export async function fetchMyListings(userId: string, status: ListingStatus): Promise<Listing[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('listings')
    .select('*, category:categories(name, slug)')
    .eq('seller_id', userId)
    .eq('status', status)
    .order('created_at', { ascending: false });
  if (error) throw error;

  return (data ?? []).map((row) => {
    const images: string[] = Array.isArray(row.images) ? row.images : [];
    return {
      id: row.id,
      sellerId: row.seller_id,
      categoryId: row.category_id,
      categoryName: row.category?.name ?? '',
      categorySlug: row.category?.slug ?? '',
      subcategory: row.subcategory,
      slug: row.slug,
      title: row.title,
      description: row.description,
      price: row.price,
      isNegotiable: row.is_negotiable,
      showPhone: row.show_phone,
      condition: row.condition,
      attributes: row.attributes ?? {},
      images,
      thumbnailUrl: row.thumbnail_url || images[0] || '',
      state: row.state,
      city: row.city,
      locality: row.locality,
      latitude: row.latitude,
      longitude: row.longitude,
      status: row.status,
      isFeatured: row.is_featured,
      aiVerified: Boolean(row.ai_verified),
      aiModerationStatus: row.ai_moderation_status ?? 'PENDING',
      aiModerationReason: row.ai_moderation_reason ?? null,
      aiProvider: row.ai_provider ?? null,
      viewsCount: row.views_count,
      likesCount: row.likes_count ?? 0,
      contactsCount: row.contacts_count ?? 0,
      createdAt: row.created_at,
      sellerName: 'You',
      sellerAvatar: null,
      sellerVerified: false,
      distanceKm: null,
    };
  });
}

export async function incrementListingContacts(listingId: string): Promise<void> {
  if (!supabase) return;
  await supabase.rpc('increment_listing_contacts', { p_listing_id: listingId }).then(
    () => {},
    () => {}
  );
}

export async function updateListingStatus(
  listingId: string,
  userId: string,
  status: ListingStatus
): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase
    .from('listings')
    .update({ status })
    .eq('id', listingId)
    .eq('seller_id', userId);
  if (error) throw error;
}

export async function fetchWishlistListings(userId: string): Promise<Listing[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('wishlists')
    .select(
      `
      listing:listings(
        *,
        category:categories(name, slug),
        seller:profiles!listings_seller_id_fkey(name, avatar_url, is_verified)
      )
    `
    )
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw error;

  const results: Listing[] = [];
  for (const row of data ?? []) {
    const l = (row as unknown as { listing: Record<string, unknown> | null }).listing;
    if (!l || l.status !== 'ACTIVE') continue;
    const images = Array.isArray(l.images) ? (l.images as string[]) : [];
    const cat = l.category as { name?: string; slug?: string } | null;
    const seller = l.seller as { name?: string; avatar_url?: string | null; is_verified?: boolean } | null;
    results.push({
      id: String(l.id),
      sellerId: String(l.seller_id),
      categoryId: String(l.category_id),
      categoryName: cat?.name ?? '',
      categorySlug: cat?.slug ?? '',
      subcategory: String(l.subcategory ?? ''),
      slug: String(l.slug ?? ''),
      title: String(l.title ?? ''),
      description: String(l.description ?? ''),
      price: Number(l.price ?? 0),
      isNegotiable: Boolean(l.is_negotiable),
      showPhone: Boolean(l.show_phone),
      condition: String(l.condition ?? ''),
      attributes: (l.attributes as Record<string, string | number | boolean>) ?? {},
      images,
      thumbnailUrl: String(l.thumbnail_url || images[0] || ''),
      state: String(l.state ?? ''),
      city: String(l.city ?? ''),
      locality: String(l.locality ?? ''),
      latitude: Number(l.latitude ?? 0),
      longitude: Number(l.longitude ?? 0),
      status: l.status as ListingStatus,
      isFeatured: Boolean(l.is_featured),
      viewsCount: Number(l.views_count ?? 0),
      likesCount: Number(l.likes_count ?? 0),
      contactsCount: Number(l.contacts_count ?? 0),
      createdAt: String(l.created_at),
      sellerName: seller?.name ?? 'BechDe Seller',
      sellerAvatar: seller?.avatar_url ?? null,
      sellerVerified: Boolean(seller?.is_verified),
      distanceKm: null,
    });
  }
  return results;
}

export async function fetchConversations(userId: string): Promise<ConversationSummary[]> {
  if (!supabase) return DEMO_CONVERSATIONS;
  if (!isValidUuid(userId)) return [];
  const { data, error } = await supabase
    .from('conversations')
    .select(
      `
      *,
      listing:listings(id, title, price, thumbnail_url, status),
      buyer:profiles!conversations_buyer_id_fkey(id, name, avatar_url, is_verified),
      seller:profiles!conversations_seller_id_fkey(id, name, avatar_url, is_verified)
    `
    )
    .or(`buyer_id.eq.${userId},seller_id.eq.${userId}`)
    .order('last_message_at', { ascending: false });

  if (error) throw error;

  return (data ?? []).map((row) => {
    const isBuyer = row.buyer_id === userId;
    const other = isBuyer ? row.seller : row.buyer;
    return {
      id: row.id,
      listingId: row.listing_id,
      buyerId: row.buyer_id,
      sellerId: row.seller_id,
      lastMessageText: row.last_message_text || 'Started a conversation',
      lastMessageAt: row.last_message_at,
      unreadCount: isBuyer ? row.buyer_unread : row.seller_unread,
      isBuyer,
      listingTitle: row.listing?.title ?? 'Listing',
      listingPrice: row.listing?.price ?? 0,
      listingThumbnail: row.listing?.thumbnail_url ?? '',
      listingStatus: row.listing?.status ?? 'ACTIVE',
      otherUserId: other?.id ?? '',
      otherUserName: other?.name ?? 'BechDe User',
      otherUserAvatar: other?.avatar_url ?? null,
      otherUserVerified: Boolean(other?.is_verified),
    };
  });
}

export async function startOrOpenChat(listingId: string): Promise<string> {
  if (!supabase) {
    return DEMO_CONVERSATIONS[0].id;
  }
  const { data, error } = await supabase.rpc('get_or_create_conversation', {
    p_listing_id: listingId,
  });
  if (error) throw error;
  return String(data);
}

export async function fetchMessages(conversationId: string): Promise<ChatMessage[]> {
  if (!supabase) {
    return DEMO_MESSAGES[conversationId] ?? [];
  }
  const { data, error } = await supabase
    .from('messages')
    .select('*')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true });
  if (error) throw error;

  return (data ?? []).map((m) => ({
    id: m.id,
    conversationId: m.conversation_id,
    senderId: m.sender_id,
    type: m.type,
    content: m.content,
    imageUrl: m.image_url,
    offerAmount: m.offer_amount,
    offerStatus: m.offer_status,
    isRead: m.is_read,
    createdAt: m.created_at,
  }));
}

export async function sendMessage(params: {
  conversationId: string;
  type: 'TEXT' | 'IMAGE' | 'OFFER';
  content?: string;
  imageUrl?: string;
  offerAmount?: number;
}): Promise<ChatMessage> {
  if (!supabase) {
    throw new Error('Configure Supabase in .env to send live chat messages.');
  }
  const { data, error } = await supabase.rpc('send_chat_message', {
    p_conversation_id: params.conversationId,
    p_type: params.type,
    p_content: params.content ?? '',
    p_image_url: params.imageUrl ?? null,
    p_offer_amount: params.offerAmount ?? null,
  });
  if (error) throw error;
  return {
    id: data.id,
    conversationId: data.conversation_id,
    senderId: data.sender_id,
    type: data.type,
    content: data.content,
    imageUrl: data.image_url,
    offerAmount: data.offer_amount,
    offerStatus: data.offer_status,
    isRead: data.is_read,
    createdAt: data.created_at,
  };
}

export async function respondToOffer(messageId: string, action: 'ACCEPTED' | 'REJECTED'): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.rpc('respond_to_offer', {
    p_message_id: messageId,
    p_action: action,
  });
  if (error) throw error;
}

export async function markConversationRead(conversationId: string): Promise<void> {
  if (!supabase) return;
  await supabase.rpc('mark_conversation_read', { p_conversation_id: conversationId });
}

export async function reportContent(params: {
  reporterId: string;
  listingId?: string;
  reportedUserId?: string;
  reason: string;
  details: string;
}): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('reports').insert({
    reporter_id: params.reporterId,
    listing_id: params.listingId ?? null,
    reported_user_id: params.reportedUserId ?? null,
    reason: params.reason,
    details: params.details,
  });
  if (error) throw error;
}

export async function blockUser(blockerId: string, blockedId: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('blocked_users').upsert({
    blocker_id: blockerId,
    blocked_id: blockedId,
  });
  if (error) throw error;
}

export async function fetchBlockedSellers(
  blockerId: string
): Promise<{ id: string; name: string; city: string }[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('blocked_users')
    .select('blocked_id, profiles:blocked_id(name, city)')
    .eq('blocker_id', blockerId);
  if (error || !data) return [];
  return data.map((row: Record<string, unknown>) => {
    const prof = (row.profiles as { name?: string; city?: string } | null) ?? null;
    return {
      id: String(row.blocked_id),
      name: prof?.name || 'BechDe Seller',
      city: prof?.city || 'India',
    };
  });
}

export async function unblockUser(blockerId: string, blockedId: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase
    .from('blocked_users')
    .delete()
    .eq('blocker_id', blockerId)
    .eq('blocked_id', blockedId);
  if (error) throw error;
}

export async function deleteMyAccount(): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.rpc('delete_my_account');
  if (error) throw error;
  await supabase.auth.signOut();
}

export async function fetchMyQuota(): Promise<QuotaSummary> {
  if (!supabase) {
    return computeQuotaSummary(1, null);
  }
  const { data, error } = await supabase.rpc('get_my_quota');
  if (error) throw error;

  const row = (data ?? {}) as {
    free_limit?: number;
    ads_used_30d?: number;
    extra_ad_quota?: number;
    total_ad_limit?: number;
    ads_remaining?: number;
    has_active_plan?: boolean;
    boost_quota?: number;
    boosts_used?: number;
    boosts_remaining?: number;
    expires_at?: string | null;
    pending_subscription?: {
      id: string;
      payment_ref: string | null;
      created_at: string;
    } | null;
  };

  return {
    freeLimit: row.free_limit ?? 3,
    adsUsed30d: row.ads_used_30d ?? 0,
    extraAdQuota: row.extra_ad_quota ?? 0,
    totalAdLimit: row.total_ad_limit ?? 3,
    adsRemaining: row.ads_remaining ?? 3,
    hasActivePlan: Boolean(row.has_active_plan),
    boostQuota: row.boost_quota ?? 0,
    boostsUsed: row.boosts_used ?? 0,
    boostsRemaining: row.boosts_remaining ?? 0,
    expiresAt: row.expires_at ?? null,
    pendingSubscription: row.pending_subscription
      ? {
          id: row.pending_subscription.id,
          paymentRef: row.pending_subscription.payment_ref,
          createdAt: row.pending_subscription.created_at,
        }
      : null,
  };
}

export async function submitUpiSubscription(utr: string): Promise<void> {
  if (!supabase) {
    throw new Error('Configure Supabase in .env to submit subscription payments.');
  }
  const { error } = await supabase.rpc('submit_upi_subscription', {
    p_utr: utr.trim(),
  });
  if (error) throw error;
}

export async function boostListingToTop(listingId: string): Promise<{ boostsRemaining: number }> {
  if (!supabase) {
    throw new Error('Configure Supabase in .env to boost listings.');
  }
  const { data, error } = await supabase.rpc('boost_listing', {
    p_listing_id: listingId,
  });
  if (error) {
    if (error.message?.includes('BOOST_LIMIT_REACHED')) {
      throw new Error('BOOST_LIMIT_REACHED');
    }
    throw error;
  }
  invalidateListingCache(listingId);
  const res = (data ?? {}) as { boosts_remaining?: number };
  return {
    boostsRemaining: res.boosts_remaining ?? 0,
  };
}

export async function enhanceListingImage(params: {
  imageUri: string;
  preset: StudioPresetId;
  categoryHint?: string;
}): Promise<{ dataUri: string; provider: string }> {
  if (!supabase) {
    throw new Error('Configure Supabase in .env to use AI Studio Background (Beta).');
  }

  const manipulated = await ImageManipulator.manipulateAsync(
    params.imageUri,
    [{ resize: { width: 1024 } }],
    { compress: 0.84, format: ImageManipulator.SaveFormat.JPEG, base64: true }
  );

  if (!manipulated.base64) {
    throw new Error('Could not prepare photo for studio enhancement.');
  }

  const { data, error } = await supabase.functions.invoke<EnhanceImageResponse>(
    'enhance-listing-image',
    {
      body: {
        imageBase64: manipulated.base64,
        mimeType: 'image/jpeg',
        preset: params.preset,
        categoryHint: params.categoryHint,
      },
    }
  );

  if (error) {
    throw new Error('Unable to reach AI Studio service right now.');
  }

  if (!data?.ok || !data.enhancedBase64) {
    throw new Error(data?.message || 'AI Studio enhancement could not complete.');
  }

  return {
    dataUri: buildImageDataUri(data.enhancedBase64, data.mimeType || 'image/png'),
    provider: data.provider || 'bechde-studio-beta',
  };
}

export async function fetchAdminDashboard(): Promise<AdminDashboardData> {
  if (!supabase) {
    throw new Error('Configure Supabase in .env to access Admin Controls.');
  }
  const { data, error } = await supabase.rpc('admin_get_dashboard');
  if (error) throw error;

  const raw = (data ?? {}) as {
    metrics?: Record<string, number>;
    listings?: Record<string, unknown>[];
    subscriptions?: Record<string, unknown>[];
    reports?: Record<string, unknown>[];
    users?: Record<string, unknown>[];
  };

  const m = raw.metrics ?? {};
  return {
    metrics: {
      totalUsers: m.total_users ?? 0,
      verifiedUsers: m.verified_users ?? 0,
      bannedUsers: m.banned_users ?? 0,
      activeListings: m.active_listings ?? 0,
      pendingListings: m.pending_listings ?? 0,
      rejectedListings: m.rejected_listings ?? 0,
      pendingSubscriptions: m.pending_subscriptions ?? 0,
      activeSubscriptions: m.active_subscriptions ?? 0,
      openReports: m.open_reports ?? 0,
    },
    listings: (raw.listings ?? []).map(
      (r): AdminListingItem => ({
        id: String(r.id),
        title: String(r.title ?? ''),
        price: Number(r.price ?? 0),
        city: String(r.city ?? ''),
        subcategory: String(r.subcategory ?? ''),
        status: (r.status as ListingStatus) ?? 'PENDING',
        isFeatured: Boolean(r.is_featured),
        aiVerified: Boolean(r.ai_verified),
        aiModerationStatus:
          (r.ai_moderation_status as AdminListingItem['aiModerationStatus']) ?? 'PENDING',
        aiModerationReason: r.ai_moderation_reason ? String(r.ai_moderation_reason) : null,
        aiProvider: r.ai_provider ? String(r.ai_provider) : null,
        thumbnailUrl: String(r.thumbnail_url ?? ''),
        sellerId: String(r.seller_id ?? ''),
        sellerName: String(r.seller_name ?? 'Member'),
        createdAt: String(r.created_at ?? ''),
      })
    ),
    subscriptions: (raw.subscriptions ?? []).map(
      (s): AdminSubscriptionItem => ({
        id: String(s.id),
        userId: String(s.user_id ?? ''),
        userName: String(s.user_name ?? 'Member'),
        userEmail: s.user_email ? String(s.user_email) : null,
        userPhone: s.user_phone ? String(s.user_phone) : null,
        planName: String(s.plan_name ?? 'BechDe Pro Monthly'),
        priceInr: Number(s.price_inr ?? 59),
        status: (s.status as AdminSubscriptionItem['status']) ?? 'PENDING_PAYMENT',
        paymentMethod: (s.payment_method as AdminSubscriptionItem['paymentMethod']) ?? 'UPI',
        paymentRef: s.payment_ref ? String(s.payment_ref) : null,
        startsAt: s.starts_at ? String(s.starts_at) : null,
        expiresAt: s.expires_at ? String(s.expires_at) : null,
        createdAt: String(s.created_at ?? ''),
      })
    ),
    reports: (raw.reports ?? []).map(
      (r): AdminReportItem => ({
        id: String(r.id),
        reason: String(r.reason ?? ''),
        details: String(r.details ?? ''),
        status: (r.status as AdminReportItem['status']) ?? 'OPEN',
        listingId: r.listing_id ? String(r.listing_id) : null,
        listingTitle: r.listing_title ? String(r.listing_title) : null,
        reportedUserId: r.reported_user_id ? String(r.reported_user_id) : null,
        reportedUserName: r.reported_user_name ? String(r.reported_user_name) : null,
        reporterName: String(r.reporter_name ?? 'User'),
        createdAt: String(r.created_at ?? ''),
      })
    ),
    users: (raw.users ?? []).map(
      (u): AdminUserItem => ({
        id: String(u.id),
        name: String(u.name ?? 'Member'),
        email: u.email ? String(u.email) : null,
        phone: u.phone ? String(u.phone) : null,
        city: String(u.city ?? ''),
        role: u.role === 'ADMIN' ? 'ADMIN' : 'USER',
        isVerified: Boolean(u.is_verified),
        isBanned: Boolean(u.is_banned),
        listingCount: Number(u.listing_count ?? 0),
        createdAt: String(u.created_at ?? ''),
      })
    ),
  };
}

export async function adminReviewListing(
  listingId: string,
  action: 'APPROVE' | 'REJECT' | 'TOGGLE_FEATURE' | 'DELETE',
  reason?: string
): Promise<void> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { error } = await supabase.rpc('admin_review_listing', {
    p_listing_id: listingId,
    p_action: action,
    p_reason: reason ?? null,
  });
  if (error) throw error;
  invalidateListingCache(listingId);
}

export async function adminReviewSubscription(
  subscriptionId: string,
  action: 'APPROVE' | 'REJECT'
): Promise<void> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { error } = await supabase.rpc('admin_review_subscription', {
    p_subscription_id: subscriptionId,
    p_action: action,
  });
  if (error) throw error;
}

export async function adminUpdateUser(
  targetUserId: string,
  action: 'VERIFY' | 'UNVERIFY' | 'BAN' | 'UNBAN' | 'PROMOTE_ADMIN' | 'DEMOTE_USER'
): Promise<void> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { error } = await supabase.rpc('admin_update_user', {
    p_target_user_id: targetUserId,
    p_action: action,
  });
  if (error) throw error;
}

export async function adminResolveReport(
  reportId: string,
  status: 'OPEN' | 'RESOLVED' | 'DISMISSED'
): Promise<void> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { error } = await supabase.rpc('admin_resolve_report', {
    p_report_id: reportId,
    p_status: status,
  });
  if (error) throw error;
}

export { isSupabaseConfigured };
