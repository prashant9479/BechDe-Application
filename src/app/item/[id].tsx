import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Stack, useLocalSearchParams, router } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { OLX_COLORS, RADIUS } from '@/lib/theme';
import { useResponsiveLayout } from '@/lib/layout';
import { formatINR, timeAgo } from '@/lib/format';
import { useApp } from '@/context/AppContext';
import { blockUser, fetchListingById, incrementListingContacts, sendMessage, startOrOpenChat } from '@/lib/api';
import { ReportModal } from '@/components/ReportModal';
import type { Listing } from '@/types/models';

export default function ItemDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const {
    width: screenWidth,
    carouselHeight,
    maxContentWidth,
    bottomInset,
    topInset,
    isCompact,
    isTablet,
  } = useResponsiveLayout();
  const { userId, t, wishlistIds, toggleWishlist } = useApp();

  const [listing, setListing] = useState<Listing | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeSlide, setActiveSlide] = useState(0);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [offerModalOpen, setOfferModalOpen] = useState(false);
  const [offerInput, setOfferInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    let active = true;
    fetchListingById(String(id))
      .then((data) => {
        if (!active) return;
        setListing(data);
        if (data) setOfferInput(String(Math.round(data.price * 0.9)));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={OLX_COLORS.teal} />
      </View>
    );
  }

  if (!listing) {
    return (
      <View style={styles.center}>
        <Ionicons name="alert-circle-outline" size={44} color={OLX_COLORS.mutedLight} />
        <Text style={styles.notFoundText}>This listing is unavailable or removed.</Text>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backBtnText}>Go Back</Text>
        </Pressable>
      </View>
    );
  }

  const isOwner = userId === listing.sellerId;
  const isFav = wishlistIds.has(listing.id);
  const images = listing.images.length > 0 ? listing.images : [listing.thumbnailUrl].filter(Boolean);

  const handleShare = async () => {
    const webUrl = process.env.EXPO_PUBLIC_WEB_URL || 'https://bechde.vercel.app';
    await Share.share({
      message: `${listing.title} — ${formatINR(listing.price)} in ${listing.city} on BechDe: ${webUrl}/item/${listing.slug}`,
    }).catch(() => {});
  };

  const handleChat = async () => {
    if (!userId) {
      router.push('/auth/login');
      return;
    }
    if (isOwner) {
      router.push('/(tabs)/my-ads');
      return;
    }
    setChatBusy(true);
    try {
      const convId = await startOrOpenChat(listing.id);
      router.push(`/chat/${convId}`);
    } catch (e) {
      Alert.alert('Chat Unavailable', e instanceof Error ? e.message : 'Unable to start chat.');
    } finally {
      setChatBusy(false);
    }
  };

  const handleSendOffer = async () => {
    const amt = Math.round(Number(offerInput));
    if (!Number.isFinite(amt) || amt <= 0) {
      Alert.alert('Invalid Offer', 'Enter a valid amount in ₹.');
      return;
    }
    if (!userId) {
      setOfferModalOpen(false);
      router.push('/auth/login');
      return;
    }
    setChatBusy(true);
    try {
      const convId = await startOrOpenChat(listing.id);
      await sendMessage({
        conversationId: convId,
        type: 'OFFER',
        content: `Offer of ${formatINR(amt)}`,
        offerAmount: amt,
      });
      setOfferModalOpen(false);
      router.push(`/chat/${convId}`);
    } catch (e) {
      Alert.alert('Offer Failed', e instanceof Error ? e.message : 'Could not send offer.');
    } finally {
      setChatBusy(false);
    }
  };

  const handleBlockSeller = () => {
    if (!userId) {
      router.push('/auth/login');
      return;
    }
    Alert.alert(
      'Block Seller',
      `Hide all ads and messages from ${listing.sellerName}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Block',
          style: 'destructive',
          onPress: async () => {
            try {
              await blockUser(userId, listing.sellerId);
              Alert.alert('Blocked', `${listing.sellerName} has been blocked.`);
              router.back();
            } catch (e) {
              Alert.alert('Error', e instanceof Error ? e.message : 'Failed to block user.');
            }
          },
        },
      ]
    );
  };

  const attrEntries = Object.entries(listing.attributes || {}).filter(
    ([, v]) => v !== '' && v !== null && v !== undefined
  );

  return (
    <View style={styles.root}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable
              onPress={() => router.replace('/(tabs)')}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Go to Home"
              style={{ paddingLeft: 12, paddingVertical: 4 }}
            >
              <Ionicons name="home-outline" size={21} color="#FFFFFF" />
            </Pressable>
          ),
        }}
      />
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: 92 + Math.max(bottomInset, 8) },
        ]}
      >
        {/* Image Carousel */}
        <View style={[styles.carouselWrap, { height: carouselHeight }]}>
          {images.length > 0 ? (
            <FlatList
              data={images}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              keyExtractor={(uri, idx) => `${uri}-${idx}`}
              onMomentumScrollEnd={(e) => {
                const idx = Math.round(e.nativeEvent.contentOffset.x / screenWidth);
                setActiveSlide(idx);
              }}
              renderItem={({ item: uri }) => (
                <Pressable onPress={() => setZoomOpen(true)}>
                  <Image
                    source={{ uri }}
                    style={{ width: screenWidth, height: carouselHeight }}
                    contentFit="cover"
                  />
                </Pressable>
              )}
            />
          ) : (
            <View style={styles.noPhoto}>
              <Ionicons name="image-outline" size={48} color={OLX_COLORS.mutedLight} />
            </View>
          )}

          <View style={styles.topActions}>
            <Pressable onPress={handleShare} style={styles.circleAction}>
              <Ionicons name="share-social-outline" size={20} color={OLX_COLORS.teal} />
            </Pressable>
            <Pressable onPress={() => toggleWishlist(listing.id)} style={styles.circleAction}>
              <Ionicons
                name={isFav ? 'heart' : 'heart-outline'}
                size={20}
                color={isFav ? OLX_COLORS.danger : OLX_COLORS.teal}
              />
            </Pressable>
          </View>

          {images.length > 1 && (
            <View style={styles.counterBadge}>
              <Text style={styles.counterText}>
                {activeSlide + 1} / {images.length}
              </Text>
            </View>
          )}
        </View>

        {/* Price & Title Card */}
        <View style={{ width: '100%', maxWidth: isTablet ? 720 : undefined, alignSelf: 'center' }}>
        <View style={styles.card}>
          <View style={styles.priceRow}>
            <Text style={styles.price}>{formatINR(listing.price)}</Text>
            {listing.isNegotiable && (
              <View style={styles.negBadge}>
                <Text style={styles.negText}>{t.negotiable}</Text>
              </View>
            )}
            {listing.aiVerified && (
              <View style={styles.aiBadge}>
                <Ionicons name="shield-checkmark" size={12} color={OLX_COLORS.success} />
                <Text style={styles.aiBadgeText}>AI Verified</Text>
              </View>
            )}
          </View>

          <Text style={styles.title}>{listing.title}</Text>

          <View style={styles.metaRow}>
            <View style={styles.metaItem}>
              <Ionicons name="location-outline" size={14} color={OLX_COLORS.muted} />
              <Text style={styles.metaText}>
                {listing.locality}, {listing.city}, {listing.state}
              </Text>
            </View>
            <Text style={styles.metaText}>{timeAgo(listing.createdAt)}</Text>
          </View>

          <View style={styles.statsRow}>
            <Text style={styles.statChip}>
              <Ionicons name="eye-outline" size={12} /> {listing.viewsCount} views
            </Text>
            <Text style={styles.statChip}>
              <Ionicons name="heart-outline" size={12} /> {listing.likesCount} likes
            </Text>
            {isOwner && (
              <Text style={styles.statChip}>
                <Ionicons name="chatbubble-outline" size={12} /> {listing.contactsCount} contacts
              </Text>
            )}
            <Text style={styles.statChip}>{listing.categoryName}</Text>
            {listing.subcategory ? <Text style={styles.statChip}>{listing.subcategory}</Text> : null}
          </View>
        </View>

        {/* Dynamic Details Grid */}
        {attrEntries.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Details & Specifications</Text>
            <View style={styles.specGrid}>
              {attrEntries.map(([key, value]) => (
                <View
                  key={key}
                  style={[styles.specItem, isCompact && { flexBasis: '100%' }]}
                >
                  <Text style={styles.specKey}>{key.replace(/([A-Z])/g, ' $1').toUpperCase()}</Text>
                  <Text style={styles.specVal}>{String(value)}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* Description */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Description</Text>
          <Text style={styles.description}>{listing.description}</Text>
        </View>

        {/* Privacy-safe Location */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Posted In (Approximate Neighborhood)</Text>
          <View style={styles.locBox}>
            <View style={styles.locCircle}>
              <Ionicons name="navigate" size={20} color={OLX_COLORS.blue} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.locTitle}>
                {listing.locality}, {listing.city}
              </Text>
              <Text style={styles.locSub}>
                Exact meetup point is shared safely after chatting with the seller.
              </Text>
            </View>
          </View>
        </View>

        {/* Seller Card */}
        <Pressable
          onPress={() => router.push(`/seller/${listing.sellerId}`)}
          style={styles.card}
        >
          <View style={styles.sellerRow}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>
                {listing.sellerName.slice(0, 1).toUpperCase()}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <Text style={styles.sellerName}>{listing.sellerName}</Text>
                {listing.sellerVerified && (
                  <Ionicons name="shield-checkmark" size={16} color={OLX_COLORS.blue} />
                )}
              </View>
              <Text style={styles.sellerMeta}>
                Member since {listing.sellerMemberSince || '2026'} • Tap to view profile
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={OLX_COLORS.mutedLight} />
          </View>

          {listing.showPhone && listing.sellerPhone && (
            <Pressable
              onPress={() => {
                if (!isOwner) incrementListingContacts(listing.id);
                Linking.openURL(`tel:${listing.sellerPhone}`);
              }}
              style={styles.callBtn}
            >
              <Ionicons name="call-outline" size={16} color={OLX_COLORS.teal} />
              <Text style={styles.callText}>Call {listing.sellerPhone}</Text>
            </Pressable>
          )}
        </Pressable>

        {/* Safety & UGC Controls */}
        <View style={styles.safetyCard}>
          <Ionicons name="shield-half-outline" size={18} color={OLX_COLORS.warning} />
          <Text style={styles.safetyText}>{t.safetyBanner}</Text>
        </View>

        {!isOwner && (
          <View style={styles.ugcRow}>
            <Pressable onPress={() => setReportOpen(true)} style={styles.ugcBtn}>
              <Ionicons name="flag-outline" size={15} color={OLX_COLORS.danger} />
              <Text style={styles.ugcText}>{t.reportAd}</Text>
            </Pressable>
            <Pressable onPress={handleBlockSeller} style={styles.ugcBtn}>
              <Ionicons name="ban-outline" size={15} color={OLX_COLORS.muted} />
              <Text style={[styles.ugcText, { color: OLX_COLORS.muted }]}>{t.blockUser}</Text>
            </Pressable>
          </View>
        )}
        </View>
      </ScrollView>

      {/* Bottom Sticky Action Bar */}
      {listing.status === 'ACTIVE' && (
        <View style={[styles.bottomBar, { paddingBottom: Math.max(bottomInset, 12) }]}>
          {isOwner ? (
            <>
              <Pressable
                onPress={() => router.push(`/(tabs)/sell?editId=${listing.id}`)}
                style={styles.chatBtn}
              >
                <Ionicons name="create-outline" size={18} color="#FFFFFF" />
                <Text style={styles.chatBtnText} numberOfLines={1} adjustsFontSizeToFit>
                  Edit Your Ad
                </Text>
              </Pressable>
              <Pressable
                onPress={() => router.push('/(tabs)/chats')}
                style={styles.offerBtn}
              >
                <Ionicons name="chatbubbles-outline" size={18} color={OLX_COLORS.teal} />
                <Text style={styles.offerBtnText} numberOfLines={1} adjustsFontSizeToFit>
                  Buyer Chats ({listing.contactsCount})
                </Text>
              </Pressable>
            </>
          ) : (
            <>
              <Pressable
                onPress={handleChat}
                disabled={chatBusy}
                style={styles.chatBtn}
              >
                {chatBusy ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons name="chatbubble-ellipses-outline" size={18} color="#FFFFFF" />
                    <Text style={styles.chatBtnText} numberOfLines={1} adjustsFontSizeToFit>
                      {t.chatWithSeller}
                    </Text>
                  </>
                )}
              </Pressable>

              <Pressable
                onPress={() => setOfferModalOpen(true)}
                style={styles.offerBtn}
              >
                <Ionicons name="pricetag-outline" size={18} color={OLX_COLORS.teal} />
                <Text style={styles.offerBtnText} numberOfLines={1} adjustsFontSizeToFit>
                  {t.makeOffer}
                </Text>
              </Pressable>
            </>
          )}
        </View>
      )}

      {/* Lightbox Image Modal */}
      <Modal visible={zoomOpen} transparent onRequestClose={() => setZoomOpen(false)}>
        <View style={styles.zoomBg}>
          <Pressable
            onPress={() => setZoomOpen(false)}
            style={[styles.zoomClose, { top: Math.max(topInset + 8, 24) }]}
          >
            <Ionicons name="close" size={28} color="#FFFFFF" />
          </Pressable>
          {images[activeSlide] && (
            <Image
              source={{ uri: images[activeSlide] }}
              style={{ width: screenWidth, height: '80%' }}
              contentFit="contain"
            />
          )}
        </View>
      </Modal>

      {/* Make Offer Modal */}
      <Modal visible={offerModalOpen} transparent animationType="slide" onRequestClose={() => setOfferModalOpen(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBackdrop}
        >
          <View
            style={[
              styles.offerModalCard,
              {
                width: '100%',
                maxWidth: maxContentWidth,
                alignSelf: 'center',
                paddingBottom: Math.max(bottomInset, 20),
              },
            ]}
          >
            <ScrollView bounces={false} keyboardShouldPersistTaps="handled">
            <Text style={styles.offerModalTitle}>Make an Offer</Text>
            <Text style={styles.offerModalSub}>
              Asking price: {formatINR(listing.price)}
              {!listing.isNegotiable ? ' (Fixed price — seller may decline)' : ''}
            </Text>
            <View style={styles.quickChips}>
              {[0.9, 0.85, 0.8].map((pct) => {
                const val = Math.round(listing.price * pct);
                return (
                  <Pressable
                    key={pct}
                    onPress={() => setOfferInput(String(val))}
                    style={styles.quickChip}
                  >
                    <Text style={styles.quickChipText}>{formatINR(val)}</Text>
                  </Pressable>
                );
              })}
            </View>
            <TextInput
              value={offerInput}
              onChangeText={setOfferInput}
              keyboardType="numeric"
              placeholder="Enter amount in ₹"
              style={styles.offerInput}
            />
            <View style={styles.offerModalBtns}>
              <Pressable onPress={() => setOfferModalOpen(false)} style={styles.cancelOfferBtn}>
                <Text style={styles.cancelOfferText}>Cancel</Text>
              </Pressable>
              <Pressable onPress={handleSendOffer} disabled={chatBusy} style={styles.sendOfferBtn}>
                <Text style={styles.sendOfferText}>Send Offer in Chat</Text>
              </Pressable>
            </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <ReportModal
        visible={reportOpen}
        reporterId={userId}
        listingId={listing.id}
        reportedUserId={listing.sellerId}
        title="Report Listing"
        onClose={() => setReportOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: OLX_COLORS.canvas },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  notFoundText: { fontSize: 15, fontWeight: '700', color: OLX_COLORS.teal, marginTop: 12 },
  backBtn: {
    marginTop: 14,
    backgroundColor: OLX_COLORS.teal,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: RADIUS.sm,
  },
  backBtnText: { color: '#FFFFFF', fontWeight: '700' },
  scroll: { paddingBottom: 96 },
  carouselWrap: { height: 300, backgroundColor: '#111827', position: 'relative' },
  noPhoto: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: OLX_COLORS.borderLight },
  topActions: {
    position: 'absolute',
    top: 12,
    right: 12,
    flexDirection: 'row',
    gap: 10,
  },
  circleAction: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  counterBadge: {
    position: 'absolute',
    bottom: 12,
    right: 12,
    backgroundColor: 'rgba(0,0,0,0.68)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
  },
  counterText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  card: {
    backgroundColor: '#FFFFFF',
    padding: 16,
    marginTop: 8,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: OLX_COLORS.borderLight,
  },
  priceRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  price: { fontSize: 24, fontWeight: '900', color: OLX_COLORS.teal },
  negBadge: {
    backgroundColor: '#E0F7F6',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.sm,
  },
  negText: { fontSize: 11, fontWeight: '800', color: OLX_COLORS.teal },
  aiBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: OLX_COLORS.successBg,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.sm,
  },
  aiBadgeText: { fontSize: 11, fontWeight: '800', color: OLX_COLORS.success },
  title: { fontSize: 17, fontWeight: '700', color: OLX_COLORS.teal, marginTop: 6 },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1 },
  metaText: { fontSize: 12, color: OLX_COLORS.muted },
  statsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  statChip: {
    fontSize: 11,
    fontWeight: '700',
    color: OLX_COLORS.muted,
    backgroundColor: OLX_COLORS.canvas,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.sm,
  },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: OLX_COLORS.teal, marginBottom: 10 },
  specGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  specItem: {
    flexBasis: '46%',
    flexGrow: 1,
    backgroundColor: OLX_COLORS.canvas,
    padding: 10,
    borderRadius: RADIUS.sm,
  },
  specKey: { fontSize: 10, fontWeight: '700', color: OLX_COLORS.mutedLight },
  specVal: { fontSize: 13, fontWeight: '700', color: OLX_COLORS.teal, marginTop: 2 },
  description: { fontSize: 14, lineHeight: 21, color: OLX_COLORS.teal },
  locBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#EFF6FF',
    padding: 12,
    borderRadius: RADIUS.md,
  },
  locCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  locTitle: { fontSize: 14, fontWeight: '800', color: OLX_COLORS.teal },
  locSub: { fontSize: 12, color: OLX_COLORS.muted, marginTop: 2 },
  sellerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: OLX_COLORS.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: OLX_COLORS.yellow, fontSize: 18, fontWeight: '900' },
  sellerName: { fontSize: 15, fontWeight: '800', color: OLX_COLORS.teal },
  sellerMeta: { fontSize: 12, color: OLX_COLORS.muted, marginTop: 2 },
  callBtn: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: OLX_COLORS.teal,
    borderRadius: RADIUS.sm,
    paddingVertical: 10,
  },
  callText: { fontSize: 13, fontWeight: '800', color: OLX_COLORS.teal },
  safetyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    margin: 12,
    padding: 12,
    backgroundColor: OLX_COLORS.warningBg,
    borderRadius: RADIUS.md,
  },
  safetyText: { flex: 1, fontSize: 12, color: OLX_COLORS.teal, fontWeight: '600' },
  ugcRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 24,
    paddingVertical: 8,
  },
  ugcBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, padding: 6 },
  ugcText: { fontSize: 12, fontWeight: '700', color: OLX_COLORS.danger },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    gap: 10,
    padding: 12,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: OLX_COLORS.border,
  },
  chatBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: OLX_COLORS.teal,
    paddingHorizontal: 10,
    paddingVertical: 13,
    borderRadius: RADIUS.sm,
  },
  chatBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800', flexShrink: 1 },
  offerBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: OLX_COLORS.yellow,
    paddingHorizontal: 10,
    paddingVertical: 13,
    borderRadius: RADIUS.sm,
  },
  offerBtnText: { color: OLX_COLORS.teal, fontSize: 13, fontWeight: '900', flexShrink: 1 },
  zoomBg: {
    flex: 1,
    backgroundColor: '#000000',
    justifyContent: 'center',
    alignItems: 'center',
  },
  zoomClose: { position: 'absolute', top: 44, right: 20, zIndex: 10, padding: 8 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  offerModalCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: RADIUS.lg,
    borderTopRightRadius: RADIUS.lg,
    padding: 20,
    maxHeight: '85%',
  },
  offerModalTitle: { fontSize: 18, fontWeight: '900', color: OLX_COLORS.teal },
  offerModalSub: { fontSize: 13, color: OLX_COLORS.muted, marginTop: 2, marginBottom: 14 },
  quickChips: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  quickChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: OLX_COLORS.teal,
    backgroundColor: '#E0F7F6',
  },
  quickChipText: { fontSize: 12, fontWeight: '800', color: OLX_COLORS.teal },
  offerInput: {
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    borderRadius: RADIUS.sm,
    padding: 12,
    fontSize: 18,
    fontWeight: '800',
    color: OLX_COLORS.teal,
    marginBottom: 16,
  },
  offerModalBtns: { flexDirection: 'row', gap: 10 },
  cancelOfferBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    borderRadius: RADIUS.sm,
  },
  cancelOfferText: { fontWeight: '700', color: OLX_COLORS.teal },
  sendOfferBtn: {
    flex: 2,
    alignItems: 'center',
    paddingVertical: 12,
    backgroundColor: OLX_COLORS.teal,
    borderRadius: RADIUS.sm,
  },
  sendOfferText: { fontWeight: '800', color: '#FFFFFF' },
});
