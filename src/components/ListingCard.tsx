import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { OLX_COLORS, RADIUS } from '@/lib/theme';
import { formatINR, timeAgo } from '@/lib/format';
import type { Listing } from '@/types/models';

interface ListingCardProps {
  item: Listing;
  isFavorite: boolean;
  onPress: () => void;
  onToggleFavorite: () => void;
  compact?: boolean;
  width?: number;
}

export function ListingCard({
  item,
  isFavorite,
  onPress,
  onToggleFavorite,
  compact = false,
  width,
}: ListingCardProps) {
  const handleHeartPress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onToggleFavorite();
  };

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        width ? { width, flex: undefined, margin: 0 } : null,
        compact && styles.cardCompact,
        pressed && styles.cardPressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={`${item.title}, ${formatINR(item.price)}`}
    >
      <View style={styles.imageWrapper}>
        {item.thumbnailUrl ? (
          <Image
            source={{ uri: item.thumbnailUrl }}
            style={styles.image}
            contentFit="cover"
            cachePolicy="memory-disk"
            transition={120}
          />
        ) : (
          <View style={styles.placeholder}>
            <Ionicons name="image-outline" size={32} color={OLX_COLORS.mutedLight} />
          </View>
        )}

        {item.isFeatured && (
          <View style={styles.featuredBadge}>
            <Text style={styles.featuredText}>FEATURED</Text>
          </View>
        )}

        {item.status === 'SOLD' && (
          <View style={styles.soldOverlay}>
            <Text style={styles.soldText}>SOLD</Text>
          </View>
        )}

        <Pressable
          onPress={handleHeartPress}
          hitSlop={10}
          style={styles.heartBtn}
          accessibilityRole="button"
          accessibilityLabel={isFavorite ? 'Remove from favorites' : 'Save to favorites'}
        >
          <Ionicons
            name={isFavorite ? 'heart' : 'heart-outline'}
            size={18}
            color={isFavorite ? OLX_COLORS.danger : OLX_COLORS.teal}
          />
        </Pressable>
      </View>

      <View style={[styles.body, item.isFeatured && styles.featuredBorder]}>
        <View style={styles.priceRow}>
          <Text style={styles.price} numberOfLines={1}>
            {formatINR(item.price)}
          </Text>
          {item.sellerVerified && (
            <Ionicons name="shield-checkmark" size={14} color={OLX_COLORS.blue} />
          )}
        </View>

        <Text style={styles.title} numberOfLines={2}>
          {item.title}
        </Text>

        <View style={styles.metaRow}>
          <Text style={styles.location} numberOfLines={1}>
            {item.locality ? `${item.locality}, ` : ''}
            {item.city}
            {item.distanceKm !== null ? ` • ${item.distanceKm} km` : ''}
          </Text>
          <Text style={styles.date}>{timeAgo(item.createdAt)}</Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: OLX_COLORS.surface,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    overflow: 'hidden',
    margin: 5,
    minWidth: 0,
  },
  cardCompact: {
    width: 170,
    flex: undefined,
  },
  cardPressed: {
    opacity: 0.9,
  },
  imageWrapper: {
    width: '100%',
    aspectRatio: 1.32,
    backgroundColor: OLX_COLORS.borderLight,
    position: 'relative',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  placeholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featuredBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: OLX_COLORS.yellow,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 3,
  },
  featuredText: {
    fontSize: 9,
    fontWeight: '800',
    color: OLX_COLORS.teal,
    letterSpacing: 0.5,
  },
  soldOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0,47,52,0.58)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  soldText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 2,
  },
  heartBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    padding: 10,
    borderLeftWidth: 3,
    borderLeftColor: 'transparent',
  },
  featuredBorder: {
    borderLeftColor: OLX_COLORS.yellow,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  price: {
    fontSize: 16,
    fontWeight: '800',
    color: OLX_COLORS.teal,
    flex: 1,
  },
  title: {
    fontSize: 13,
    fontWeight: '500',
    color: OLX_COLORS.teal,
    marginTop: 3,
    minHeight: 34,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    gap: 6,
  },
  location: {
    fontSize: 10,
    color: OLX_COLORS.muted,
    flex: 1,
    textTransform: 'uppercase',
  },
  date: {
    fontSize: 10,
    color: OLX_COLORS.mutedLight,
  },
});
