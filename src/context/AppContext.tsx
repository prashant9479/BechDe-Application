import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Network from 'expo-network';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { DICTIONARY, type AppLanguage } from '@/lib/i18n';
import { DEFAULT_LOCATION, type SelectedLocation } from '@/lib/locations';
import { DEFAULT_CATEGORIES, type CategoryDefinition } from '@/lib/categories';
import { fetchCategories, fetchConversations } from '@/lib/api';
import type { UserProfile } from '@/types/models';

const LOCATION_STORAGE_KEY = 'bechde_selected_location_v1';
const LANG_STORAGE_KEY = 'bechde_language_v1';

interface AppContextValue {
  userId: string | null;
  profile: UserProfile | null;
  authLoading: boolean;
  isDemoMode: boolean;
  isOffline: boolean;
  language: AppLanguage;
  t: Record<keyof typeof DICTIONARY.en, string>;
  setLanguage: (lang: AppLanguage) => Promise<void>;
  location: SelectedLocation;
  setLocation: (loc: SelectedLocation) => Promise<void>;
  categories: CategoryDefinition[];
  wishlistIds: Set<string>;
  toggleWishlist: (listingId: string) => Promise<boolean>;
  unreadChatsCount: number;
  refreshUnreadCount: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [userId, setUserId] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(Boolean(supabase));
  const [isOffline, setIsOffline] = useState(false);
  const [language, setLanguageState] = useState<AppLanguage>('en');
  const [location, setLocationState] = useState<SelectedLocation>(DEFAULT_LOCATION);
  const [categories, setCategories] = useState<CategoryDefinition[]>(DEFAULT_CATEGORIES);
  const [wishlistIds, setWishlistIds] = useState<Set<string>>(new Set());
  const [unreadChatsCount, setUnreadChatsCount] = useState(0);

  const fetchUserProfile = useCallback(async (uid: string) => {
    if (!supabase) return;
    const [{ data: rawProfile }, { data: w }] = await Promise.all([
      supabase.rpc('get_my_profile').maybeSingle(),
      supabase.from('wishlists').select('listing_id').eq('user_id', uid),
    ]);
    const p = Array.isArray(rawProfile) ? rawProfile[0] : rawProfile;
    if (p) {
      setProfile({
        id: p.id,
        name: p.name,
        email: p.email,
        phone: p.phone,
        avatarUrl: p.avatar_url,
        bio: p.bio,
        city: p.city,
        state: p.state,
        isVerified: p.is_verified,
        isBanned: p.is_banned,
        role: p.role,
        preferredLang: p.preferred_lang,
        createdAt: p.created_at,
      });
    }
    if (w) {
      setWishlistIds(new Set(w.map((item) => item.listing_id)));
    }
  }, []);

  const refreshUnreadCount = useCallback(async () => {
    if (!userId || !supabase) {
      setUnreadChatsCount(0);
      return;
    }
    try {
      const convs = await fetchConversations(userId);
      setUnreadChatsCount(convs.reduce((acc, c) => acc + c.unreadCount, 0));
    } catch {
      // ignore transient error
    }
  }, [userId]);

  useEffect(() => {
    Promise.all([
      AsyncStorage.getItem(LOCATION_STORAGE_KEY),
      AsyncStorage.getItem(LANG_STORAGE_KEY),
    ])
      .then(([savedLoc, savedLang]) => {
        if (savedLoc) setLocationState(JSON.parse(savedLoc) as SelectedLocation);
        if (savedLang === 'hi' || savedLang === 'en') setLanguageState(savedLang);
      })
      .catch(() => {});

    fetchCategories().then(setCategories).catch(() => {});

    Network.getNetworkStateAsync()
      .then((state) => setIsOffline(state.isConnected === false))
      .catch(() => {});

    const sub = Network.addNetworkStateListener((state) => {
      setIsOffline(state.isConnected === false);
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!supabase) return;

    supabase.auth
      .getSession()
      .then(({ data: { session } }) => {
        const uid = session?.user?.id ?? null;
        setUserId(uid);
        if (uid) fetchUserProfile(uid).catch(() => {});
        setAuthLoading(false);
      })
      .catch(() => {
        setAuthLoading(false);
      });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      const uid = session?.user?.id ?? null;
      setUserId(uid);
      if (uid) {
        fetchUserProfile(uid);
      } else {
        setProfile(null);
        setWishlistIds(new Set());
        setUnreadChatsCount(0);
      }
    });

    return () => listener.subscription.unsubscribe();
  }, [fetchUserProfile]);

  useEffect(() => {
    if (!userId || !supabase) return;
    fetchConversations(userId)
      .then((convs) => setUnreadChatsCount(convs.reduce((acc, c) => acc + c.unreadCount, 0)))
      .catch(() => {});

    const channel = supabase
      .channel(`unread-${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'conversations' },
        () => {
          refreshUnreadCount();
        }
      )
      .subscribe();

    return () => {
      supabase?.removeChannel(channel);
    };
  }, [userId, refreshUnreadCount]);

  const setLanguage = useCallback(
    async (lang: AppLanguage) => {
      setLanguageState(lang);
      await AsyncStorage.setItem(LANG_STORAGE_KEY, lang).catch(() => {});
      if (supabase && userId) {
        supabase.from('profiles').update({ preferred_lang: lang }).eq('id', userId).then(() => {}, () => {});
      }
    },
    [userId]
  );

  const setLocation = useCallback(async (loc: SelectedLocation) => {
    setLocationState(loc);
    await AsyncStorage.setItem(LOCATION_STORAGE_KEY, JSON.stringify(loc)).catch(() => {});
  }, []);

  const toggleWishlist = useCallback(
    async (listingId: string): Promise<boolean> => {
      const next = new Set(wishlistIds);
      const willAdd = !next.has(listingId);
      if (willAdd) next.add(listingId);
      else next.delete(listingId);
      setWishlistIds(next);

      if (supabase && userId) {
        if (willAdd) {
          await supabase.from('wishlists').upsert({ user_id: userId, listing_id: listingId });
        } else {
          await supabase.from('wishlists').delete().eq('user_id', userId).eq('listing_id', listingId);
        }
      }
      return willAdd;
    },
    [userId, wishlistIds]
  );

  const refreshProfile = useCallback(async () => {
    if (userId) await fetchUserProfile(userId);
  }, [userId, fetchUserProfile]);

  const signOut = useCallback(async () => {
    if (supabase) await supabase.auth.signOut();
  }, []);

  return (
    <AppContext.Provider
      value={{
        userId,
        profile,
        authLoading,
        isDemoMode: !isSupabaseConfigured,
        isOffline,
        language,
        t: DICTIONARY[language],
        setLanguage,
        location,
        setLocation,
        categories,
        wishlistIds,
        toggleWishlist,
        unreadChatsCount,
        refreshUnreadCount,
        refreshProfile,
        signOut,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
