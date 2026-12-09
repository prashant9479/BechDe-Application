export interface UserProfile {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  avatarUrl: string | null;
  bio: string | null;
  city: string;
  state: string;
  isVerified: boolean;
  isBanned: boolean;
  role: 'USER' | 'ADMIN';
  preferredLang: 'en' | 'hi';
  createdAt: string;
}

export type ListingStatus = 'ACTIVE' | 'SOLD' | 'PENDING' | 'REJECTED' | 'DELETED';

export interface Listing {
  id: string;
  sellerId: string;
  categoryId: string;
  categoryName: string;
  categorySlug: string;
  subcategory: string;
  slug: string;
  title: string;
  description: string;
  price: number;
  isNegotiable: boolean;
  showPhone: boolean;
  condition: string;
  attributes: Record<string, string | number | boolean>;
  images: string[];
  thumbnailUrl: string;
  state: string;
  city: string;
  locality: string;
  latitude: number;
  longitude: number;
  status: ListingStatus;
  isFeatured: boolean;
  aiVerified?: boolean;
  aiModerationStatus?: 'PENDING' | 'APPROVED' | 'REJECTED';
  aiModerationReason?: string | null;
  aiProvider?: string | null;
  viewsCount: number;
  likesCount: number;
  contactsCount: number;
  createdAt: string;
  sellerName: string;
  sellerAvatar: string | null;
  sellerVerified: boolean;
  sellerPhone?: string | null;
  sellerMemberSince?: string;
  distanceKm: number | null;
}

export interface ListingSearchParams {
  query?: string;
  categorySlug?: string;
  subcategory?: string;
  city?: string;
  minPrice?: number;
  maxPrice?: number;
  condition?: string;
  latitude?: number;
  longitude?: number;
  radiusKm?: number;
  sort?: 'newest' | 'price_asc' | 'price_desc' | 'nearest';
  limit?: number;
  offset?: number;
}

export interface ConversationSummary {
  id: string;
  listingId: string;
  buyerId: string;
  sellerId: string;
  lastMessageText: string;
  lastMessageAt: string;
  unreadCount: number;
  isBuyer: boolean;
  listingTitle: string;
  listingPrice: number;
  listingThumbnail: string;
  listingStatus: ListingStatus;
  otherUserId: string;
  otherUserName: string;
  otherUserAvatar: string | null;
  otherUserVerified: boolean;
}

export type MessageType = 'TEXT' | 'IMAGE' | 'OFFER' | 'SYSTEM';
export type OfferStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'COUNTERED';

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  type: MessageType;
  content: string;
  imageUrl: string | null;
  offerAmount: number | null;
  offerStatus: OfferStatus | null;
  isRead: boolean;
  createdAt: string;
}

export interface AdminMetrics {
  totalUsers: number;
  verifiedUsers: number;
  bannedUsers: number;
  activeListings: number;
  pendingListings: number;
  rejectedListings: number;
  pendingSubscriptions: number;
  activeSubscriptions: number;
  openReports: number;
}

export interface AdminListingItem {
  id: string;
  title: string;
  price: number;
  city: string;
  subcategory: string;
  status: ListingStatus;
  isFeatured: boolean;
  aiVerified: boolean;
  aiModerationStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
  aiModerationReason: string | null;
  aiProvider: string | null;
  thumbnailUrl: string;
  sellerId: string;
  sellerName: string;
  createdAt: string;
}

export interface AdminSubscriptionItem {
  id: string;
  userId: string;
  userName: string;
  userEmail: string | null;
  userPhone: string | null;
  planName: string;
  priceInr: number;
  status: 'PENDING_PAYMENT' | 'ACTIVE' | 'REJECTED' | 'EXPIRED';
  paymentMethod: 'UPI' | 'PLAY_BILLING';
  paymentRef: string | null;
  startsAt: string | null;
  expiresAt: string | null;
  createdAt: string;
}

export interface AdminReportItem {
  id: string;
  reason: string;
  details: string;
  status: 'OPEN' | 'RESOLVED' | 'DISMISSED';
  listingId: string | null;
  listingTitle: string | null;
  reportedUserId: string | null;
  reportedUserName: string | null;
  reporterName: string;
  createdAt: string;
}

export interface AdminUserItem {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  city: string;
  role: 'USER' | 'ADMIN';
  isVerified: boolean;
  isBanned: boolean;
  listingCount: number;
  createdAt: string;
}

export interface AdminDashboardData {
  metrics: AdminMetrics;
  listings: AdminListingItem[];
  subscriptions: AdminSubscriptionItem[];
  reports: AdminReportItem[];
  users: AdminUserItem[];
}
