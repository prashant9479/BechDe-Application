import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Tabs, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { OLX_COLORS } from '@/lib/theme';
import { useResponsiveLayout } from '@/lib/layout';
import { useApp } from '@/context/AppContext';

export default function TabsLayout() {
  const { t, unreadChatsCount } = useApp();
  const insets = useSafeAreaInsets();
  const { isCompact } = useResponsiveLayout();
  const bottomInset = Math.max(insets.bottom, 10);

  return (
    <Tabs
      safeAreaInsets={{ bottom: 0 }}
      screenOptions={{
        headerShown: false,
        tabBarHideOnKeyboard: true,
        tabBarActiveTintColor: OLX_COLORS.teal,
        tabBarInactiveTintColor: OLX_COLORS.mutedLight,
        tabBarStyle: {
          backgroundColor: OLX_COLORS.surface,
          borderTopColor: OLX_COLORS.border,
          minHeight: 62 + bottomInset,
          height: undefined,
          paddingBottom: bottomInset,
          paddingTop: 8,
          overflow: 'visible',
        },
        tabBarItemStyle: {
          paddingVertical: 2,
        },
        tabBarLabelStyle: {
          fontSize: isCompact ? 10 : 11,
          fontWeight: '700',
          marginBottom: 2,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t.home,
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'home' : 'home-outline'}
              size={22}
              color={typeof color === 'string' ? color : OLX_COLORS.teal}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="chats"
        options={{
          title: t.chats,
          tabBarBadge: unreadChatsCount > 0 ? unreadChatsCount : undefined,
          tabBarBadgeStyle: { backgroundColor: OLX_COLORS.danger, fontSize: 10 },
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'chatbubbles' : 'chatbubbles-outline'}
              size={22}
              color={typeof color === 'string' ? color : OLX_COLORS.teal}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="sell"
        options={{
          title: t.sell,
          tabBarIcon: () => (
            <View style={styles.sellRing}>
              <View style={styles.sellInner}>
                <Ionicons name="add" size={24} color={OLX_COLORS.teal} />
              </View>
            </View>
          ),
          tabBarLabel: ({ focused }) => (
            <Text style={[styles.sellLabel, focused && { color: OLX_COLORS.teal }]}>
              {t.sell}
            </Text>
          ),
        }}
        listeners={{
          tabPress: (e) => {
            e.preventDefault();
            router.push('/(tabs)/sell');
          },
        }}
      />
      <Tabs.Screen
        name="my-ads"
        options={{
          title: t.myAds,
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'albums' : 'albums-outline'}
              size={22}
              color={typeof color === 'string' ? color : OLX_COLORS.teal}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="account"
        options={{
          title: t.account,
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'person' : 'person-outline'}
              size={22}
              color={typeof color === 'string' ? color : OLX_COLORS.teal}
            />
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  sellRing: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: OLX_COLORS.cyan,
    borderWidth: 3,
    borderTopColor: OLX_COLORS.yellow,
    borderRightColor: OLX_COLORS.blue,
    borderBottomColor: OLX_COLORS.cyan,
    borderLeftColor: OLX_COLORS.yellow,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -14,
    elevation: 4,
  },
  sellInner: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sellLabel: {
    fontSize: 11,
    fontWeight: '900',
    color: OLX_COLORS.teal,
  },
});
