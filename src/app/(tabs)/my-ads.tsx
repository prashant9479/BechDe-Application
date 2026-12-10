import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { OLX_COLORS, RADIUS } from '@/lib/theme';
import { useResponsiveLayout } from '@/lib/layout';
import { formatINR, timeAgo } from '@/lib/format';
import { useApp } from '@/context/AppContext';
import { supabase } from '@/lib/supabase';
import {
  boostListingToTop,
  fetchMyListings,
  fetchMyQuota,
  fetchWishlistListings,
  updateListingStatus,
} from '@/lib/api';
import { ListingCard } from '@/components/ListingCard';
import { SubscriptionModal } from '@/components/SubscriptionModal';
import { PRO_PLAN, type QuotaSummary } from '@/lib/subscription';
import type { Listing } from '@/types/models';

export default function MyAdsScreen() {
  const { userId, wishlistIds, toggleWishlist } = useApp();
  const { gridColumns, gridGap, gridContainerWidth, cardWidth, maxContentWidth, bottomInset, isTablet } =
    useResponsiveLayout();
  const [tab, setTab] = useState<'ACTIVE' | 'SOLD' | 'REJECTED' | 'FAVORITES'>('ACTIVE');
  const [ads, setAds] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(false);
  const [quota, setQuota] = useState<QuotaSummary | null>(null);
  const [subModalOpen, setSubModalOpen] = useState(false);
  const [subReason, setSubReason] = useState<'limit' | 'boost' | 'upgrade'>('upgrade');
  const [boostingId, setBoostingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    try {
      const [data, quotaData] = await Promise.all([
        tab === 'FAVORITES' ? fetchWishlistListings(userId) : fetchMyListings(userId, tab),
        fetchMyQuota().catch(() => null),
      ]);
      setAds(data);
      if (quotaData) setQuota(quotaData);
    } finally {
      setLoading(false);
    }
  }, [userId, tab]);

  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      let active = true;
      const req = Promise.all([
        tab === 'FAVORITES' ? fetchWishlistListings(userId) : fetchMyListings(userId, tab),
        fetchMyQuota().catch(() => null),
      ]);
      req
        .then(([data, quotaData]) => {
          if (!active) return;
          setAds(data);
          if (quotaData) setQuota(quotaData);
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLoading(false);
        });
      return () => {
        active = false;
      };
    }, [userId, tab])
  );

  useEffect(() => {
    if (!userId || !supabase || tab === 'FAVORITES') return;
    const channel = supabase
      .channel(`my-ads-stats-${userId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'listings',
          filter: `seller_id=eq.${userId}`,
        },
        (payload) => {
          const updated = payload.new as {
            id?: string;
            status?: string;
            is_featured?: boolean;
            views_count?: number;
            likes_count?: number;
            contacts_count?: number;
          } | null;
          if (payload.eventType === 'UPDATE' && updated?.id) {
            if (updated.status && updated.status !== tab) {
              setAds((prev) => prev.filter((item) => item.id !== updated.id));
              return;
            }
            setAds((prev) =>
              prev.map((item) =>
                item.id === updated.id
                  ? {
                      ...item,
                      isFeatured: updated.is_featured ?? item.isFeatured,
                      viewsCount: updated.views_count ?? item.viewsCount,
                      likesCount: updated.likes_count ?? item.likesCount,
                      contactsCount: updated.contacts_count ?? item.contactsCount,
                    }
                  : item
              )
            );
          } else {
            fetchMyListings(userId, tab)
              .then(setAds)
              .catch(() => {});
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'subscriptions',
          filter: `user_id=eq.${userId}`,
        },
        () => {
          fetchMyQuota().then(setQuota).catch(() => {});
        }
      )
      .subscribe();

    return () => {
      supabase?.removeChannel(channel);
    };
  }, [userId, tab]);

  if (!userId) {
    return (
      <SafeAreaView style={styles.authGate}>
        <Ionicons name="albums-outline" size={50} color={OLX_COLORS.teal} />
        <Text style={styles.authTitle}>Manage Your Ads & Favorites</Text>
        <Text style={styles.authSub}>
          Sign in to track live views, likes, contacts, edit listings, or mark items sold.
        </Text>
        <Pressable onPress={() => router.push('/auth/login')} style={styles.loginBtn}>
          <Text style={styles.loginBtnText}>Login</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const handleStatusChange = (listingId: string, nextStatus: 'SOLD' | 'ACTIVE' | 'DELETED') => {
    const label =
      nextStatus === 'DELETED'
        ? 'Delete this ad permanently? Published ad slots are counted toward your monthly limit even after deletion.'
        : `Mark ad as ${nextStatus}?`;
    Alert.alert('Confirm', label, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Confirm',
        style: nextStatus === 'DELETED' ? 'destructive' : 'default',
        onPress: async () => {
          await updateListingStatus(listingId, userId, nextStatus);
          loadData();
        },
      },
    ]);
  };

  const handleBoostAd = async (item: Listing) => {
    if (item.isFeatured) return;
    if (!quota?.hasActivePlan || quota.boostsRemaining <= 0) {
      setSubReason('boost');
      setSubModalOpen(true);
      return;
    }

    setBoostingId(item.id);
    try {
      const res = await boostListingToTop(item.id);
      setAds((prev) => prev.map((ad) => (ad.id === item.id ? { ...ad, isFeatured: true } : ad)));
      setQuota((prev) =>
        prev
          ? {
              ...prev,
              boostsUsed: prev.boostsUsed + 1,
              boostsRemaining: res.boostsRemaining,
            }
          : prev
      );
      Alert.alert(
        'Featured at Top!',
        `Your ad "${item.title}" is now pinned at the top of Home & Search results. (${res.boostsRemaining} boost left)`
      );
    } catch (err) {
      if (err instanceof Error && err.message === 'BOOST_LIMIT_REACHED') {
        setSubReason('boost');
        setSubModalOpen(true);
      } else {
        Alert.alert('Boost Failed', err instanceof Error ? err.message : 'Unable to boost ad.');
      }
    } finally {
      setBoostingId(null);
    }
  };

  const totalViews = ads.reduce((sum, ad) => sum + (ad.viewsCount || 0), 0);
  const totalLikes = ads.reduce((sum, ad) => sum + (ad.likesCount || 0), 0);
  const totalContacts = ads.reduce((sum, ad) => sum + (ad.contactsCount || 0), 0);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>My Ads</Text>
        {tab !== 'FAVORITES' && (
          <View style={styles.livePill}>
            <View style={styles.liveDot} />
            <Text style={styles.liveText}>Live Stats</Text>
          </View>
        )}
      </View>

      <View style={styles.tabs}>
        {(['ACTIVE', 'SOLD', 'REJECTED', 'FAVORITES'] as const).map((tKey) => (
          <Pressable
            key={tKey}
            onPress={() => setTab(tKey)}
            style={[styles.tabBtn, tab === tKey && styles.tabBtnActive]}
          >
            <Text
              style={[styles.tabText, tab === tKey && styles.tabTextActive]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {tKey === 'REJECTED' ? 'AI REVIEW' : tKey}
            </Text>
          </Pressable>
        ))}
      </View>

      {loading && ads.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={OLX_COLORS.teal} />
        </View>
      ) : tab === 'FAVORITES' ? (
        <FlatList
          key={`fav-grid-${gridColumns}`}
          data={ads}
          keyExtractor={(item) => item.id}
          numColumns={gridColumns}
          columnWrapperStyle={{
            gap: gridGap,
            paddingHorizontal: gridGap,
            marginBottom: gridGap,
            ...(isTablet ? { width: gridContainerWidth, alignSelf: 'center' as const } : {}),
          }}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={loadData} />}
          contentContainerStyle={{
            paddingTop: 10,
            paddingBottom: Math.max(bottomInset, 24),
            backgroundColor: OLX_COLORS.canvas,
            flexGrow: 1,
          }}
          renderItem={({ item }) => (
            <ListingCard
              item={item}
              width={cardWidth}
              isFavorite={wishlistIds.has(item.id)}
              onPress={() => router.push(`/item/${item.id}`)}
              onToggleFavorite={() => toggleWishlist(item.id).then(() => loadData())}
            />
          )}
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={styles.emptyText}>No saved favorites yet.</Text>
            </View>
          }
        />
      ) : (
        <FlatList
          data={ads}
          keyExtractor={(item) => item.id}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={loadData} />}
          contentContainerStyle={{
            padding: 12,
            paddingBottom: Math.max(bottomInset, 24),
            gap: 10,
            backgroundColor: OLX_COLORS.canvas,
            flexGrow: 1,
          }}
          ListHeaderComponent={
            <View style={{ gap: 10, width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' }}>
              {quota && (
                <Pressable
                  onPress={() => {
                    setSubReason(quota.hasActivePlan ? 'upgrade' : 'limit');
                    setSubModalOpen(true);
                  }}
                  style={[styles.planCard, quota.hasActivePlan && styles.planCardPro]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.planTitle}>
                      {quota.hasActivePlan
                        ? `${PRO_PLAN.name} Active`
                        : `Free Plan • ${quota.adsUsed30d}/${quota.freeLimit} Ads Used`}
                    </Text>
                    <Text style={styles.planSub}>
                      {quota.hasActivePlan
                        ? `${quota.adsRemaining} of ${quota.totalAdLimit} ads left • ${quota.boostsRemaining} top boosts left`
                        : quota.pendingSubscription
                          ? `UTR ${quota.pendingSubscription.paymentRef ?? ''} pending verification`
                          : `Upgrade for ₹${PRO_PLAN.priceInr}/mo (+${PRO_PLAN.extraAdQuota} ads & ${PRO_PLAN.boostQuota} top boosts)`}
                    </Text>
                  </View>
                  <View style={styles.planCta}>
                    <Text style={styles.planCtaText}>
                      {quota.hasActivePlan
                        ? 'Pro'
                        : quota.pendingSubscription
                          ? 'Pending'
                          : `₹${PRO_PLAN.priceInr}/mo`}
                    </Text>
                  </View>
                </Pressable>
              )}

              {ads.length > 0 && (
                <View style={styles.summaryBar}>
                  <View style={styles.summaryItem}>
                    <Ionicons name="eye-outline" size={16} color={OLX_COLORS.teal} />
                    <Text style={styles.summaryNum}>{totalViews}</Text>
                    <Text style={styles.summaryLabel}>Views</Text>
                  </View>
                  <View style={styles.summaryDivider} />
                  <View style={styles.summaryItem}>
                    <Ionicons name="heart-outline" size={16} color={OLX_COLORS.danger} />
                    <Text style={styles.summaryNum}>{totalLikes}</Text>
                    <Text style={styles.summaryLabel}>Likes</Text>
                  </View>
                  <View style={styles.summaryDivider} />
                  <View style={styles.summaryItem}>
                    <Ionicons name="chatbubbles-outline" size={16} color={OLX_COLORS.blue} />
                    <Text style={styles.summaryNum}>{totalContacts}</Text>
                    <Text style={styles.summaryLabel}>Contacts</Text>
                  </View>
                </View>
              )}
            </View>
          }
          renderItem={({ item }) => (
            <View
              style={[
                styles.adCard,
                { width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' },
              ]}
            >
              <Pressable
                onPress={() => router.push(`/item/${item.id}`)}
                style={styles.adTop}
              >
                {item.thumbnailUrl ? (
                  <Image source={{ uri: item.thumbnailUrl }} style={styles.thumb} contentFit="cover" />
                ) : (
                  <View style={[styles.thumb, { backgroundColor: OLX_COLORS.borderLight }]} />
                )}
                <View style={{ flex: 1 }}>
                  <View style={styles.priceBadgeRow}>
                    <Text style={styles.adPrice}>{formatINR(item.price)}</Text>
                    <View style={{ flexDirection: 'row', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      {item.aiVerified && (
                        <View style={styles.aiVerifiedBadge}>
                          <Ionicons name="shield-checkmark" size={11} color={OLX_COLORS.success} />
                          <Text style={styles.aiVerifiedText}>AI VERIFIED</Text>
                        </View>
                      )}
                      {item.isFeatured && (
                        <View style={styles.featuredBadge}>
                          <Ionicons name="flash" size={11} color={OLX_COLORS.teal} />
                          <Text style={styles.featuredText}>FEATURED AT TOP</Text>
                        </View>
                      )}
                    </View>
                  </View>
                  <Text style={styles.adTitle} numberOfLines={2}>
                    {item.title}
                  </Text>
                  <Text style={styles.adMeta}>
                    {item.locality}, {item.city} • {timeAgo(item.createdAt)}
                  </Text>
                </View>
              </Pressable>

              {/* Live Ad Performance Stats */}
              <View style={styles.statsBar}>
                <View style={styles.statBadge}>
                  <Ionicons name="eye-outline" size={14} color={OLX_COLORS.teal} />
                  <Text style={styles.statCount}>{item.viewsCount}</Text>
                  <Text style={styles.statLabel}>Views</Text>
                </View>
                <View style={styles.statBadge}>
                  <Ionicons name="heart" size={14} color={OLX_COLORS.danger} />
                  <Text style={styles.statCount}>{item.likesCount}</Text>
                  <Text style={styles.statLabel}>Likes</Text>
                </View>
                <Pressable
                  onPress={() => router.push('/(tabs)/chats')}
                  style={styles.statBadge}
                >
                  <Ionicons name="chatbubble-ellipses-outline" size={14} color={OLX_COLORS.blue} />
                  <Text style={styles.statCount}>{item.contactsCount}</Text>
                  <Text style={styles.statLabel}>Contacts</Text>
                </Pressable>
              </View>

              {tab === 'REJECTED' && (
                <View style={styles.rejectedBanner}>
                  <Ionicons name="warning" size={16} color={OLX_COLORS.danger} />
                  <Text style={styles.rejectedText}>
                    {item.aiModerationReason ||
                      'Flagged by BechDe AI Safety. Edit and re-submit to pass verification.'}
                  </Text>
                </View>
              )}

              {tab === 'ACTIVE' && !item.isFeatured && (
                <Pressable
                  onPress={() => handleBoostAd(item)}
                  disabled={boostingId === item.id}
                  style={styles.boostBtn}
                >
                  {boostingId === item.id ? (
                    <ActivityIndicator size="small" color={OLX_COLORS.teal} />
                  ) : (
                    <>
                      <Ionicons name="flash" size={15} color={OLX_COLORS.teal} />
                      <Text style={styles.boostBtnText}>
                        {quota?.hasActivePlan && quota.boostsRemaining > 0
                          ? `Feature at Top (${quota.boostsRemaining} boost left)`
                          : `Feature Ad at Top (BechDe Pro ₹${PRO_PLAN.priceInr}/mo)`}
                      </Text>
                    </>
                  )}
                </Pressable>
              )}

              <View style={styles.actionRow}>
                {tab === 'ACTIVE' && (
                  <Pressable
                    onPress={() => handleStatusChange(item.id, 'SOLD')}
                    style={styles.actionChip}
                  >
                    <Text style={styles.actionText}>Mark Sold</Text>
                  </Pressable>
                )}
                {tab === 'SOLD' && (
                  <Pressable
                    onPress={() => handleStatusChange(item.id, 'ACTIVE')}
                    style={styles.actionChip}
                  >
                    <Text style={styles.actionText}>Relist</Text>
                  </Pressable>
                )}

                <Pressable
                  onPress={() => router.push(`/(tabs)/sell?editId=${item.id}`)}
                  style={styles.actionChip}
                >
                  <Text style={styles.actionText}>
                    {tab === 'REJECTED' ? 'Edit & Re-verify' : 'Edit'}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => handleStatusChange(item.id, 'DELETED')}
                  style={[styles.actionChip, { borderColor: '#FCA5A5' }]}
                >
                  <Text style={[styles.actionText, { color: OLX_COLORS.danger }]}>Delete</Text>
                </Pressable>
              </View>
            </View>
          )}
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={styles.emptyText}>No {tab.toLowerCase()} ads yet.</Text>
            </View>
          }
        />
      )}

      <SubscriptionModal
        visible={subModalOpen}
        quota={quota}
        reason={subReason}
        onClose={() => setSubModalOpen(false)}
        onSuccess={loadData}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: OLX_COLORS.teal },
  header: {
    backgroundColor: OLX_COLORS.teal,
    paddingHorizontal: 16,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: { color: '#FFFFFF', fontSize: 19, fontWeight: '900' },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(35,229,219,0.16)',
    borderWidth: 1,
    borderColor: OLX_COLORS.cyan,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
  },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: OLX_COLORS.cyan },
  liveText: { color: OLX_COLORS.cyan, fontSize: 11, fontWeight: '800' },
  tabs: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: OLX_COLORS.border,
  },
  tabBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 4,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabBtnActive: { borderBottomColor: OLX_COLORS.teal },
  tabText: { fontSize: 12, fontWeight: '800', color: OLX_COLORS.mutedLight },
  tabTextActive: { color: OLX_COLORS.teal },
  planCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFDF2',
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    borderColor: OLX_COLORS.yellow,
    padding: 12,
  },
  planCardPro: {
    backgroundColor: OLX_COLORS.successBg,
    borderColor: '#86EFAC',
  },
  planTitle: { fontSize: 13, fontWeight: '900', color: OLX_COLORS.teal },
  planSub: { fontSize: 11, color: OLX_COLORS.muted, marginTop: 2 },
  planCta: {
    backgroundColor: OLX_COLORS.teal,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
  },
  planCtaText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  priceBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  featuredBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: OLX_COLORS.yellow,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
  },
  featuredText: { fontSize: 9, fontWeight: '900', color: OLX_COLORS.teal },
  aiVerifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: OLX_COLORS.successBg,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
  },
  aiVerifiedText: { fontSize: 9, fontWeight: '900', color: OLX_COLORS.success },
  rejectedBanner: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: OLX_COLORS.dangerBg,
    borderRadius: RADIUS.sm,
    padding: 9,
  },
  rejectedText: { flex: 1, fontSize: 12, fontWeight: '600', color: OLX_COLORS.danger },
  boostBtn: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FEF9C3',
    borderWidth: 1,
    borderColor: OLX_COLORS.yellowDark,
    borderRadius: RADIUS.sm,
    paddingVertical: 8,
  },
  boostBtnText: { fontSize: 12, fontWeight: '800', color: OLX_COLORS.teal },
  summaryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    paddingVertical: 12,
    marginBottom: 2,
  },
  summaryItem: { flex: 1, alignItems: 'center', gap: 2 },
  summaryNum: { fontSize: 18, fontWeight: '900', color: OLX_COLORS.teal },
  summaryLabel: { fontSize: 11, fontWeight: '700', color: OLX_COLORS.muted },
  summaryDivider: { width: 1, height: 32, backgroundColor: OLX_COLORS.borderLight },
  adCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    padding: 12,
  },
  adTop: { flexDirection: 'row', gap: 12 },
  thumb: { width: 74, height: 74, borderRadius: RADIUS.sm },
  adPrice: { fontSize: 16, fontWeight: '900', color: OLX_COLORS.teal },
  adTitle: { fontSize: 13, fontWeight: '600', color: OLX_COLORS.teal, marginTop: 2 },
  adMeta: { fontSize: 11, color: OLX_COLORS.muted, marginTop: 4 },
  statsBar: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: OLX_COLORS.borderLight,
  },
  statBadge: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: OLX_COLORS.canvas,
    paddingVertical: 7,
    borderRadius: RADIUS.sm,
  },
  statCount: { fontSize: 13, fontWeight: '900', color: OLX_COLORS.teal },
  statLabel: { fontSize: 11, fontWeight: '600', color: OLX_COLORS.muted },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  actionChip: {
    flex: 1,
    minWidth: 74,
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
  },
  actionText: { fontSize: 12, fontWeight: '700', color: OLX_COLORS.teal },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 36 },
  emptyText: { fontSize: 14, fontWeight: '700', color: OLX_COLORS.muted },
  authGate: {
    flex: 1,
    backgroundColor: OLX_COLORS.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
  },
  authTitle: { fontSize: 20, fontWeight: '900', color: OLX_COLORS.teal, marginTop: 14 },
  authSub: { fontSize: 13, color: OLX_COLORS.muted, textAlign: 'center', marginTop: 8 },
  loginBtn: {
    marginTop: 20,
    backgroundColor: OLX_COLORS.teal,
    paddingHorizontal: 22,
    paddingVertical: 13,
    borderRadius: RADIUS.sm,
  },
  loginBtnText: { color: '#FFFFFF', fontWeight: '800' },
});
