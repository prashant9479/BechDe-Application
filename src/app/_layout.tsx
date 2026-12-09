import React, { useEffect, useState } from 'react';
import { Pressable } from 'react-native';
import { Stack, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AppProvider } from '@/context/AppContext';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { AnimatedStarterScreen } from '@/components/AnimatedStarterScreen';
import { OLX_COLORS } from '@/lib/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [showStarter, setShowStarter] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => {
      SplashScreen.hideAsync().catch(() => {});
    }, 80);
    return () => clearTimeout(timer);
  }, []);

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <AppProvider>
          <StatusBar style="light" />
          <Stack
            screenOptions={({ navigation }) => ({
              headerStyle: { backgroundColor: OLX_COLORS.teal },
              headerTintColor: '#FFFFFF',
              headerTitleStyle: { fontWeight: '800' },
              contentStyle: { backgroundColor: OLX_COLORS.canvas },
              headerLeft: ({ tintColor }) => (
                <Pressable
                  onPress={() => {
                    if (navigation.canGoBack()) {
                      navigation.goBack();
                    } else {
                      router.replace('/(tabs)');
                    }
                  }}
                  hitSlop={10}
                  style={{ paddingRight: 12, paddingVertical: 4 }}
                  accessibilityRole="button"
                  accessibilityLabel="Go back"
                >
                  <Ionicons
                    name="arrow-back"
                    size={24}
                    color={typeof tintColor === 'string' ? tintColor : '#FFFFFF'}
                  />
                </Pressable>
              ),
            })}
          >
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="search" options={{ headerShown: false }} />
            <Stack.Screen name="item/[id]" options={{ title: 'Ad Details' }} />
            <Stack.Screen name="chat/[id]" options={{ title: 'Chat' }} />
            <Stack.Screen name="seller/[id]" options={{ title: 'Seller Profile' }} />
            <Stack.Screen name="auth/login" options={{ title: 'Sign In to BechDe' }} />
            <Stack.Screen name="auth/callback" options={{ headerShown: false }} />
            <Stack.Screen name="admin" options={{ title: 'Admin Control' }} />
            <Stack.Screen name="legal/[doc]" options={{ title: 'Information' }} />
          </Stack>
          {showStarter && (
            <AnimatedStarterScreen onFinish={() => setShowStarter(false)} />
          )}
        </AppProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
