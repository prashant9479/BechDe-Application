import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { OLX_COLORS, RADIUS } from '@/lib/theme';
import { useResponsiveLayout } from '@/lib/layout';
import { useApp } from '@/context/AppContext';
import { supabase } from '@/lib/supabase';
import {
  compressAndUploadImage,
  deleteMyAccount,
  fetchBlockedSellers,
  fetchMyQuota,
  unblockUser,
} from '@/lib/api';
import { normalizeIndianPhone, profileUpdateSchema } from '@/lib/validation';
import { PRO_PLAN, type QuotaSummary } from '@/lib/subscription';
import { SubscriptionModal } from '@/components/SubscriptionModal';
import { LocationPickerModal } from '@/components/LocationPickerModal';

export default function AccountScreen() {
  const {
    userId,
    profile,
    language,
    setLanguage,
    location,
    setLocation,
    wishlistIds,
    unreadChatsCount,
    t,
    refreshProfile,
    signOut,
  } = useApp();
  const { bottomInset, maxContentWidth, isCompact } = useResponsiveLayout();

  const [quota, setQuota] = useState<QuotaSummary | null>(null);
  const [subModalOpen, setSubModalOpen] = useState(false);
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [blockedModalOpen, setBlockedModalOpen] = useState(false);
  const [blockedSellers, setBlockedSellers] = useState<{ id: string; name: string; city: string }[]>([]);
  const [deleting, setDeleting] = useState(false);

  // Edit profile form state
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('Indore');
  const [stateName, setStateName] = useState('Madhya Pradesh');
  const [bio, setBio] = useState('');
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const loadQuota = useCallback(() => {
    if (!userId) return;
    fetchMyQuota().then(setQuota).catch(() => {});
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      let active = true;
      refreshProfile().catch(() => {});
      fetchMyQuota()
        .then((q) => {
          if (active) setQuota(q);
        })
        .catch(() => {});
      fetchBlockedSellers(userId)
        .then((rows) => {
          if (active) setBlockedSellers(rows);
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }, [refreshProfile, userId])
  );

  const openEditProfile = () => {
    setName(profile?.name ?? '');
    setPhone(profile?.phone ?? '');
    setCity(profile?.city ?? location.city ?? 'Indore');
    setStateName(profile?.state ?? location.state ?? 'Madhya Pradesh');
    setBio(profile?.bio ?? '');
    setAvatarUri(profile?.avatarUrl ?? null);
    setEditModalOpen(true);
  };

  const handlePickAvatar = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission Required', 'Allow photo library access to set your profile photo.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.75,
    });
    if (!res.canceled && res.assets[0]?.uri) {
      setAvatarUri(res.assets[0].uri);
    }
  };

  const handleSaveProfile = async () => {
    if (!supabase || !userId) return;
    const parsed = profileUpdateSchema.safeParse({
      name,
      phone: phone.trim(),
      bio,
      city,
      state: stateName,
    });
    if (!parsed.success) {
      Alert.alert('Invalid Details', parsed.error.issues[0]?.message ?? 'Check fields.');
      return;
    }

    setSavingProfile(true);
    try {
      let nextAvatarUrl = profile?.avatarUrl ?? null;
      if (avatarUri && avatarUri !== profile?.avatarUrl) {
        nextAvatarUrl = avatarUri.startsWith('https://')
          ? avatarUri
          : await compressAndUploadImage(avatarUri, userId, 'avatars');
      }

      const { error } = await supabase
        .from('profiles')
        .update({
          name: parsed.data.name,
          phone: parsed.data.phone ? normalizeIndianPhone(parsed.data.phone) : null,
          bio: parsed.data.bio || null,
          city: parsed.data.city,
          state: parsed.data.state,
          avatar_url: nextAvatarUrl,
        })
        .eq('id', userId);
      if (error) throw error;

      await refreshProfile();
      setEditModalOpen(false);
      Alert.alert('Profile Updated', 'Your BechDe profile has been saved.');
    } catch (e) {
      Alert.alert('Update Failed', e instanceof Error ? e.message : 'Unable to save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSignOut = () => {
    Alert.alert('Sign Out', 'Do you want to sign out of your BechDe account?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        onPress: () => {
          signOut().catch(() => {});
        },
      },
    ]);
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      'Delete Account & All Data?',
      'This permanently deletes your profile, active ads, favorites, and chat history. This action cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Permanently Delete',
          style: 'destructive',
          onPress: async () => {
            setDeleting(true);
            try {
              await deleteMyAccount();
              Alert.alert('Account Deleted', 'Your account and data have been removed.');
              router.replace('/(tabs)');
            } catch (e) {
              Alert.alert('Error', e instanceof Error ? e.message : 'Failed to delete account.');
            } finally {
              setDeleting(false);
            }
          },
        },
      ]
    );
  };

  const memberSince = profile?.createdAt
    ? new Date(profile.createdAt).getFullYear().toString()
    : '2026';

  const quotaPct = quota
    ? Math.min(100, Math.round((quota.adsUsed30d / Math.max(quota.totalAdLimit, 1)) * 100))
    : 0;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>{t.account}</Text>
          <Text style={styles.headerSub}>
            {userId ? `Member since ${memberSince}` : 'Personalize your marketplace'}
          </Text>
        </View>
        {userId && (
          <Pressable onPress={openEditProfile} style={styles.headerEditBtn}>
            <Ionicons name="create-outline" size={16} color={OLX_COLORS.teal} />
            <Text style={styles.headerEditText}>Edit</Text>
          </Pressable>
        )}
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: Math.max(bottomInset, 28) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ width: '100%', maxWidth: maxContentWidth, alignSelf: 'center', gap: 12 }}>
          {/* 1. Profile Hero or Guest Welcome */}
          {userId ? (
            <View style={styles.heroCard}>
              <View style={styles.profileTop}>
                <Pressable onPress={openEditProfile} style={styles.avatarWrap}>
                  {profile?.avatarUrl ? (
                    <Image source={{ uri: profile.avatarUrl }} style={styles.avatarImg} contentFit="cover" />
                  ) : (
                    <View style={styles.avatar}>
                      <Text style={styles.avatarText}>
                        {(profile?.name || 'B').slice(0, 1).toUpperCase()}
                      </Text>
                    </View>
                  )}
                  <View style={styles.camBadge}>
                    <Ionicons name="camera" size={11} color="#FFFFFF" />
                  </View>
                </Pressable>

                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={styles.nameRow}>
                    <Text style={styles.userName} numberOfLines={1}>
                      {profile?.name || 'BechDe Member'}
                    </Text>
                    {profile?.isVerified && (
                      <Ionicons name="shield-checkmark" size={16} color={OLX_COLORS.blue} />
                    )}
                    {profile?.role === 'ADMIN' && (
                      <View style={styles.adminBadgeChip}>
                        <Text style={styles.adminBadgeText}>ADMIN</Text>
                      </View>
                    )}
                  </View>
                  {profile?.email ? (
                    <Text style={styles.userMeta} numberOfLines={1}>
                      {profile.email}
                    </Text>
                  ) : null}
                  <View style={styles.locTagRow}>
                    <Ionicons name="location-outline" size={13} color={OLX_COLORS.muted} />
                    <Text style={styles.locTagText} numberOfLines={1}>
                      {profile?.city || location.city}, {profile?.state || location.state}
                    </Text>
                  </View>
                </View>
              </View>

              {profile?.bio ? (
                <Text style={styles.bioText} numberOfLines={2}>
                  {profile.bio}
                </Text>
              ) : null}

              {/* Quick Interactive Stats */}
              <View style={styles.statsGrid}>
                <Pressable onPress={() => router.push('/(tabs)/my-ads')} style={styles.statBox}>
                  <Text style={styles.statNum}>{quota ? quota.adsUsed30d : '—'}</Text>
                  <Text style={styles.statLabel} numberOfLines={1}>
                    Ads (30d)
                  </Text>
                </Pressable>
                <View style={styles.statDivider} />
                <Pressable onPress={() => router.push('/(tabs)/my-ads')} style={styles.statBox}>
                  <Text style={styles.statNum}>{wishlistIds.size}</Text>
                  <Text style={styles.statLabel} numberOfLines={1}>
                    Favorites
                  </Text>
                </Pressable>
                <View style={styles.statDivider} />
                <Pressable onPress={() => router.push('/(tabs)/chats')} style={styles.statBox}>
                  <Text style={styles.statNum}>{unreadChatsCount}</Text>
                  <Text style={styles.statLabel} numberOfLines={1}>
                    Unread Chats
                  </Text>
                </Pressable>
              </View>

              <View style={styles.heroActions}>
                <Pressable onPress={openEditProfile} style={styles.secondaryBtn}>
                  <Ionicons name="person-outline" size={16} color={OLX_COLORS.teal} />
                  <Text style={styles.secondaryBtnText} numberOfLines={1} adjustsFontSizeToFit>
                    Edit Profile
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => router.push(`/seller/${userId}`)}
                  style={styles.primaryBtn}
                >
                  <Ionicons name="storefront-outline" size={16} color="#FFFFFF" />
                  <Text style={styles.primaryBtnText} numberOfLines={1} adjustsFontSizeToFit>
                    My Storefront
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View style={styles.heroCard}>
              <View style={styles.guestBadgeRow}>
                <View style={styles.guestIconCircle}>
                  <Ionicons name="sparkles" size={24} color={OLX_COLORS.teal} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.guestTitle}>Welcome to BechDe</Text>
                  <Text style={styles.guestSub}>
                    Buy & sell faster with free AI-verified ads and real-time chat.
                  </Text>
                </View>
              </View>

              <View style={styles.guestPerks}>
                <View style={styles.perkItem}>
                  <Ionicons name="checkmark-circle" size={16} color={OLX_COLORS.success} />
                  <Text style={styles.perkText}>Post 3 free ads every month</Text>
                </View>
                <View style={styles.perkItem}>
                  <Ionicons name="shield-checkmark" size={16} color={OLX_COLORS.blue} />
                  <Text style={styles.perkText}>AI safety verification & live chat offers</Text>
                </View>
              </View>

              <Pressable onPress={() => router.push('/auth/login')} style={styles.primaryBtnFull}>
                <Text style={styles.primaryBtnText}>Login / Create Free Account</Text>
              </Pressable>
            </View>
          )}

          {/* 2. BechDe Pro Plan & Quota Card */}
          {userId && (
            <Pressable
              onPress={() => setSubModalOpen(true)}
              style={[styles.planCard, quota?.hasActivePlan && styles.planCardActive]}
            >
              <View style={styles.planTopRow}>
                <View style={styles.planTitleWrap}>
                  <Ionicons
                    name={quota?.hasActivePlan ? 'flash' : 'diamond-outline'}
                    size={18}
                    color={quota?.hasActivePlan ? OLX_COLORS.success : OLX_COLORS.warning}
                  />
                  <Text style={styles.planTitle} numberOfLines={1}>
                    {quota?.hasActivePlan ? `${PRO_PLAN.name} Active` : 'Free Starter Plan'}
                  </Text>
                </View>
                <View style={styles.planPill}>
                  <Text style={styles.planPillText}>
                    {quota?.hasActivePlan
                      ? 'PRO'
                      : quota?.pendingSubscription
                        ? 'PENDING'
                        : `UPGRADE ₹${PRO_PLAN.priceInr}/MO`}
                  </Text>
                </View>
              </View>

              <Text style={styles.planDesc}>
                {quota
                  ? quota.hasActivePlan
                    ? `${quota.adsRemaining} of ${quota.totalAdLimit} ads remaining • ${quota.boostsRemaining} top boosts left`
                    : `${quota.adsUsed30d} of ${quota.freeLimit} free ads used • Pay ₹${PRO_PLAN.priceInr}/mo for +${PRO_PLAN.extraAdQuota} ads & ${PRO_PLAN.boostQuota} top boosts`
                  : 'Checking your ad quota...'}
              </Text>

              {quota && (
                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${quotaPct}%`,
                        backgroundColor:
                          quota.adsRemaining === 0 ? OLX_COLORS.danger : OLX_COLORS.teal,
                      },
                    ]}
                  />
                </View>
              )}
            </Pressable>
          )}

          {/* Admin Control Center (visible only for ADMIN accounts) */}
          {userId && profile?.role === 'ADMIN' && (
            <Pressable onPress={() => router.push('/admin')} style={styles.adminCard}>
              <View style={styles.adminIconCircle}>
                <Ionicons name="shield-checkmark" size={20} color={OLX_COLORS.teal} />
              </View>
              <View style={{ flex: 1 }}>
                <View style={styles.adminTitleRow}>
                  <Text style={styles.adminCardTitle}>Admin Control Center</Text>
                  <View style={styles.adminAccessTag}>
                    <Text style={styles.adminAccessTagText}>LIVE</Text>
                  </View>
                </View>
                <Text style={styles.adminCardSub}>
                  Moderate ads, approve UPI ₹59 Pro requests, review reports & manage users
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={OLX_COLORS.yellow} />
            </Pressable>
          )}

          {/* 3. Quick Shortcuts */}
          <Text style={styles.sectionLabel}>MARKETPLACE SHORTCUTS</Text>
          <View style={styles.menuCard}>
            <Pressable onPress={() => router.push('/(tabs)/my-ads')} style={styles.menuRow}>
              <View style={[styles.menuIconBg, { backgroundColor: '#E0F7F6' }]}>
                <Ionicons name="albums-outline" size={18} color={OLX_COLORS.teal} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.menuText}>My Ads & Live Performance</Text>
                <Text style={styles.menuHint}>Views, likes, buyer contacts & top boosts</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={OLX_COLORS.mutedLight} />
            </Pressable>

            <Pressable onPress={() => router.push('/(tabs)/sell')} style={styles.menuRow}>
              <View style={[styles.menuIconBg, { backgroundColor: '#FEF9C3' }]}>
                <Ionicons name="add-circle-outline" size={18} color={OLX_COLORS.teal} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.menuText}>Post a New Ad</Text>
                <Text style={styles.menuHint}>Instant upload with AI safety verification</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={OLX_COLORS.mutedLight} />
            </Pressable>

            <Pressable
              onPress={() => router.push('/(tabs)/chats')}
              style={[styles.menuRow, { borderBottomWidth: 0 }]}
            >
              <View style={[styles.menuIconBg, { backgroundColor: '#EFF6FF' }]}>
                <Ionicons name="chatbubbles-outline" size={18} color={OLX_COLORS.blue} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.menuText}>Chats & Offers Inbox</Text>
                <Text style={styles.menuHint}>
                  {unreadChatsCount > 0
                    ? `${unreadChatsCount} unread message(s)`
                    : 'View buyer & seller conversations'}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={OLX_COLORS.mutedLight} />
            </Pressable>
          </View>

          {/* 4. App Preferences & Safety */}
          <Text style={styles.sectionLabel}>PREFERENCES & SAFETY</Text>
          <View style={styles.menuCard}>
            <Pressable onPress={() => setLocationModalOpen(true)} style={styles.menuRow}>
              <View style={[styles.menuIconBg, { backgroundColor: '#ECFDF5' }]}>
                <Ionicons name="location-outline" size={18} color={OLX_COLORS.success} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.menuText}>Default Location</Text>
                <Text style={styles.menuHint} numberOfLines={1}>
                  {location.locality ? `${location.locality}, ` : ''}
                  {location.city}
                  {location.radiusKm > 0 ? ` (${location.radiusKm} km)` : ''}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={OLX_COLORS.mutedLight} />
            </Pressable>

            <View style={styles.menuRow}>
              <View style={[styles.menuIconBg, { backgroundColor: '#F3E8FF' }]}>
                <Ionicons name="language-outline" size={18} color="#7C3AED" />
              </View>
              <Text style={styles.menuText}>App Language</Text>
              <View style={styles.langSwitch}>
                <Pressable
                  onPress={() => setLanguage('en')}
                  style={[styles.langOption, language === 'en' && styles.langOptionActive]}
                >
                  <Text
                    style={[
                      styles.langOptionText,
                      language === 'en' && styles.langOptionTextActive,
                    ]}
                  >
                    EN
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setLanguage('hi')}
                  style={[styles.langOption, language === 'hi' && styles.langOptionActive]}
                >
                  <Text
                    style={[
                      styles.langOptionText,
                      language === 'hi' && styles.langOptionTextActive,
                    ]}
                  >
                    हिंदी
                  </Text>
                </Pressable>
              </View>
            </View>

            <Pressable onPress={() => router.push('/legal/safety')} style={styles.menuRow}>
              <View style={[styles.menuIconBg, { backgroundColor: '#FEF3C7' }]}>
                <Ionicons name="shield-checkmark-outline" size={18} color={OLX_COLORS.warning} />
              </View>
              <Text style={styles.menuText}>Buyer & Seller Safety Guide</Text>
              <Ionicons name="chevron-forward" size={18} color={OLX_COLORS.mutedLight} />
            </Pressable>

            <Pressable onPress={() => router.push('/legal/privacy')} style={styles.menuRow}>
              <View style={[styles.menuIconBg, { backgroundColor: OLX_COLORS.canvas }]}>
                <Ionicons name="lock-closed-outline" size={18} color={OLX_COLORS.teal} />
              </View>
              <Text style={styles.menuText}>Privacy Policy</Text>
              <Ionicons name="chevron-forward" size={18} color={OLX_COLORS.mutedLight} />
            </Pressable>

            <Pressable
              onPress={() => router.push('/legal/terms')}
              style={[styles.menuRow, !userId && { borderBottomWidth: 0 }]}
            >
              <View style={[styles.menuIconBg, { backgroundColor: OLX_COLORS.canvas }]}>
                <Ionicons name="document-text-outline" size={18} color={OLX_COLORS.teal} />
              </View>
              <Text style={styles.menuText}>Terms of Service</Text>
              <Ionicons name="chevron-forward" size={18} color={OLX_COLORS.mutedLight} />
            </Pressable>

            {userId && (
              <Pressable
                onPress={() => setBlockedModalOpen(true)}
                style={[styles.menuRow, { borderBottomWidth: 0 }]}
              >
                <View style={[styles.menuIconBg, { backgroundColor: OLX_COLORS.dangerBg }]}>
                  <Ionicons name="ban-outline" size={18} color={OLX_COLORS.danger} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.menuText}>Blocked Sellers</Text>
                  <Text style={styles.menuHint}>
                    {blockedSellers.length > 0
                      ? `${blockedSellers.length} seller(s) hidden from your feed`
                      : 'No sellers blocked'}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={OLX_COLORS.mutedLight} />
              </Pressable>
            )}
          </View>

          {/* 5. Account Session & Data Controls */}
          {userId && (
            <>
              <Text style={styles.sectionLabel}>ACCOUNT CONTROLS</Text>
              <View style={styles.menuCard}>
                <Pressable onPress={handleSignOut} style={styles.menuRow}>
                  <View style={[styles.menuIconBg, { backgroundColor: OLX_COLORS.canvas }]}>
                    <Ionicons name="log-out-outline" size={18} color={OLX_COLORS.teal} />
                  </View>
                  <Text style={styles.menuText}>Sign Out</Text>
                  <Ionicons name="chevron-forward" size={18} color={OLX_COLORS.mutedLight} />
                </Pressable>

                <Pressable
                  onPress={handleDeleteAccount}
                  disabled={deleting}
                  style={[styles.menuRow, { borderBottomWidth: 0 }]}
                >
                  <View style={[styles.menuIconBg, { backgroundColor: OLX_COLORS.dangerBg }]}>
                    <Ionicons name="trash-outline" size={18} color={OLX_COLORS.danger} />
                  </View>
                  <Text style={[styles.menuText, { color: OLX_COLORS.danger }]}>
                    {deleting ? 'Deleting Account...' : t.deleteAccount}
                  </Text>
                </Pressable>
              </View>
            </>
          )}

          <Text style={[styles.footerText, isCompact && { fontSize: 10 }]}>
            BechDe v1.0.0 • Made for India Local Classifieds
          </Text>
        </View>
      </ScrollView>

      {/* Blocked Sellers Modal */}
      <Modal visible={blockedModalOpen} animationType="slide" transparent onRequestClose={() => setBlockedModalOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { width: '100%', maxWidth: maxContentWidth, alignSelf: 'center', paddingBottom: Math.max(bottomInset, 22) }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Blocked Sellers</Text>
              <Pressable onPress={() => setBlockedModalOpen(false)} hitSlop={10}>
                <Ionicons name="close" size={22} color={OLX_COLORS.teal} />
              </Pressable>
            </View>
            {blockedSellers.length === 0 ? (
              <Text style={{ color: OLX_COLORS.muted, fontSize: 13, paddingVertical: 20, textAlign: 'center' }}>
                You haven&apos;t blocked any sellers.
              </Text>
            ) : (
              <ScrollView showsVerticalScrollIndicator={false}>
                {blockedSellers.map((seller) => (
                  <View key={seller.id} style={styles.menuRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.menuText}>{seller.name}</Text>
                      <Text style={styles.menuHint}>{seller.city}</Text>
                    </View>
                    <Pressable
                      onPress={async () => {
                        if (!userId) return;
                        try {
                          await unblockUser(userId, seller.id);
                          setBlockedSellers((prev) => prev.filter((x) => x.id !== seller.id));
                          Alert.alert('Seller Unblocked', `${seller.name}'s ads will show in your feed again.`);
                        } catch (err) {
                          Alert.alert('Error', err instanceof Error ? err.message : 'Unable to unblock.');
                        }
                      }}
                      style={{
                        backgroundColor: '#E0F7F6',
                        paddingHorizontal: 12,
                        paddingVertical: 7,
                        borderRadius: RADIUS.sm,
                        borderWidth: 1,
                        borderColor: OLX_COLORS.teal,
                      }}
                    >
                      <Text style={{ color: OLX_COLORS.teal, fontWeight: '800', fontSize: 12 }}>Unblock</Text>
                    </Pressable>
                  </View>
                ))}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      {/* Edit Profile Modal */}
      <Modal visible={editModalOpen} animationType="slide" transparent onRequestClose={() => setEditModalOpen(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBackdrop}
        >
          <View style={[styles.modalSheet, { paddingBottom: Math.max(bottomInset, 22) }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Edit Profile</Text>
              <Pressable onPress={() => setEditModalOpen(false)} hitSlop={10}>
                <Ionicons name="close" size={22} color={OLX_COLORS.teal} />
              </Pressable>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <View style={styles.modalAvatarSection}>
                <Pressable onPress={handlePickAvatar} style={styles.avatarWrapLarge}>
                  {avatarUri ? (
                    <Image source={{ uri: avatarUri }} style={styles.avatarImgLarge} contentFit="cover" />
                  ) : (
                    <View style={styles.avatarLarge}>
                      <Text style={styles.avatarTextLarge}>
                        {(name || profile?.name || 'B').slice(0, 1).toUpperCase()}
                      </Text>
                    </View>
                  )}
                  <View style={styles.camBadgeLarge}>
                    <Ionicons name="camera" size={14} color="#FFFFFF" />
                  </View>
                </Pressable>
                <Pressable onPress={handlePickAvatar}>
                  <Text style={styles.changePhotoText}>Change Profile Photo</Text>
                </Pressable>
              </View>

              <Text style={styles.label}>Full Name *</Text>
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="Your display name"
                style={styles.input}
              />

              <Text style={styles.label}>Phone Number (Optional)</Text>
              <TextInput
                value={phone}
                onChangeText={setPhone}
                placeholder="+91 9876543210"
                keyboardType="phone-pad"
                style={styles.input}
              />

              <View style={styles.twoColRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>City *</Text>
                  <TextInput value={city} onChangeText={setCity} style={styles.input} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>State *</Text>
                  <TextInput value={stateName} onChangeText={setStateName} style={styles.input} />
                </View>
              </View>

              <Text style={styles.label}>Short Bio</Text>
              <TextInput
                value={bio}
                onChangeText={setBio}
                placeholder="Tell buyers a bit about yourself..."
                multiline
                numberOfLines={3}
                style={[styles.input, { minHeight: 72, textAlignVertical: 'top' }]}
              />

              <Pressable
                onPress={handleSaveProfile}
                disabled={savingProfile}
                style={[styles.primaryBtnFull, { marginTop: 18 }]}
              >
                {savingProfile ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>Save Profile Changes</Text>
                )}
              </Pressable>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <SubscriptionModal
        visible={subModalOpen}
        quota={quota}
        reason="upgrade"
        onClose={() => setSubModalOpen(false)}
        onSuccess={loadQuota}
      />

      <LocationPickerModal
        visible={locationModalOpen}
        current={location}
        onSelect={setLocation}
        onClose={() => setLocationModalOpen(false)}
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
  headerTitle: { color: '#FFFFFF', fontSize: 20, fontWeight: '900' },
  headerSub: { color: '#CBD5E1', fontSize: 11, fontWeight: '600', marginTop: 2 },
  headerEditBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: OLX_COLORS.yellow,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
  },
  headerEditText: { color: OLX_COLORS.teal, fontSize: 12, fontWeight: '900' },
  scroll: { backgroundColor: OLX_COLORS.canvas, padding: 14, flexGrow: 1 },
  heroCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    padding: 16,
  },
  profileTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatarWrap: { position: 'relative' },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: OLX_COLORS.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImg: { width: 60, height: 60, borderRadius: 30, backgroundColor: OLX_COLORS.borderLight },
  avatarText: { color: OLX_COLORS.yellow, fontSize: 24, fontWeight: '900' },
  camBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: OLX_COLORS.blue,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  adminBadgeChip: {
    backgroundColor: OLX_COLORS.teal,
    borderRadius: RADIUS.full,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  adminBadgeText: { fontSize: 9, fontWeight: '900', color: OLX_COLORS.yellow, letterSpacing: 0.4 },
  adminCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: OLX_COLORS.teal,
    borderRadius: RADIUS.lg,
    padding: 14,
  },
  adminIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: OLX_COLORS.yellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  adminTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  adminCardTitle: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
  adminAccessTag: {
    backgroundColor: 'rgba(35, 229, 219, 0.22)',
    borderRadius: RADIUS.full,
    paddingHorizontal: 7,
    paddingVertical: 1,
  },
  adminAccessTagText: { fontSize: 9, fontWeight: '900', color: '#23E5DB' },
  adminCardSub: { color: '#C7ECEA', fontSize: 11, marginTop: 2, lineHeight: 15 },
  userName: { fontSize: 18, fontWeight: '900', color: OLX_COLORS.teal, flexShrink: 1 },
  userMeta: { fontSize: 12, color: OLX_COLORS.muted, marginTop: 2 },
  locTagRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  locTagText: { fontSize: 12, fontWeight: '600', color: OLX_COLORS.muted, flex: 1 },
  bioText: {
    marginTop: 12,
    fontSize: 13,
    lineHeight: 18,
    color: OLX_COLORS.teal,
    backgroundColor: OLX_COLORS.canvas,
    padding: 10,
    borderRadius: RADIUS.sm,
  },
  statsGrid: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
    paddingVertical: 10,
    backgroundColor: OLX_COLORS.canvas,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: OLX_COLORS.borderLight,
  },
  statBox: { flex: 1, alignItems: 'center', paddingHorizontal: 4 },
  statNum: { fontSize: 17, fontWeight: '900', color: OLX_COLORS.teal },
  statLabel: { fontSize: 11, fontWeight: '700', color: OLX_COLORS.muted, marginTop: 2 },
  statDivider: { width: 1, height: 28, backgroundColor: OLX_COLORS.border },
  heroActions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1.5,
    borderColor: OLX_COLORS.teal,
    borderRadius: RADIUS.sm,
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  secondaryBtnText: { color: OLX_COLORS.teal, fontWeight: '800', fontSize: 13 },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: OLX_COLORS.teal,
    borderRadius: RADIUS.sm,
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  primaryBtnFull: {
    backgroundColor: OLX_COLORS.teal,
    borderRadius: RADIUS.sm,
    paddingVertical: 13,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
  guestBadgeRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  guestIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: OLX_COLORS.yellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guestTitle: { fontSize: 18, fontWeight: '900', color: OLX_COLORS.teal },
  guestSub: { fontSize: 12, color: OLX_COLORS.muted, marginTop: 2, lineHeight: 17 },
  guestPerks: { gap: 6, marginBottom: 14 },
  perkItem: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  perkText: { fontSize: 13, fontWeight: '600', color: OLX_COLORS.teal },
  planCard: {
    backgroundColor: '#FFFDF2',
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    borderColor: OLX_COLORS.yellow,
    padding: 14,
    gap: 8,
  },
  planCardActive: {
    backgroundColor: OLX_COLORS.successBg,
    borderColor: '#86EFAC',
  },
  planTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  planTitleWrap: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  planTitle: { fontSize: 14, fontWeight: '900', color: OLX_COLORS.teal, flexShrink: 1 },
  planPill: {
    backgroundColor: OLX_COLORS.teal,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
  },
  planPillText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900' },
  planDesc: { fontSize: 12, color: OLX_COLORS.muted, lineHeight: 17 },
  progressTrack: {
    height: 6,
    backgroundColor: OLX_COLORS.borderLight,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: 3 },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: OLX_COLORS.muted,
    letterSpacing: 0.6,
    marginTop: 4,
    paddingHorizontal: 4,
  },
  menuCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    paddingHorizontal: 12,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: OLX_COLORS.borderLight,
  },
  menuIconBg: {
    width: 34,
    height: 34,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuText: { flex: 1, fontSize: 14, fontWeight: '700', color: OLX_COLORS.teal },
  menuHint: { fontSize: 11, color: OLX_COLORS.muted, marginTop: 1 },
  langSwitch: {
    flexDirection: 'row',
    backgroundColor: OLX_COLORS.canvas,
    borderRadius: RADIUS.full,
    padding: 3,
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
  },
  langOption: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: RADIUS.full },
  langOptionActive: { backgroundColor: OLX_COLORS.teal },
  langOptionText: { fontSize: 11, fontWeight: '800', color: OLX_COLORS.muted },
  langOptionTextActive: { color: '#FFFFFF' },
  footerText: { textAlign: 'center', fontSize: 11, color: OLX_COLORS.mutedLight, paddingVertical: 8 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: RADIUS.lg,
    borderTopRightRadius: RADIUS.lg,
    paddingHorizontal: 18,
    paddingTop: 16,
    maxHeight: '90%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  modalTitle: { fontSize: 18, fontWeight: '900', color: OLX_COLORS.teal },
  modalAvatarSection: { alignItems: 'center', marginBottom: 10, gap: 6 },
  avatarWrapLarge: { position: 'relative' },
  avatarLarge: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: OLX_COLORS.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImgLarge: { width: 76, height: 76, borderRadius: 38, backgroundColor: OLX_COLORS.borderLight },
  avatarTextLarge: { color: OLX_COLORS.yellow, fontSize: 30, fontWeight: '900' },
  camBadgeLarge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: OLX_COLORS.blue,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  changePhotoText: { fontSize: 13, fontWeight: '800', color: OLX_COLORS.blue },
  twoColRow: { flexDirection: 'row', gap: 10 },
  label: { fontSize: 12, fontWeight: '800', color: OLX_COLORS.teal, marginTop: 10, marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: OLX_COLORS.teal,
    backgroundColor: '#FFFFFF',
  },
});
