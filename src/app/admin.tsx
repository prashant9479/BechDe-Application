import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { OLX_COLORS, RADIUS } from '@/lib/theme';
import { useResponsiveLayout } from '@/lib/layout';
import { useApp } from '@/context/AppContext';
import { formatINR, timeAgo } from '@/lib/format';
import { countUrgentAdminItems, filterAdminUsers } from '@/lib/adminHelpers';
import {
  adminResolveReport,
  adminReviewListing,
  adminReviewSubscription,
  adminUpdateUser,
  fetchAdminDashboard,
} from '@/lib/api';
import type {
  AdminDashboardData,
  AdminListingItem,
  AdminSubscriptionItem,
  AdminUserItem,
} from '@/types/models';

type AdminTab = 'listings' | 'subscriptions' | 'reports' | 'users';

export default function AdminControlScreen() {
  const { userId, profile, refreshProfile } = useApp();
  const { maxContentWidth, bottomInset, isCompact } = useResponsiveLayout();

  const [tab, setTab] = useState<AdminTab>('listings');
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const hasLoadedRef = useRef(false);

  const isAdmin = Boolean(userId && profile?.role === 'ADMIN' && !profile.isBanned);

  const loadDashboard = useCallback(async (isPull = false) => {
    if (!isAdmin) {
      setLoading(false);
      return;
    }
    if (isPull) {
      setRefreshing(true);
    } else if (!hasLoadedRef.current) {
      setLoading(true);
    }
    setErrorMsg(null);
    try {
      const res = await fetchAdminDashboard();
      hasLoadedRef.current = true;
      setData(res);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Unable to load admin controls.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isAdmin]);

  useFocusEffect(
    useCallback(() => {
      refreshProfile()
        .then(() => loadDashboard(false))
        .catch(() => loadDashboard(false));
    }, [loadDashboard, refreshProfile])
  );

  const filteredUsers = useMemo(
    () => filterAdminUsers(data?.users ?? [], userSearch),
    [data?.users, userSearch]
  );

  const runAction = async (key: string, fn: () => Promise<void>, successToast?: string) => {
    setBusyKey(key);
    try {
      await fn();
      await loadDashboard(true);
      if (successToast) {
        Alert.alert('Updated', successToast);
      }
    } catch (e) {
      Alert.alert('Admin Action Failed', e instanceof Error ? e.message : 'Could not complete action.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleListingAction = (
    item: AdminListingItem,
    action: 'APPROVE' | 'REJECT' | 'TOGGLE_FEATURE' | 'DELETE'
  ) => {
    if (action === 'DELETE') {
      Alert.alert('Delete Listing?', `Remove "${item.title}" permanently from marketplace?`, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () =>
            runAction(`l:${item.id}:del`, () => adminReviewListing(item.id, 'DELETE'), 'Listing deleted.'),
        },
      ]);
      return;
    }

    const reason =
      action === 'REJECT'
        ? 'Rejected by BechDe Admin review (violates marketplace photo/content standards).'
        : undefined;

    runAction(
      `l:${item.id}:${action}`,
      () => adminReviewListing(item.id, action, reason),
      action === 'APPROVE'
        ? 'Ad approved and published live.'
        : action === 'REJECT'
          ? 'Ad rejected.'
          : item.isFeatured
            ? 'Removed top boost.'
            : 'Featured ad at the top!'
    );
  };

  const handleSubscriptionAction = (
    sub: AdminSubscriptionItem,
    action: 'APPROVE' | 'REJECT'
  ) => {
    const label =
      action === 'APPROVE'
        ? `Activate BechDe Pro (₹${sub.priceInr}/30 days) for ${sub.userName}?`
        : `Reject UPI reference ${sub.paymentRef || ''}?`;

    Alert.alert(action === 'APPROVE' ? 'Activate BechDe Pro' : 'Reject Payment', label, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: action === 'APPROVE' ? 'Activate Now' : 'Reject',
        style: action === 'REJECT' ? 'destructive' : 'default',
        onPress: () =>
          runAction(
            `s:${sub.id}:${action}`,
            () => adminReviewSubscription(sub.id, action),
            action === 'APPROVE' ? 'BechDe Pro activated for 30 days!' : 'Subscription request rejected.'
          ),
      },
    ]);
  };

  const handleUserAction = (
    u: AdminUserItem,
    action: 'VERIFY' | 'UNVERIFY' | 'BAN' | 'UNBAN' | 'PROMOTE_ADMIN' | 'DEMOTE_USER'
  ) => {
    const doRun = () => runAction(`u:${u.id}:${action}`, () => adminUpdateUser(u.id, action));

    if (action === 'BAN' || action === 'PROMOTE_ADMIN' || action === 'DEMOTE_USER') {
      Alert.alert(
        'Confirm Account Change',
        `Apply ${action.replace('_', ' ')} to ${u.name} (${u.email || u.phone || 'Member'})?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Confirm',
            style: action === 'BAN' ? 'destructive' : 'default',
            onPress: doRun,
          },
        ]
      );
      return;
    }

    doRun();
  };

  if (!isAdmin) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['bottom']}>
        <View style={styles.lockedWrap}>
          <View style={styles.lockedIcon}>
            <Ionicons name="shield-half-outline" size={38} color={OLX_COLORS.danger} />
          </View>
          <Text style={styles.lockedTitle}>Admin Access Required</Text>
          <Text style={styles.lockedSub}>
            Only verified BechDe administrator accounts can view moderation queues, approve UPI ₹59 payments, and manage users.
          </Text>
          <Pressable onPress={() => router.back()} style={styles.backBtn}>
            <Text style={styles.backBtnText}>Go Back</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const metrics = data?.metrics;
  const urgentCount = countUrgentAdminItems(metrics);

  return (
    <SafeAreaView style={styles.safeArea} edges={['bottom']}>
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: Math.max(bottomInset, 28) },
        ]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => loadDashboard(true)} />
        }
        showsVerticalScrollIndicator={false}
      >
        <View style={{ width: '100%', maxWidth: maxContentWidth, alignSelf: 'center', gap: 12 }}>
          {/* Hero Banner */}
          <View style={styles.banner}>
            <View style={{ flex: 1 }}>
              <View style={styles.bannerBadgeRow}>
                <View style={styles.adminPill}>
                  <Ionicons name="shield-checkmark" size={12} color={OLX_COLORS.teal} />
                  <Text style={styles.adminPillText}>ADMIN CONTROL</Text>
                </View>
                {urgentCount > 0 && (
                  <View style={styles.urgentPill}>
                    <Text style={styles.urgentPillText}>{urgentCount} pending</Text>
                  </View>
                )}
              </View>
              <Text style={styles.bannerTitle}>BechDe Operations Console</Text>
              <Text style={styles.bannerSub}>
                Signed in as {profile?.email || profile?.name} • Live RBAC Protected
              </Text>
            </View>
            <Pressable
              onPress={() => loadDashboard(true)}
              style={styles.refreshIconBtn}
              accessibilityLabel="Refresh admin dashboard"
            >
              <Ionicons name="refresh" size={18} color="#FFFFFF" />
            </Pressable>
          </View>

          {/* Metrics Grid */}
          <View style={styles.kpiGrid}>
            <View style={[styles.kpiCard, isCompact && styles.kpiCardCompact]}>
              <Text style={styles.kpiNum}>{metrics?.activeListings ?? '—'}</Text>
              <Text style={styles.kpiLabel}>Live Ads</Text>
            </View>
            <View style={[styles.kpiCard, isCompact && styles.kpiCardCompact]}>
              <Text
                style={[
                  styles.kpiNum,
                  (metrics?.pendingListings ?? 0) > 0 && { color: OLX_COLORS.warning },
                ]}
              >
                {metrics?.pendingListings ?? '—'}
              </Text>
              <Text style={styles.kpiLabel}>Pending Ads</Text>
            </View>
            <View style={[styles.kpiCard, isCompact && styles.kpiCardCompact]}>
              <Text
                style={[
                  styles.kpiNum,
                  (metrics?.pendingSubscriptions ?? 0) > 0 && { color: OLX_COLORS.blue },
                ]}
              >
                {metrics?.pendingSubscriptions ?? '—'}
              </Text>
              <Text style={styles.kpiLabel}>UPI Requests</Text>
            </View>
            <View style={[styles.kpiCard, isCompact && styles.kpiCardCompact]}>
              <Text
                style={[
                  styles.kpiNum,
                  (metrics?.openReports ?? 0) > 0 && { color: OLX_COLORS.danger },
                ]}
              >
                {metrics?.openReports ?? '—'}
              </Text>
              <Text style={styles.kpiLabel}>Reports</Text>
            </View>
          </View>

          {/* Section Switcher */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.tabsRow}
          >
            {(
              [
                { id: 'listings', label: `Ads (${data?.listings.length ?? 0})`, badge: metrics?.pendingListings ?? 0 },
                { id: 'subscriptions', label: `UPI Pro (${data?.subscriptions.length ?? 0})`, badge: metrics?.pendingSubscriptions ?? 0 },
                { id: 'reports', label: `Reports (${data?.reports.length ?? 0})`, badge: metrics?.openReports ?? 0 },
                { id: 'users', label: `Users (${metrics?.totalUsers ?? 0})`, badge: 0 },
              ] as const
            ).map((item) => {
              const active = tab === item.id;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => setTab(item.id)}
                  style={[styles.tabChip, active && styles.tabChipActive]}
                >
                  <Text style={[styles.tabChipText, active && styles.tabChipTextActive]}>
                    {item.label}
                  </Text>
                  {item.badge > 0 && (
                    <View style={styles.tabBadge}>
                      <Text style={styles.tabBadgeText}>{item.badge}</Text>
                    </View>
                  )}
                </Pressable>
              );
            })}
          </ScrollView>

          {loading ? (
            <View style={styles.centerBox}>
              <ActivityIndicator size="large" color={OLX_COLORS.teal} />
              <Text style={styles.loadingText}>Loading live admin queue...</Text>
            </View>
          ) : errorMsg ? (
            <View style={styles.errorCard}>
              <Text style={styles.errorText}>{errorMsg}</Text>
              <Pressable onPress={() => loadDashboard(false)} style={styles.retryBtn}>
                <Text style={styles.retryText}>Retry</Text>
              </Pressable>
            </View>
          ) : (
            <>
              {/* ADS TAB */}
              {tab === 'listings' && (
                <View style={styles.listStack}>
                  {(data?.listings ?? []).length === 0 ? (
                    <Text style={styles.emptyText}>No ads in queue.</Text>
                  ) : (
                    (data?.listings ?? []).map((item) => {
                      const statusColor =
                        item.status === 'ACTIVE'
                          ? OLX_COLORS.success
                          : item.status === 'PENDING'
                            ? OLX_COLORS.warning
                            : OLX_COLORS.danger;
                      return (
                        <View key={item.id} style={styles.card}>
                          <View style={styles.cardTop}>
                            <Image
                              source={{ uri: item.thumbnailUrl }}
                              style={styles.thumb}
                              contentFit="cover"
                            />
                            <View style={{ flex: 1, minWidth: 0 }}>
                              <View style={styles.badgeWrapRow}>
                                <View style={[styles.statusBadge, { borderColor: statusColor }]}>
                                  <Text style={[styles.statusBadgeText, { color: statusColor }]}>
                                    {item.status}
                                  </Text>
                                </View>
                                {item.isFeatured && (
                                  <View style={styles.featuredBadge}>
                                    <Text style={styles.featuredBadgeText}>FEATURED</Text>
                                  </View>
                                )}
                                <Text style={styles.timeText}>{timeAgo(item.createdAt)}</Text>
                              </View>
                              <Text style={styles.itemTitle} numberOfLines={2}>
                                {item.title}
                              </Text>
                              <Text style={styles.itemPrice}>{formatINR(item.price)}</Text>
                              <Text style={styles.itemMeta} numberOfLines={1}>
                                {item.sellerName} • {item.city} • {item.subcategory}
                              </Text>
                            </View>
                          </View>

                          {item.aiModerationReason ? (
                            <View style={styles.reasonBox}>
                              <Text style={styles.reasonText}>
                                AI Note: {item.aiModerationReason}
                              </Text>
                            </View>
                          ) : null}

                          <View style={styles.actionsRow}>
                            {item.status !== 'ACTIVE' && (
                              <Pressable
                                disabled={busyKey !== null}
                                onPress={() => handleListingAction(item, 'APPROVE')}
                                style={[styles.actionBtn, styles.approveBtn]}
                              >
                                <Text style={styles.approveBtnText}>Approve Live</Text>
                              </Pressable>
                            )}
                            {item.status !== 'REJECTED' && (
                              <Pressable
                                disabled={busyKey !== null}
                                onPress={() => handleListingAction(item, 'REJECT')}
                                style={[styles.actionBtn, styles.warnBtn]}
                              >
                                <Text style={styles.warnBtnText}>Reject</Text>
                              </Pressable>
                            )}
                            {item.status === 'ACTIVE' && (
                              <Pressable
                                disabled={busyKey !== null}
                                onPress={() => handleListingAction(item, 'TOGGLE_FEATURE')}
                                style={[styles.actionBtn, styles.neutralBtn]}
                              >
                                <Text style={styles.neutralBtnText}>
                                  {item.isFeatured ? 'Unboost' : 'Boost Top'}
                                </Text>
                              </Pressable>
                            )}
                            <Pressable
                              onPress={() => router.push(`/item/${item.id}`)}
                              style={[styles.actionBtn, styles.neutralBtn]}
                            >
                              <Text style={styles.neutralBtnText}>Inspect</Text>
                            </Pressable>
                            <Pressable
                              disabled={busyKey !== null}
                              onPress={() => handleListingAction(item, 'DELETE')}
                              style={[styles.actionBtn, styles.dangerBtn]}
                            >
                              <Text style={styles.dangerBtnText}>Delete</Text>
                            </Pressable>
                          </View>
                        </View>
                      );
                    })
                  )}
                </View>
              )}

              {/* SUBSCRIPTIONS TAB */}
              {tab === 'subscriptions' && (
                <View style={styles.listStack}>
                  {(data?.subscriptions ?? []).length === 0 ? (
                    <Text style={styles.emptyText}>No BechDe Pro payment submissions yet.</Text>
                  ) : (
                    (data?.subscriptions ?? []).map((sub) => {
                      const isPending = sub.status === 'PENDING_PAYMENT';
                      const color =
                        sub.status === 'ACTIVE'
                          ? OLX_COLORS.success
                          : isPending
                            ? OLX_COLORS.warning
                            : OLX_COLORS.danger;
                      return (
                        <View key={sub.id} style={styles.card}>
                          <View style={styles.badgeWrapRow}>
                            <View style={[styles.statusBadge, { borderColor: color }]}>
                              <Text style={[styles.statusBadgeText, { color }]}>{sub.status}</Text>
                            </View>
                            <Text style={styles.itemPrice}>₹{sub.priceInr}/mo</Text>
                            <Text style={styles.timeText}>{timeAgo(sub.createdAt)}</Text>
                          </View>
                          <Text style={styles.itemTitle}>{sub.userName}</Text>
                          <Text style={styles.itemMeta}>
                            {sub.userEmail || sub.userPhone || sub.userId}
                          </Text>
                          <View style={styles.utrBox}>
                            <Text style={styles.utrLabel}>UPI UTR Reference</Text>
                            <Text style={styles.utrVal}>{sub.paymentRef || 'Not provided'}</Text>
                          </View>
                          {sub.expiresAt && (
                            <Text style={styles.itemMeta}>
                              Valid until {new Date(sub.expiresAt).toLocaleDateString('en-IN')}
                            </Text>
                          )}

                          {isPending && (
                            <View style={styles.actionsRow}>
                              <Pressable
                                disabled={busyKey !== null}
                                onPress={() => handleSubscriptionAction(sub, 'APPROVE')}
                                style={[styles.actionBtn, styles.approveBtn]}
                              >
                                <Text style={styles.approveBtnText}>Verify & Activate 30d</Text>
                              </Pressable>
                              <Pressable
                                disabled={busyKey !== null}
                                onPress={() => handleSubscriptionAction(sub, 'REJECT')}
                                style={[styles.actionBtn, styles.dangerBtn]}
                              >
                                <Text style={styles.dangerBtnText}>Reject UTR</Text>
                              </Pressable>
                            </View>
                          )}
                        </View>
                      );
                    })
                  )}
                </View>
              )}

              {/* REPORTS TAB */}
              {tab === 'reports' && (
                <View style={styles.listStack}>
                  {(data?.reports ?? []).length === 0 ? (
                    <Text style={styles.emptyText}>Zero safety reports — community is clean!</Text>
                  ) : (
                    (data?.reports ?? []).map((rep) => (
                      <View key={rep.id} style={styles.card}>
                        <View style={styles.badgeWrapRow}>
                          <View
                            style={[
                              styles.statusBadge,
                              {
                                borderColor:
                                  rep.status === 'OPEN' ? OLX_COLORS.danger : OLX_COLORS.success,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.statusBadgeText,
                                {
                                  color:
                                    rep.status === 'OPEN' ? OLX_COLORS.danger : OLX_COLORS.success,
                                },
                              ]}
                            >
                              {rep.status}
                            </Text>
                          </View>
                          <Text style={styles.timeText}>{timeAgo(rep.createdAt)}</Text>
                        </View>
                        <Text style={styles.itemTitle}>{rep.reason}</Text>
                        {rep.details ? <Text style={styles.itemMeta}>{rep.details}</Text> : null}
                        <Text style={styles.itemMeta}>
                          Reporter: {rep.reporterName}
                          {rep.listingTitle ? ` • Ad: ${rep.listingTitle}` : ''}
                          {rep.reportedUserName ? ` • Seller: ${rep.reportedUserName}` : ''}
                        </Text>

                        <View style={styles.actionsRow}>
                          {rep.listingId && (
                            <Pressable
                              onPress={() => router.push(`/item/${rep.listingId}`)}
                              style={[styles.actionBtn, styles.neutralBtn]}
                            >
                              <Text style={styles.neutralBtnText}>View Ad</Text>
                            </Pressable>
                          )}
                          {rep.status === 'OPEN' && (
                            <>
                              <Pressable
                                disabled={busyKey !== null}
                                onPress={() =>
                                  runAction(
                                    `r:${rep.id}:res`,
                                    () => adminResolveReport(rep.id, 'RESOLVED'),
                                    'Report marked resolved.'
                                  )
                                }
                                style={[styles.actionBtn, styles.approveBtn]}
                              >
                                <Text style={styles.approveBtnText}>Resolve</Text>
                              </Pressable>
                              <Pressable
                                disabled={busyKey !== null}
                                onPress={() =>
                                  runAction(
                                    `r:${rep.id}:dis`,
                                    () => adminResolveReport(rep.id, 'DISMISSED'),
                                    'Report dismissed.'
                                  )
                                }
                                style={[styles.actionBtn, styles.warnBtn]}
                              >
                                <Text style={styles.warnBtnText}>Dismiss</Text>
                              </Pressable>
                            </>
                          )}
                        </View>
                      </View>
                    ))
                  )}
                </View>
              )}

              {/* USERS TAB */}
              {tab === 'users' && (
                <View style={styles.listStack}>
                  <View style={styles.searchWrap}>
                    <Ionicons name="search" size={16} color={OLX_COLORS.muted} />
                    <TextInput
                      value={userSearch}
                      onChangeText={setUserSearch}
                      placeholder="Filter users by name, email, phone, or city..."
                      placeholderTextColor={OLX_COLORS.mutedLight}
                      style={styles.searchInput}
                    />
                  </View>

                  {filteredUsers.map((u) => {
                    const isSelf = u.id === userId;
                    return (
                      <View key={u.id} style={styles.card}>
                        <View style={styles.badgeWrapRow}>
                          <Text style={styles.itemTitle} numberOfLines={1}>
                            {u.name}
                          </Text>
                          {u.role === 'ADMIN' && (
                            <View style={styles.featuredBadge}>
                              <Text style={styles.featuredBadgeText}>ADMIN</Text>
                            </View>
                          )}
                          {u.isVerified && (
                            <View style={[styles.statusBadge, { borderColor: OLX_COLORS.blue }]}>
                              <Text style={[styles.statusBadgeText, { color: OLX_COLORS.blue }]}>
                                VERIFIED
                              </Text>
                            </View>
                          )}
                          {u.isBanned && (
                            <View style={[styles.statusBadge, { borderColor: OLX_COLORS.danger }]}>
                              <Text style={[styles.statusBadgeText, { color: OLX_COLORS.danger }]}>
                                BANNED
                              </Text>
                            </View>
                          )}
                        </View>
                        <Text style={styles.itemMeta} numberOfLines={1}>
                          {u.email || u.phone || 'No contact'} • {u.city} • {u.listingCount} ads
                        </Text>

                        <View style={styles.actionsRow}>
                          <Pressable
                            disabled={busyKey !== null}
                            onPress={() => handleUserAction(u, u.isVerified ? 'UNVERIFY' : 'VERIFY')}
                            style={[styles.actionBtn, styles.neutralBtn]}
                          >
                            <Text style={styles.neutralBtnText}>
                              {u.isVerified ? 'Remove Verified' : 'Verify Seller'}
                            </Text>
                          </Pressable>

                          {!isSelf && (
                            <>
                              <Pressable
                                disabled={busyKey !== null}
                                onPress={() => handleUserAction(u, u.isBanned ? 'UNBAN' : 'BAN')}
                                style={[
                                  styles.actionBtn,
                                  u.isBanned ? styles.approveBtn : styles.dangerBtn,
                                ]}
                              >
                                <Text
                                  style={u.isBanned ? styles.approveBtnText : styles.dangerBtnText}
                                >
                                  {u.isBanned ? 'Unban' : 'Ban User'}
                                </Text>
                              </Pressable>

                              <Pressable
                                disabled={busyKey !== null}
                                onPress={() =>
                                  handleUserAction(
                                    u,
                                    u.role === 'ADMIN' ? 'DEMOTE_USER' : 'PROMOTE_ADMIN'
                                  )
                                }
                                style={[styles.actionBtn, styles.warnBtn]}
                              >
                                <Text style={styles.warnBtnText}>
                                  {u.role === 'ADMIN' ? 'Set User' : 'Make Admin'}
                                </Text>
                              </Pressable>
                            </>
                          )}
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
            </>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: OLX_COLORS.canvas },
  scroll: { padding: 14, flexGrow: 1 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: OLX_COLORS.teal,
    borderRadius: RADIUS.lg,
    padding: 16,
  },
  bannerBadgeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  adminPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: OLX_COLORS.yellow,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
  },
  adminPillText: { fontSize: 10, fontWeight: '900', color: OLX_COLORS.teal, letterSpacing: 0.4 },
  urgentPill: {
    backgroundColor: OLX_COLORS.danger,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
  },
  urgentPillText: { fontSize: 10, fontWeight: '800', color: '#FFFFFF' },
  bannerTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '900' },
  bannerSub: { color: '#C7ECEA', fontSize: 12, marginTop: 2 },
  refreshIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  kpiCard: {
    flex: 1,
    minWidth: '22%',
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  kpiCardCompact: { minWidth: '47%' },
  kpiNum: { fontSize: 20, fontWeight: '900', color: OLX_COLORS.teal },
  kpiLabel: { fontSize: 11, fontWeight: '700', color: OLX_COLORS.muted, marginTop: 2 },
  tabsRow: { flexDirection: 'row', gap: 8, paddingVertical: 2 },
  tabChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.full,
  },
  tabChipActive: { backgroundColor: OLX_COLORS.teal, borderColor: OLX_COLORS.teal },
  tabChipText: { fontSize: 13, fontWeight: '800', color: OLX_COLORS.teal },
  tabChipTextActive: { color: '#FFFFFF' },
  tabBadge: {
    backgroundColor: OLX_COLORS.yellow,
    borderRadius: RADIUS.full,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  tabBadgeText: { fontSize: 10, fontWeight: '900', color: OLX_COLORS.teal },
  centerBox: { paddingVertical: 40, alignItems: 'center', gap: 10 },
  loadingText: { fontSize: 13, color: OLX_COLORS.muted, fontWeight: '600' },
  errorCard: {
    backgroundColor: OLX_COLORS.dangerBg,
    borderRadius: RADIUS.md,
    padding: 14,
    gap: 10,
    alignItems: 'flex-start',
  },
  errorText: { fontSize: 13, color: OLX_COLORS.danger, fontWeight: '700' },
  retryBtn: {
    backgroundColor: OLX_COLORS.danger,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.sm,
  },
  retryText: { color: '#FFFFFF', fontWeight: '800', fontSize: 12 },
  listStack: { gap: 10 },
  emptyText: {
    textAlign: 'center',
    paddingVertical: 32,
    fontSize: 13,
    color: OLX_COLORS.muted,
    fontWeight: '600',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    padding: 12,
    gap: 8,
  },
  cardTop: { flexDirection: 'row', gap: 10 },
  thumb: { width: 72, height: 72, borderRadius: RADIUS.sm, backgroundColor: OLX_COLORS.borderLight },
  badgeWrapRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  statusBadge: {
    borderWidth: 1,
    borderRadius: RADIUS.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  statusBadgeText: { fontSize: 10, fontWeight: '900' },
  featuredBadge: {
    backgroundColor: OLX_COLORS.yellow,
    borderRadius: RADIUS.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  featuredBadgeText: { fontSize: 10, fontWeight: '900', color: OLX_COLORS.teal },
  timeText: { fontSize: 11, color: OLX_COLORS.mutedLight },
  itemTitle: { fontSize: 14, fontWeight: '800', color: OLX_COLORS.teal, flexShrink: 1 },
  itemPrice: { fontSize: 15, fontWeight: '900', color: OLX_COLORS.teal },
  itemMeta: { fontSize: 12, color: OLX_COLORS.muted },
  reasonBox: {
    backgroundColor: '#FFFBEB',
    borderRadius: RADIUS.sm,
    padding: 8,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  reasonText: { fontSize: 12, color: '#92400E', fontWeight: '600' },
  utrBox: {
    backgroundColor: OLX_COLORS.canvas,
    borderRadius: RADIUS.sm,
    padding: 8,
    borderWidth: 1,
    borderColor: OLX_COLORS.borderLight,
  },
  utrLabel: { fontSize: 10, fontWeight: '800', color: OLX_COLORS.muted },
  utrVal: { fontSize: 14, fontWeight: '900', color: OLX_COLORS.teal, marginTop: 2 },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  actionBtn: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
  },
  approveBtn: { backgroundColor: '#ECFDF5', borderColor: OLX_COLORS.success },
  approveBtnText: { color: OLX_COLORS.success, fontSize: 12, fontWeight: '800' },
  warnBtn: { backgroundColor: '#FFFBEB', borderColor: OLX_COLORS.warning },
  warnBtnText: { color: '#B45309', fontSize: 12, fontWeight: '800' },
  dangerBtn: { backgroundColor: OLX_COLORS.dangerBg, borderColor: OLX_COLORS.danger },
  dangerBtnText: { color: OLX_COLORS.danger, fontSize: 12, fontWeight: '800' },
  neutralBtn: { backgroundColor: OLX_COLORS.canvas, borderColor: OLX_COLORS.border },
  neutralBtnText: { color: OLX_COLORS.teal, fontSize: 12, fontWeight: '800' },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  searchInput: { flex: 1, fontSize: 13, color: OLX_COLORS.teal, paddingVertical: 2 },
  lockedWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    gap: 12,
  },
  lockedIcon: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: OLX_COLORS.dangerBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockedTitle: { fontSize: 20, fontWeight: '900', color: OLX_COLORS.teal, textAlign: 'center' },
  lockedSub: { fontSize: 13, color: OLX_COLORS.muted, textAlign: 'center', lineHeight: 19 },
  backBtn: {
    marginTop: 6,
    backgroundColor: OLX_COLORS.teal,
    paddingHorizontal: 22,
    paddingVertical: 11,
    borderRadius: RADIUS.sm,
  },
  backBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
});
