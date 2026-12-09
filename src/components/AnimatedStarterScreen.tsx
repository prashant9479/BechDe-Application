import React, { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { OLX_COLORS, RADIUS } from '@/lib/theme';
import { useApp } from '@/context/AppContext';

interface AnimatedStarterScreenProps {
  onFinish: () => void;
}

export function AnimatedStarterScreen({ onFinish }: AnimatedStarterScreenProps) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const compact = width < 360 || height < 660;
  const emblemSize = Math.round(Math.min(Math.max(width * 0.4, 132), 168));
  const innerRingSize = Math.round(emblemSize * 1.46);
  const outerRingSize = Math.round(emblemSize * 1.92);
  const { t } = useApp();

  const [containerOpacity] = useState(() => new Animated.Value(1));
  const [containerScale] = useState(() => new Animated.Value(1));
  const [auraPulse] = useState(() => new Animated.Value(0.85));
  const [outerRingScale] = useState(() => new Animated.Value(0.65));
  const [outerRingOpacity] = useState(() => new Animated.Value(0));
  const [innerRingScale] = useState(() => new Animated.Value(0.55));
  const [innerRingOpacity] = useState(() => new Animated.Value(0));
  const [orbitFloat] = useState(() => new Animated.Value(0));
  const [logoScale] = useState(() => new Animated.Value(0.55));
  const [logoOpacity] = useState(() => new Animated.Value(0));
  const [shimmerX] = useState(() => new Animated.Value(-emblemSize * 1.4));
  const [taglineY] = useState(() => new Animated.Value(22));
  const [taglineOpacity] = useState(() => new Animated.Value(0));
  const [chipsY] = useState(() => new Animated.Value(18));
  const [chipsOpacity] = useState(() => new Animated.Value(0));
  const [progressScale] = useState(() => new Animated.Value(0.05));

  useEffect(() => {
    const ambientPulse = Animated.loop(
      Animated.sequence([
        Animated.timing(auraPulse, {
          toValue: 1.08,
          duration: 900,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(auraPulse, {
          toValue: 0.9,
          duration: 900,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    ambientPulse.start();

    const sequence = Animated.sequence([
      // Phase 1: Hero emblem pop + rings bloom + progress sweep starts
      Animated.parallel([
        Animated.timing(logoOpacity, {
          toValue: 1,
          duration: 360,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.spring(logoScale, {
          toValue: 1,
          friction: 5,
          tension: 82,
          useNativeDriver: true,
        }),
        Animated.timing(innerRingOpacity, {
          toValue: 0.8,
          duration: 420,
          useNativeDriver: true,
        }),
        Animated.spring(innerRingScale, {
          toValue: 1,
          friction: 6,
          tension: 50,
          useNativeDriver: true,
        }),
        Animated.timing(outerRingOpacity, {
          toValue: 0.45,
          duration: 500,
          useNativeDriver: true,
        }),
        Animated.spring(outerRingScale, {
          toValue: 1,
          friction: 7,
          tension: 42,
          useNativeDriver: true,
        }),
        Animated.timing(orbitFloat, {
          toValue: 1,
          duration: 540,
          easing: Easing.out(Easing.back(1.3)),
          useNativeDriver: true,
        }),
        Animated.timing(progressScale, {
          toValue: 1,
          duration: 1380,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),

      // Phase 2: Diagonal gloss sheen across logo + Tagline + Value chips rise in
      Animated.parallel([
        Animated.timing(shimmerX, {
          toValue: emblemSize * 1.4,
          duration: 520,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(taglineOpacity, {
          toValue: 1,
          duration: 320,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(taglineY, {
          toValue: 0,
          duration: 340,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(chipsOpacity, {
          toValue: 1,
          duration: 360,
          delay: 90,
          useNativeDriver: true,
        }),
        Animated.timing(chipsY, {
          toValue: 0,
          duration: 360,
          delay: 90,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),

      Animated.delay(460),

      // Phase 3: Smooth kinetic scale-fade exit
      Animated.parallel([
        Animated.timing(containerOpacity, {
          toValue: 0,
          duration: 340,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(containerScale, {
          toValue: 1.07,
          duration: 340,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
    ]);

    sequence.start(({ finished }) => {
      ambientPulse.stop();
      if (finished) onFinish();
    });

    return () => {
      ambientPulse.stop();
      sequence.stop();
    };
  }, [
    auraPulse,
    chipsOpacity,
    chipsY,
    containerOpacity,
    containerScale,
    emblemSize,
    innerRingOpacity,
    innerRingScale,
    logoOpacity,
    logoScale,
    onFinish,
    orbitFloat,
    outerRingOpacity,
    outerRingScale,
    progressScale,
    shimmerX,
    taglineOpacity,
    taglineY,
  ]);

  const orbitOffset = Math.round(emblemSize * 0.68);
  const badgeTopLeftTransform = [
    { scale: orbitFloat },
    {
      translateX: orbitFloat.interpolate({ inputRange: [0, 1], outputRange: [0, -orbitOffset] }),
    },
    {
      translateY: orbitFloat.interpolate({ inputRange: [0, 1], outputRange: [0, -orbitOffset * 0.72] }),
    },
  ];
  const badgeTopRightTransform = [
    { scale: orbitFloat },
    {
      translateX: orbitFloat.interpolate({ inputRange: [0, 1], outputRange: [0, orbitOffset] }),
    },
    {
      translateY: orbitFloat.interpolate({ inputRange: [0, 1], outputRange: [0, -orbitOffset * 0.65] }),
    },
  ];
  const badgeBottomLeftTransform = [
    { scale: orbitFloat },
    {
      translateX: orbitFloat.interpolate({ inputRange: [0, 1], outputRange: [0, -orbitOffset * 0.94] }),
    },
    {
      translateY: orbitFloat.interpolate({ inputRange: [0, 1], outputRange: [0, orbitOffset * 0.68] }),
    },
  ];
  const badgeBottomRightTransform = [
    { scale: orbitFloat },
    {
      translateX: orbitFloat.interpolate({ inputRange: [0, 1], outputRange: [0, orbitOffset * 0.96] }),
    },
    {
      translateY: orbitFloat.interpolate({ inputRange: [0, 1], outputRange: [0, orbitOffset * 0.68] }),
    },
  ];

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.overlay,
        {
          opacity: containerOpacity,
          transform: [{ scale: containerScale }],
          paddingTop: Math.max(insets.top + 20, 40),
          paddingBottom: Math.max(insets.bottom + 24, 38),
        },
      ]}
    >
      {/* Psychological Atmospheric Glow Orbs */}
      <Animated.View
        style={[
          styles.cyanOrb,
          {
            width: Math.round(width * 0.95),
            height: Math.round(width * 0.95),
            borderRadius: Math.round(width * 0.475),
            transform: [{ scale: auraPulse }],
          },
        ]}
      />
      <Animated.View
        style={[
          styles.saffronOrb,
          {
            width: Math.round(width * 0.85),
            height: Math.round(width * 0.85),
            borderRadius: Math.round(width * 0.425),
            transform: [{ scale: auraPulse }],
          },
        ]}
      />

      {/* Top Brand Micro Header */}
      <View style={styles.topPill}>
        <Ionicons name="sparkles" size={13} color={OLX_COLORS.yellow} />
        <Text style={styles.topPillText}>INDIA LOCAL MARKETPLACE</Text>
      </View>

      {/* Center Stage */}
      <View style={styles.centerStage}>
        <View style={styles.emblemStage}>
          <Animated.View
            style={[
              styles.outerRing,
              {
                width: outerRingSize,
                height: outerRingSize,
                borderRadius: outerRingSize / 2,
                opacity: outerRingOpacity,
                transform: [{ scale: outerRingScale }],
              },
            ]}
          />
          <Animated.View
            style={[
              styles.innerRing,
              {
                width: innerRingSize,
                height: innerRingSize,
                borderRadius: innerRingSize / 2,
                opacity: innerRingOpacity,
                transform: [{ scale: innerRingScale }],
              },
            ]}
          />

          {/* Orbiting Marketplace Category Badges */}
          <Animated.View style={[styles.orbitBadge, { transform: badgeTopLeftTransform }]}>
            <Ionicons name="car-sport" size={16} color={OLX_COLORS.cyan} />
          </Animated.View>
          <Animated.View style={[styles.orbitBadge, { transform: badgeTopRightTransform }]}>
            <Ionicons name="phone-portrait" size={16} color={OLX_COLORS.yellow} />
          </Animated.View>
          <Animated.View style={[styles.orbitBadge, { transform: badgeBottomLeftTransform }]}>
            <Ionicons name="home" size={16} color={OLX_COLORS.yellow} />
          </Animated.View>
          <Animated.View style={[styles.orbitBadge, { transform: badgeBottomRightTransform }]}>
            <Ionicons name="bicycle" size={16} color={OLX_COLORS.cyan} />
          </Animated.View>

          {/* Big Hero BechDe Emblem + Kinetic Shimmer */}
          <Animated.View
            style={[
              styles.emblemWrap,
              {
                width: emblemSize,
                height: emblemSize,
                borderRadius: Math.round(emblemSize * 0.25),
                opacity: logoOpacity,
                transform: [{ scale: logoScale }],
              },
            ]}
          >
            <Image
              source={require('../../assets/icon.png')}
              style={styles.emblemImage}
              contentFit="cover"
            />
            <Animated.View
              style={[
                styles.shimmerStrip,
                {
                  height: emblemSize * 1.7,
                  transform: [{ translateX: shimmerX }, { rotate: '24deg' }],
                },
              ]}
            />
          </Animated.View>
        </View>

        {/* Bold Tagline & Trust Pills */}
        <Animated.View
          style={[
            styles.taglineBlock,
            {
              opacity: taglineOpacity,
              transform: [{ translateY: taglineY }],
            },
          ]}
        >
          <Text style={[styles.tagline, compact && { fontSize: 18 }]}>
            {t.tagline}
          </Text>
          <Text style={styles.subTagline}>
            Snap. Verify with AI. Sell Near You.
          </Text>
        </Animated.View>

        <Animated.View
          style={[
            styles.perksRow,
            {
              opacity: chipsOpacity,
              transform: [{ translateY: chipsY }],
            },
          ]}
        >
          <View style={styles.perkChip}>
            <Ionicons name="shield-checkmark" size={12} color={OLX_COLORS.cyan} />
            <Text style={styles.perkText}>AI Verified</Text>
          </View>
          <View style={styles.perkChip}>
            <Ionicons name="chatbubble-ellipses" size={12} color={OLX_COLORS.yellow} />
            <Text style={styles.perkText}>Live Offers</Text>
          </View>
          <View style={styles.perkChip}>
            <Ionicons name="flash" size={12} color={OLX_COLORS.cyan} />
            <Text style={styles.perkText}>0% Commission</Text>
          </View>
        </Animated.View>
      </View>

      {/* Luminous Bottom Loader Bar */}
      <View style={styles.footer}>
        <View style={styles.progressTrack}>
          <Animated.View
            style={[
              styles.progressBar,
              {
                transform: [{ scaleX: progressScale }],
              },
            ]}
          />
        </View>
        <Text style={styles.footerLabel}>Opening Nearby Deals...</Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#001A1E',
    zIndex: 999,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    overflow: 'hidden',
  },
  cyanOrb: {
    position: 'absolute',
    top: '-18%',
    left: '-22%',
    backgroundColor: 'rgba(35, 229, 219, 0.14)',
  },
  saffronOrb: {
    position: 'absolute',
    bottom: '-16%',
    right: '-24%',
    backgroundColor: 'rgba(255, 162, 0, 0.14)',
  },
  topPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(35, 229, 219, 0.28)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
  },
  topPillText: {
    fontSize: 10,
    fontWeight: '900',
    color: '#E2E8F0',
    letterSpacing: 1.2,
  },
  centerStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  emblemStage: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  outerRing: {
    position: 'absolute',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(35, 229, 219, 0.32)',
    backgroundColor: 'rgba(0, 72, 80, 0.16)',
  },
  innerRing: {
    position: 'absolute',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 206, 50, 0.35)',
    backgroundColor: 'rgba(35, 229, 219, 0.08)',
  },
  orbitBadge: {
    position: 'absolute',
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#012E34',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 5,
  },
  emblemWrap: {
    overflow: 'hidden',
    borderWidth: 2.5,
    borderColor: OLX_COLORS.yellow,
    elevation: 16,
    backgroundColor: '#00282E',
  },
  emblemImage: {
    width: '100%',
    height: '100%',
  },
  shimmerStrip: {
    position: 'absolute',
    top: -30,
    width: 44,
    backgroundColor: 'rgba(255, 255, 255, 0.26)',
  },
  taglineBlock: {
    alignItems: 'center',
    marginTop: 52,
    paddingHorizontal: 12,
  },
  tagline: {
    fontSize: 21,
    fontWeight: '900',
    color: '#FFFFFF',
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  subTagline: {
    marginTop: 6,
    fontSize: 13,
    fontWeight: '700',
    color: OLX_COLORS.yellow,
    textAlign: 'center',
  },
  perksRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 18,
  },
  perkChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
  },
  perkText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#F8FAFC',
  },
  footer: {
    width: '68%',
    maxWidth: 260,
    alignItems: 'center',
    gap: 8,
  },
  progressTrack: {
    width: '100%',
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    overflow: 'hidden',
  },
  progressBar: {
    width: '100%',
    height: '100%',
    borderRadius: 2,
    backgroundColor: OLX_COLORS.cyan,
  },
  footerLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#94A3B8',
    letterSpacing: 0.5,
  },
});
