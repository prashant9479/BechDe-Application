import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as Linking from 'expo-linking';
import { supabase } from '@/lib/supabase';
import { parseOAuthCallbackUrl } from '@/lib/authHelpers';
import { OLX_COLORS } from '@/lib/theme';

export default function AuthCallbackScreen() {
  const incomingUrl = Linking.useURL();

  useEffect(() => {
    let active = true;

    async function completeAuth() {
      if (!supabase || !incomingUrl) {
        if (active) router.replace('/(tabs)');
        return;
      }

      const { code, accessToken, refreshToken, errorDescription } = parseOAuthCallbackUrl(incomingUrl);
      if (errorDescription) {
        if (active) router.replace('/auth/login');
        return;
      }

      const fallbackTimer = setTimeout(() => {
        if (active) router.replace('/(tabs)');
      }, 5000);

      try {
        if (code) {
          await supabase.auth.exchangeCodeForSession(code);
        } else if (accessToken && refreshToken) {
          await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
        }
      } catch {
        // Fallback cleanly if WebBrowser.openAuthSessionAsync already consumed the code
      } finally {
        clearTimeout(fallbackTimer);
        if (active) router.replace('/(tabs)');
      }
    }

    completeAuth();
    return () => {
      active = false;
    };
  }, [incomingUrl]);

  return (
    <View style={styles.center}>
      <ActivityIndicator size="large" color={OLX_COLORS.teal} />
      <Text style={styles.text}>Signing you in to BechDe...</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: OLX_COLORS.surface,
    gap: 12,
  },
  text: {
    fontSize: 14,
    fontWeight: '700',
    color: OLX_COLORS.teal,
  },
});
