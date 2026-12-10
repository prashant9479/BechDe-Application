import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { OLX_COLORS } from '@/lib/theme';
import { useApp } from '@/context/AppContext';

interface AnimatedStarterScreenProps {
  onFinish: () => void;
}

export function AnimatedStarterScreen({ onFinish }: AnimatedStarterScreenProps) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const compact = width < 360 || height < 660;
  const markSize = Math.round(Math.min(Math.max(width * 0.46, 160), 216));
  const { t } = useApp();

  const [containerOpacity] = useState(() => new Animated.Value(1));
  const [containerLift] = useState(() => new Animated.Value(0));
  const [logoOpacity] = useState(() => new Animated.Value(0.92));
  const [logoY] = useState(() => new Animated.Value(10));
  const [ruleScale] = useState(() => new Animated.Value(0));
  const [taglineY] = useState(() => new Animated.Value(18));
  const [taglineOpacity] = useState(() => new Animated.Value(0));
  const [subY] = useState(() => new Animated.Value(14));
  const [subOpacity] = useState(() => new Animated.Value(0));
  const [progressScale] = useState(() => new Animated.Value(0.15));
  const finishedRef = useRef(false);

  useEffect(() => {
    let unmounted = false;
    const finishOnce = () => {
      if (unmounted || finishedRef.current) return;
      finishedRef.current = true;
      onFinish();
    };

    const failsafeTimer = setTimeout(finishOnce, 950);

    const choreography = Animated.sequence([
      // Snappy Beat 1: Emblem lift + accent rule + masked typography overlap (~440ms)
      Animated.parallel([
        Animated.timing(logoOpacity, {
          toValue: 1,
          duration: 200,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(logoY, {
          toValue: 0,
          duration: 280,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(ruleScale, {
          toValue: 1,
          duration: 280,
          delay: 50,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(taglineOpacity, {
          toValue: 1,
          duration: 200,
          delay: 90,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(taglineY, {
          toValue: 0,
          duration: 240,
          delay: 90,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(subOpacity, {
          toValue: 1,
          duration: 200,
          delay: 140,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(subY, {
          toValue: 0,
          duration: 220,
          delay: 140,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(progressScale, {
          toValue: 1,
          duration: 480,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),

      Animated.delay(80),

      // Beat 2: Fast silk exit straight into Home feed (~160ms)
      Animated.parallel([
        Animated.timing(containerOpacity, {
          toValue: 0,
          duration: 160,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(containerLift, {
          toValue: -8,
          duration: 160,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
    ]);

    choreography.start(() => {
      finishOnce();
    });

    return () => {
      unmounted = true;
      clearTimeout(failsafeTimer);
      choreography.stop();
    };
  }, [
    containerLift,
    containerOpacity,
    logoOpacity,
    logoY,
    onFinish,
    progressScale,
    ruleScale,
    subOpacity,
    subY,
    taglineOpacity,
    taglineY,
  ]);

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.overlay,
        {
          opacity: containerOpacity,
          transform: [{ translateY: containerLift }],
          paddingTop: Math.max(insets.top + 16, 32),
          paddingBottom: Math.max(insets.bottom + 24, 36),
        },
      ]}
    >
      {/* Subtle architectural diagonal surface plane (matches icon.png geometry cleanly) */}
      <View style={styles.diagonalFacet} />
      <View style={styles.diagonalHairline} />

      {/* Calm top negative space */}
      <View style={styles.topSpacer} />

      {/* Center Stage: Unboxed Designer Logo + Masked Typography */}
      <View style={styles.centerStage}>
        <Animated.View
          style={{
            width: markSize,
            height: markSize,
            opacity: logoOpacity,
            transform: [{ translateY: logoY }],
          }}
        >
          <Image
            source={require('../../assets/splash-icon.png')}
            style={styles.logoImage}
            contentFit="contain"
          />
        </Animated.View>

        {/* Duotone Architectural Hairline Accent */}
        <Animated.View
          style={[
            styles.accentRuleWrap,
            {
              transform: [{ scaleX: ruleScale }],
            },
          ]}
        >
          <View style={styles.accentRuleMint} />
          <View style={styles.accentRuleGold} />
        </Animated.View>

        {/* Masked Tagline Reveal */}
        <View style={styles.maskOverflow}>
          <Animated.Text
            style={[
              styles.tagline,
              compact && { fontSize: 17 },
              {
                opacity: taglineOpacity,
                transform: [{ translateY: taglineY }],
              },
            ]}
          >
            {t.tagline}
          </Animated.Text>
        </View>

        <View style={styles.maskOverflow}>
          <Animated.Text
            style={[
              styles.subDescriptor,
              {
                opacity: subOpacity,
                transform: [{ translateY: subY }],
              },
            ]}
          >
            BUY · SELL · NEARBY
          </Animated.Text>
        </View>
      </View>

      {/* Precision Minimal Bottom Loader */}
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
        <Text style={styles.footerLabel}>BECHDE INDIA</Text>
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
    backgroundColor: OLX_COLORS.teal,
    zIndex: 999,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
    overflow: 'hidden',
  },
  diagonalFacet: {
    position: 'absolute',
    right: '-30%',
    bottom: '-18%',
    width: '120%',
    height: '58%',
    backgroundColor: '#003A40',
    opacity: 0.7,
    transform: [{ rotate: '-32deg' }],
  },
  diagonalHairline: {
    position: 'absolute',
    right: '-30%',
    bottom: '39.8%',
    width: '140%',
    height: 1,
    backgroundColor: 'rgba(35, 229, 219, 0.12)',
    transform: [{ rotate: '-32deg' }],
  },
  topSpacer: {
    height: 12,
  },
  centerStage: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  logoImage: {
    width: '100%',
    height: '100%',
  },
  accentRuleWrap: {
    flexDirection: 'row',
    width: 64,
    height: 3,
    borderRadius: 2,
    overflow: 'hidden',
    marginTop: 6,
    marginBottom: 20,
  },
  accentRuleMint: {
    flex: 1,
    backgroundColor: OLX_COLORS.cyan,
  },
  accentRuleGold: {
    flex: 1,
    backgroundColor: OLX_COLORS.yellow,
  },
  maskOverflow: {
    overflow: 'hidden',
    paddingVertical: 2,
  },
  tagline: {
    fontSize: 19,
    fontWeight: '800',
    color: '#FFFFFF',
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  subDescriptor: {
    marginTop: 6,
    fontSize: 11,
    fontWeight: '700',
    color: '#8CB8BD',
    letterSpacing: 3.4,
    textAlign: 'center',
  },
  footer: {
    width: 128,
    alignItems: 'center',
    gap: 10,
  },
  progressTrack: {
    width: '100%',
    height: 2.5,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    overflow: 'hidden',
  },
  progressBar: {
    width: '100%',
    height: '100%',
    borderRadius: 2,
    backgroundColor: OLX_COLORS.cyan,
  },
  footerLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: 'rgba(255, 255, 255, 0.42)',
    letterSpacing: 2.2,
  },
});
