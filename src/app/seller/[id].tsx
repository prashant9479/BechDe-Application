import React, { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { OLX_COLORS } from '@/lib/theme';
import { useResponsiveLayout } from '@/lib/layout';
import { useApp } from '@/context/AppContext';
import { fetchSellerProfileAndListings } from '@/lib/api';
import { ListingCard } from '@/components/ListingCard';
import type { Listing, UserProfile } from '@/types/models';

export default function SellerStorefrontScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { wishlistIds, toggleWishlist } = useApp();
  const { gridColumns, gridGap, gridContainerWidth, cardWidth, maxContentWidth, bottomInset, isTablet } =
    useResponsiveLayout();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!id) return;
    fetchSellerProfileAndListings(String(id))
      .then((res) => {
        setProfile(res.profile);
        setListings(res.listings);
      })
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={OLX_COLORS.teal} />
      </View>
    );
  }

  return (
    <FlatList
      key={`seller-grid-${gridColumns}`}
      data={listings}
      keyExtractor={(item) => item.id}
      numColumns={gridColumns}
      columnWrapperStyle={{
        gap: gridGap,
        paddingHorizontal: gridGap,
        marginBottom: gridGap,
        ...(isTablet ? { width: gridContainerWidth, alignSelf: 'center' as const } : {}),
      }}
      contentContainerStyle={[styles.grid, { paddingBottom: Math.max(bottomInset, 24) }]}
      ListHeaderComponent={
        <View
          style={[
            styles.headerCard,
            { width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' },
          ]}
        >
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>
              {(profile?.name || 'B').slice(0, 1).toUpperCase()}
            </Text>
          </View>
          <View style={styles.nameRow}>
            <Text style={styles.name}>{profile?.name || 'BechDe Seller'}</Text>
            {profile?.isVerified && (
              <Ionicons name="shield-checkmark" size={18} color={OLX_COLORS.blue} />
            )}
          </View>
          <Text style={styles.meta}>
            {profile?.city}, {profile?.state} • {listings.length} active ads
          </Text>
          {profile?.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}
        </View>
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
        <View style={styles.center}>
          <Text style={{ color: OLX_COLORS.muted, marginTop: 24 }}>No active ads from this seller.</Text>
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  grid: { paddingHorizontal: 0, paddingTop: 6, backgroundColor: OLX_COLORS.canvas, flexGrow: 1 },
  headerCard: {
    backgroundColor: '#FFFFFF',
    padding: 18,
    marginBottom: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    alignItems: 'center',
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: OLX_COLORS.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: OLX_COLORS.yellow, fontSize: 26, fontWeight: '900' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  name: { fontSize: 18, fontWeight: '900', color: OLX_COLORS.teal },
  meta: { fontSize: 12, color: OLX_COLORS.muted, marginTop: 4 },
  bio: { fontSize: 13, color: OLX_COLORS.teal, textAlign: 'center', marginTop: 8 },
});
