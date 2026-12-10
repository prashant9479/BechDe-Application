import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { OLX_COLORS } from '@/lib/theme';

interface BrandMarkProps {
  size?: number;
  cutoutColor?: string;
}

/**
 * Pure geometric "b" price-tag monogram matching BechDe's vector brand identity.
 */
export function BrandMark({ size = 26, cutoutColor = OLX_COLORS.teal }: BrandMarkProps) {
  const stemW = Math.max(5, Math.round(size * 0.24));
  const stemGap = Math.max(2, Math.round(size * 0.08));
  const bowlSize = Math.round(size * 0.64);
  const holeSize = Math.max(6, Math.round(bowlSize * 0.36));

  return (
    <View style={[styles.wrap, { width: size, height: size }]}>
      {/* Upright "b" architectural stem (Mint tip + Crisp white column) */}
      <View style={[styles.stemCol, { width: stemW, height: size }]}>
        <View
          style={{
            width: stemW,
            height: Math.round(size * 0.28),
            backgroundColor: OLX_COLORS.cyan,
            borderTopLeftRadius: Math.round(stemW * 0.45),
            borderTopRightRadius: Math.round(stemW * 0.2),
            borderBottomRightRadius: Math.round(stemW * 0.15),
          }}
        />
        <View
          style={{
            width: stemW,
            flex: 1,
            marginTop: Math.max(1.5, Math.round(size * 0.05)),
            backgroundColor: '#FFFFFF',
            borderTopRightRadius: Math.round(stemW * 0.15),
            borderBottomLeftRadius: Math.round(stemW * 0.35),
            borderBottomRightRadius: Math.round(stemW * 0.35),
          }}
        />
      </View>

      {/* Chamfered Marigold Deal-Tag bowl */}
      <View
        style={{
          position: 'absolute',
          right: 0,
          bottom: 0,
          left: stemW + stemGap,
          height: bowlSize,
          backgroundColor: OLX_COLORS.yellow,
          borderTopLeftRadius: Math.max(2, Math.round(size * 0.08)),
          borderTopRightRadius: Math.round(bowlSize * 0.46),
          borderBottomLeftRadius: Math.round(bowlSize * 0.2),
          borderBottomRightRadius: Math.round(bowlSize * 0.38),
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View
          style={{
            width: holeSize,
            height: holeSize,
            borderRadius: holeSize / 2,
            backgroundColor: cutoutColor,
          }}
        />
      </View>
    </View>
  );
}

interface BrandWordmarkProps {
  fontSize?: number;
  showDot?: boolean;
}

export function BrandWordmark({ fontSize = 20, showDot = true }: BrandWordmarkProps) {
  const dotSize = Math.max(4, Math.round(fontSize * 0.22));
  return (
    <View style={styles.wordRow}>
      <Text style={[styles.wordText, { fontSize }]}>
        <Text style={styles.wordBech}>Bech</Text>
        <Text style={styles.wordDe}>De</Text>
      </Text>
      {showDot ? (
        <View
          style={{
            width: dotSize,
            height: dotSize,
            borderRadius: Math.max(1.5, Math.round(dotSize * 0.25)),
            backgroundColor: OLX_COLORS.cyan,
            marginLeft: 2,
            marginBottom: Math.round(fontSize * 0.16),
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'relative',
  },
  stemCol: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
  },
  wordRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
  wordText: {
    fontWeight: '900',
    letterSpacing: -0.6,
  },
  wordBech: {
    color: '#FFFFFF',
  },
  wordDe: {
    color: OLX_COLORS.yellow,
  },
});
