import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { OLX_COLORS, RADIUS } from '@/lib/theme';
import { useResponsiveLayout } from '@/lib/layout';
import { useApp } from '@/context/AppContext';
import { getCachedListings, searchListings } from '@/lib/api';
import { ListingCard } from '@/components/ListingCard';
import { LocationPickerModal } from '@/components/LocationPickerModal';
import type { Listing } from '@/types/models';

export default function HomeScreen() {
  const {
    t,
    language,
    setLanguage,
    location,
    setLocation,
    categories,
    wishlistIds,
    toggleWishlist,
    isDemoMode,
    isOffline,
  } = useApp();

  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const { gridColumns, gridGap, gridContainerWidth, cardWidth, isCompact, isTablet } =
    useResponsiveLayout();

  // Instant stale-while-revalidate hydration from cached listings on launch
  useEffect(() => {
    let active = true;
    getCachedListings().then((cached) => {
      if (active && cached.length > 0) {
        setListings((prev) => (prev.length === 0 ? cached : prev));
        setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const loadListings = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      try {
        const data = await searchListings({
          categorySlug: selectedCategory || undefined,
          city: location.city,
          latitude: location.latitude,
          longitude: location.longitude,
          radiusKm: location.radiusKm,
          sort: location.latitude ? 'nearest' : 'newest',
          limit: 30,
        });
        setListings(data);
      } catch {
        // Keep existing cached list if transient error occurs
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [selectedCategory, location]
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      searchListings({
        categorySlug: selectedCategory || undefined,
        city: location.city,
        latitude: location.latitude,
        longitude: location.longitude,
        radiusKm: location.radiusKm,
        sort: location.latitude ? 'nearest' : 'newest',
        limit: 30,
      })
        .then((data) => {
          if (active) setListings(data);
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLoading(false);
        });
      return () => {
        active = false;
      };
    }, [selectedCategory, location])
  );

  const locationLabel = location.locality
    ? `${location.locality}, ${location.city}`
    : location.city;

  const renderHeader = () => (
    <View>
      {isOffline && (
        <View style={styles.offlineBanner}>
          <Ionicons name="cloud-offline-outline" size={16} color="#FFFFFF" />
          <Text style={styles.offlineText}>{t.offlineBanner}</Text>
        </View>
      )}

      {isDemoMode && (
        <View style={styles.demoBanner}>
          <Ionicons name="information-circle-outline" size={15} color={OLX_COLORS.teal} />
          <Text style={styles.demoText}>
            Preview Mode — add Supabase keys in .env to connect live cloud database & chat
          </Text>
        </View>
      )}

      {/* Categories Strip */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>{t.allCategories}</Text>
        <Pressable onPress={() => router.push('/search')}>
          <Text style={styles.seeAllText}>See all</Text>
        </Pressable>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.catStrip}
      >
        <Pressable
          onPress={() => setSelectedCategory('')}
          style={[styles.catChip, selectedCategory === '' && styles.catChipActive]}
        >
          <View
            style={[
              styles.catIconCircle,
              selectedCategory === '' && styles.catIconCircleActive,
            ]}
          >
            <Ionicons
              name="apps-outline"
              size={22}
              color={selectedCategory === '' ? OLX_COLORS.teal : OLX_COLORS.teal}
            />
          </View>
          <Text style={styles.catLabel} numberOfLines={2}>
            All
          </Text>
        </Pressable>

        {categories.map((cat) => {
          const active = selectedCategory === cat.slug;
          return (
            <Pressable
              key={cat.id}
              onPress={() => setSelectedCategory(active ? '' : cat.slug)}
              style={[styles.catChip, active && styles.catChipActive]}
            >
              <View style={[styles.catIconCircle, active && styles.catIconCircleActive]}>
                <Ionicons
                  name={cat.icon as keyof typeof Ionicons.glyphMap}
                  size={22}
                  color={OLX_COLORS.teal}
                />
              </View>
              <Text style={styles.catLabel} numberOfLines={2}>
                {language === 'hi' ? cat.nameHi : cat.name}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle} numberOfLines={1}>
          {location.latitude ? t.nearbyListings : t.freshRecommendations}
        </Text>
        <Text style={styles.countText}>
          {listings.length} {listings.length === 1 ? 'ad' : 'ads'}
        </Text>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      {/* Top OLX Teal App Bar */}
      <View style={[styles.topBar, isCompact && styles.topBarCompact]}>
        <View style={styles.topRow}>
          <View style={styles.brandRow}>
            <Text style={[styles.brandText, isCompact && { fontSize: 18 }]}>BechDe</Text>
            <Text style={styles.brandBadge}>IN</Text>
          </View>

          <Pressable
            onPress={() => setLocationModalOpen(true)}
            style={styles.locationPill}
            accessibilityRole="button"
            accessibilityLabel="Change location"
          >
            <Ionicons name="location" size={14} color={OLX_COLORS.cyan} />
            <Text style={styles.locationText} numberOfLines={1}>
              {locationLabel}
              {location.radiusKm > 0 ? ` (${location.radiusKm}km)` : ''}
            </Text>
            <Ionicons name="chevron-down" size={14} color="#FFFFFF" />
          </Pressable>

          <Pressable
            onPress={() => setLanguage(language === 'en' ? 'hi' : 'en')}
            style={styles.langBtn}
          >
            <Text style={styles.langText}>{language === 'en' ? 'हिंदी' : 'EN'}</Text>
          </Pressable>
        </View>

        <Pressable
          onPress={() => router.push('/search')}
          style={styles.searchBar}
          accessibilityRole="search"
        >
          <Ionicons name="search" size={18} color={OLX_COLORS.teal} />
          <Text style={styles.searchPlaceholder} numberOfLines={1}>
            {t.searchPlaceholder}
          </Text>
        </Pressable>
      </View>

      {loading && listings.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={OLX_COLORS.teal} />
        </View>
      ) : (
        <FlatList
          key={`home-grid-${gridColumns}`}
          data={listings}
          keyExtractor={(item) => item.id}
          numColumns={gridColumns}
          initialNumToRender={6}
          maxToRenderPerBatch={6}
          windowSize={5}
          removeClippedSubviews
          ListHeaderComponent={renderHeader}
          columnWrapperStyle={{
            gap: gridGap,
            paddingHorizontal: gridGap,
            marginBottom: gridGap,
            ...(isTablet ? { width: gridContainerWidth, alignSelf: 'center' as const } : {}),
          }}
          contentContainerStyle={styles.gridContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadListings(true)}
              colors={[OLX_COLORS.teal]}
            />
          }
          renderItem={({ item }) => (
            <ListingCard
              item={item}
              width={cardWidth}
              isFavorite={wishlistIds.has(item.id)}
              onPress={() => router.push(`/item/${item.id}`)}
              onToggleFavorite={() => toggleWishlist(item.id)}
            />
          )}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons name="search-outline" size={44} color={OLX_COLORS.mutedLight} />
              <Text style={styles.emptyTitle}>{t.noListings}</Text>
              <Text style={styles.emptySub}>{t.tryAdjusting}</Text>
              <Pressable
                onPress={() => {
                  setSelectedCategory('');
                  setLocation({ city: 'All India', state: 'India', radiusKm: 0 });
                }}
                style={styles.resetBtn}
              >
                <Text style={styles.resetBtnText}>Show All India Ads</Text>
              </Pressable>
            </View>
          }
        />
      )}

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
  topBar: {
    backgroundColor: OLX_COLORS.teal,
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 12,
    gap: 10,
  },
  topBarCompact: {
    paddingHorizontal: 10,
    gap: 8,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0 },
  brandText: { color: '#FFFFFF', fontSize: 20, fontWeight: '900', letterSpacing: -0.5 },
  brandBadge: {
    backgroundColor: OLX_COLORS.cyan,
    color: OLX_COLORS.teal,
    fontSize: 9,
    fontWeight: '900',
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 3,
  },
  locationPill: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: OLX_COLORS.tealLight,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
  },
  locationText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700', flex: 1 },
  langBtn: {
    flexShrink: 0,
    backgroundColor: OLX_COLORS.tealDark,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: OLX_COLORS.tealLight,
  },
  langText: { color: OLX_COLORS.yellow, fontSize: 11, fontWeight: '800' },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  searchPlaceholder: { color: OLX_COLORS.muted, fontSize: 13, flex: 1 },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: OLX_COLORS.danger,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  offlineText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700', flex: 1 },
  demoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: OLX_COLORS.warningBg,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#FDE68A',
  },
  demoText: { color: OLX_COLORS.teal, fontSize: 11, fontWeight: '600', flex: 1 },
  gridContent: {
    backgroundColor: OLX_COLORS.canvas,
    paddingHorizontal: 0,
    paddingBottom: 24,
    flexGrow: 1,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 8,
  },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: OLX_COLORS.teal, flexShrink: 1 },
  seeAllText: { fontSize: 13, fontWeight: '700', color: OLX_COLORS.blue },
  countText: { fontSize: 12, color: OLX_COLORS.muted, fontWeight: '600', flexShrink: 0 },
  catStrip: { paddingHorizontal: 10, paddingBottom: 4, gap: 6 },
  catChip: {
    minWidth: 86,
    maxWidth: 112,
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 6,
    borderRadius: RADIUS.md,
  },
  catChipActive: { backgroundColor: '#E0F7F6' },
  catIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 5,
  },
  catIconCircleActive: {
    backgroundColor: OLX_COLORS.cyan,
    borderColor: OLX_COLORS.teal,
  },
  catLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: OLX_COLORS.teal,
    textAlign: 'center',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: OLX_COLORS.canvas,
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 50,
    paddingHorizontal: 24,
  },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: OLX_COLORS.teal, marginTop: 12 },
  emptySub: { fontSize: 13, color: OLX_COLORS.muted, marginTop: 4, textAlign: 'center' },
  resetBtn: {
    marginTop: 16,
    backgroundColor: OLX_COLORS.teal,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: RADIUS.sm,
  },
  resetBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
});
