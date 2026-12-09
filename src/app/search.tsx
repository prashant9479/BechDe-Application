import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { OLX_COLORS, RADIUS } from '@/lib/theme';
import { useResponsiveLayout } from '@/lib/layout';
import { useApp } from '@/context/AppContext';
import { searchListings } from '@/lib/api';
import { ListingCard } from '@/components/ListingCard';
import type { Listing, ListingSearchParams } from '@/types/models';

const RECENT_SEARCHES_KEY = 'bechde_recent_searches_v1';

export default function SearchScreen() {
  const { categories, location, wishlistIds, toggleWishlist } = useApp();
  const { gridColumns, gridGap, gridContainerWidth, cardWidth, bottomInset, isTablet } =
    useResponsiveLayout();
  const [query, setQuery] = useState('');
  const [categorySlug, setCategorySlug] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [condition, setCondition] = useState('');
  const [sort, setSort] = useState<ListingSearchParams['sort']>('newest');
  const [showFilters, setShowFilters] = useState(false);
  const [results, setResults] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);

  useEffect(() => {
    AsyncStorage.getItem(RECENT_SEARCHES_KEY)
      .then((val) => {
        if (val) setRecentSearches(JSON.parse(val) as string[]);
      })
      .catch(() => {});
  }, []);

  const runSearch = useCallback(
    async (overrideQuery?: string) => {
      const q = (overrideQuery ?? query).trim();
      setLoading(true);
      try {
        if (q) {
          const next = [q, ...recentSearches.filter((x) => x !== q)].slice(0, 6);
          setRecentSearches(next);
          AsyncStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next)).catch(() => {});
        }
        const data = await searchListings({
          query: q || undefined,
          categorySlug: categorySlug || undefined,
          city: location.city,
          latitude: location.latitude,
          longitude: location.longitude,
          radiusKm: location.radiusKm,
          minPrice: minPrice ? Number(minPrice) : undefined,
          maxPrice: maxPrice ? Number(maxPrice) : undefined,
          condition: condition || undefined,
          sort,
          limit: 30,
        });
        setResults(data);
      } finally {
        setLoading(false);
      }
    },
    [query, categorySlug, location, minPrice, maxPrice, condition, sort, recentSearches]
  );

  useEffect(() => {
    let active = true;
    const q = query.trim();
    searchListings({
      query: q || undefined,
      categorySlug: categorySlug || undefined,
      city: location.city,
      latitude: location.latitude,
      longitude: location.longitude,
      radiusKm: location.radiusKm,
      minPrice: minPrice ? Number(minPrice) : undefined,
      maxPrice: maxPrice ? Number(maxPrice) : undefined,
      condition: condition || undefined,
      sort,
      limit: 30,
    })
      .then((data) => {
        if (active) setResults(data);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categorySlug, sort, condition]);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={8}>
          <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
        </Pressable>
        <View style={styles.inputWrap}>
          <Ionicons name="search" size={16} color={OLX_COLORS.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => runSearch()}
            placeholder="Search iPhone, Swift, 2 BHK..."
            placeholderTextColor={OLX_COLORS.mutedLight}
            returnKeyType="search"
            autoFocus
            style={styles.input}
          />
          {query.length > 0 && (
            <Pressable
              onPress={() => {
                setQuery('');
                runSearch('');
              }}
            >
              <Ionicons name="close-circle" size={18} color={OLX_COLORS.mutedLight} />
            </Pressable>
          )}
        </View>
        <Pressable onPress={() => setShowFilters((v) => !v)} style={styles.filterBtn}>
          <Ionicons name="options-outline" size={20} color="#FFFFFF" />
        </Pressable>
      </View>

      {/* Sort & Category Strip */}
      <View style={styles.strip}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.stripRow}>
          {(
            [
              { id: 'newest', label: 'Newest' },
              { id: 'price_asc', label: 'Price: Low → High' },
              { id: 'price_desc', label: 'Price: High → Low' },
              ...(location.latitude ? [{ id: 'nearest' as const, label: 'Nearest' }] : []),
            ] as { id: NonNullable<ListingSearchParams['sort']>; label: string }[]
          ).map((s) => {
            const active = sort === s.id;
            return (
              <Pressable
                key={s.id}
                onPress={() => setSort(s.id)}
                style={[styles.pill, active && styles.pillActive]}
              >
                <Text style={[styles.pillText, active && styles.pillTextActive]}>{s.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {showFilters && (
        <View style={styles.filterPanel}>
          <Text style={styles.filterLabel}>CATEGORY</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginBottom: 10 }}>
            <Pressable
              onPress={() => setCategorySlug('')}
              style={[styles.pill, categorySlug === '' && styles.pillActive]}
            >
              <Text style={[styles.pillText, categorySlug === '' && styles.pillTextActive]}>All</Text>
            </Pressable>
            {categories.map((c) => (
              <Pressable
                key={c.id}
                onPress={() => setCategorySlug(c.slug)}
                style={[styles.pill, categorySlug === c.slug && styles.pillActive]}
              >
                <Text style={[styles.pillText, categorySlug === c.slug && styles.pillTextActive]}>
                  {c.name}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          <Text style={styles.filterLabel}>PRICE RANGE (₹)</Text>
          <View style={styles.priceRow}>
            <TextInput
              value={minPrice}
              onChangeText={setMinPrice}
              placeholder="Min ₹"
              keyboardType="numeric"
              style={styles.priceInput}
            />
            <Text style={{ color: OLX_COLORS.muted }}>to</Text>
            <TextInput
              value={maxPrice}
              onChangeText={setMaxPrice}
              placeholder="Max ₹"
              keyboardType="numeric"
              style={styles.priceInput}
            />
            <Pressable onPress={() => runSearch()} style={styles.applyBtn}>
              <Text style={styles.applyText}>Apply</Text>
            </Pressable>
          </View>

          <Text style={styles.filterLabel}>CONDITION</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {['', 'Brand New', 'Like New', 'Good', 'Fair'].map((cond) => (
              <Pressable
                key={cond || 'all'}
                onPress={() => setCondition(cond)}
                style={[styles.pill, condition === cond && styles.pillActive]}
              >
                <Text style={[styles.pillText, condition === cond && styles.pillTextActive]}>
                  {cond || 'Any'}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}

      {!query && recentSearches.length > 0 && (
        <View style={styles.recentWrap}>
          <Text style={styles.recentTitle}>RECENT SEARCHES</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {recentSearches.map((item) => (
              <Pressable
                key={item}
                onPress={() => {
                  setQuery(item);
                  runSearch(item);
                }}
                style={styles.recentChip}
              >
                <Ionicons name="time-outline" size={13} color={OLX_COLORS.muted} />
                <Text style={styles.recentText}>{item}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={OLX_COLORS.teal} />
        </View>
      ) : (
        <FlatList
          key={`search-grid-${gridColumns}`}
          data={results}
          keyExtractor={(item) => item.id}
          numColumns={gridColumns}
          columnWrapperStyle={{
            gap: gridGap,
            paddingHorizontal: gridGap,
            marginBottom: gridGap,
            ...(isTablet ? { width: gridContainerWidth, alignSelf: 'center' as const } : {}),
          }}
          contentContainerStyle={[styles.grid, { paddingBottom: Math.max(bottomInset, 24) }]}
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
            <View style={styles.empty}>
              <Ionicons name="search-outline" size={40} color={OLX_COLORS.mutedLight} />
              <Text style={styles.emptyText}>No matching ads found.</Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: OLX_COLORS.teal },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: OLX_COLORS.teal,
  },
  inputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
    minHeight: 42,
  },
  input: { flex: 1, fontSize: 14, color: OLX_COLORS.teal },
  filterBtn: { padding: 6 },
  strip: { backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: OLX_COLORS.borderLight },
  stripRow: { paddingHorizontal: 12, paddingVertical: 8, gap: 8 },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    backgroundColor: OLX_COLORS.canvas,
  },
  pillActive: { backgroundColor: OLX_COLORS.teal, borderColor: OLX_COLORS.teal },
  pillText: { fontSize: 12, fontWeight: '700', color: OLX_COLORS.teal },
  pillTextActive: { color: '#FFFFFF' },
  filterPanel: {
    backgroundColor: '#FFFFFF',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: OLX_COLORS.border,
  },
  filterLabel: { fontSize: 10, fontWeight: '800', color: OLX_COLORS.muted, marginBottom: 6 },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  priceInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 13,
    color: OLX_COLORS.teal,
  },
  applyBtn: {
    backgroundColor: OLX_COLORS.teal,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.sm,
  },
  applyText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  recentWrap: { backgroundColor: OLX_COLORS.canvas, paddingHorizontal: 12, paddingTop: 10 },
  recentTitle: { fontSize: 10, fontWeight: '800', color: OLX_COLORS.muted, marginBottom: 6 },
  recentChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
  },
  recentText: { fontSize: 12, color: OLX_COLORS.teal },
  grid: { backgroundColor: OLX_COLORS.canvas, paddingTop: 10, paddingHorizontal: 0, flexGrow: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: OLX_COLORS.canvas },
  empty: { alignItems: 'center', paddingVertical: 50 },
  emptyText: { marginTop: 10, fontSize: 14, fontWeight: '700', color: OLX_COLORS.muted },
});
