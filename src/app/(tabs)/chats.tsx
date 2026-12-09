import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { OLX_COLORS, RADIUS } from '@/lib/theme';
import { useResponsiveLayout } from '@/lib/layout';
import { formatINR, timeAgo } from '@/lib/format';
import { useApp } from '@/context/AppContext';
import { supabase } from '@/lib/supabase';
import { fetchConversations } from '@/lib/api';
import type { ConversationSummary } from '@/types/models';

export default function ChatsInboxScreen() {
  const { userId, isDemoMode } = useApp();
  const { maxContentWidth, bottomInset, isTablet } = useResponsiveLayout();
  const [filter, setFilter] = useState<'all' | 'buying' | 'selling' | 'unread'>('all');
  const [items, setItems] = useState<ConversationSummary[]>([]);
  const [loading, setLoading] = useState(false);

  const loadChats = useCallback(async () => {
    if (!userId && !isDemoMode) return;
    setLoading(true);
    try {
      const data = await fetchConversations(userId ?? 'demo-user-indore-1');
      setItems(data);
    } finally {
      setLoading(false);
    }
  }, [userId, isDemoMode]);

  useFocusEffect(
    useCallback(() => {
      if (!userId && !isDemoMode) return;
      let active = true;
      fetchConversations(userId ?? 'demo-user-indore-1')
        .then((data) => {
          if (active) setItems(data);
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLoading(false);
        });
      return () => {
        active = false;
      };
    }, [userId, isDemoMode])
  );

  useEffect(() => {
    if (!userId || !supabase) return;
    const channel = supabase
      .channel(`inbox-${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'conversations' },
        () => {
          fetchConversations(userId).then(setItems).catch(() => {});
        }
      )
      .subscribe();

    return () => {
      supabase?.removeChannel(channel);
    };
  }, [userId]);

  if (!userId && !isDemoMode) {
    return (
      <SafeAreaView style={styles.authGate}>
        <Ionicons name="chatbubbles-outline" size={50} color={OLX_COLORS.teal} />
        <Text style={styles.authTitle}>Your Buyer & Seller Chats</Text>
        <Text style={styles.authSub}>Sign in to negotiate offers and chat securely in real time.</Text>
        <Pressable onPress={() => router.push('/auth/login')} style={styles.loginBtn}>
          <Text style={styles.loginBtnText}>Login to View Chats</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const filtered = items.filter((c) => {
    if (filter === 'buying') return c.isBuyer;
    if (filter === 'selling') return !c.isBuyer;
    if (filter === 'unread') return c.unreadCount > 0;
    return true;
  });

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Inbox</Text>
      </View>

      <View style={styles.filterRow}>
        {(
          [
            { id: 'all', label: 'All' },
            { id: 'buying', label: 'Buying' },
            { id: 'selling', label: 'Selling' },
            { id: 'unread', label: 'Unread' },
          ] as const
        ).map((tab) => (
          <Pressable
            key={tab.id}
            onPress={() => setFilter(tab.id)}
            style={[styles.pill, filter === tab.id && styles.pillActive]}
          >
            <Text style={[styles.pillText, filter === tab.id && styles.pillTextActive]}>
              {tab.label}
            </Text>
          </Pressable>
        ))}
      </View>

      {loading && items.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={OLX_COLORS.teal} />
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(c) => c.id}
          refreshControl={
            <RefreshControl refreshing={loading} onRefresh={loadChats} colors={[OLX_COLORS.teal]} />
          }
          contentContainerStyle={{
            flexGrow: 1,
            backgroundColor: OLX_COLORS.canvas,
            paddingBottom: Math.max(bottomInset, 20),
          }}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => router.push(`/chat/${item.id}`)}
              style={[
                styles.chatRow,
                isTablet ? { width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' } : null,
              ]}
            >
              {item.listingThumbnail ? (
                <Image
                  source={{ uri: item.listingThumbnail }}
                  style={styles.thumb}
                  contentFit="cover"
                />
              ) : (
                <View style={[styles.thumb, styles.thumbPlaceholder]}>
                  <Ionicons name="pricetag-outline" size={20} color={OLX_COLORS.mutedLight} />
                </View>
              )}

              <View style={{ flex: 1 }}>
                <View style={styles.topLine}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1 }}>
                    <Text style={styles.userName} numberOfLines={1}>
                      {item.otherUserName}
                    </Text>
                    {item.otherUserVerified && (
                      <Ionicons name="shield-checkmark" size={14} color={OLX_COLORS.blue} />
                    )}
                  </View>
                  <Text style={styles.time}>{timeAgo(item.lastMessageAt)}</Text>
                </View>

                <Text style={styles.listingTitle} numberOfLines={1}>
                  {item.listingTitle} • {formatINR(item.listingPrice)}
                </Text>

                <View style={styles.bottomLine}>
                  <Text style={styles.preview} numberOfLines={1}>
                    {item.lastMessageText}
                  </Text>
                  {item.unreadCount > 0 && (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>{item.unreadCount}</Text>
                    </View>
                  )}
                </View>
              </View>
            </Pressable>
          )}
          ListEmptyComponent={
            <View style={styles.center}>
              <Ionicons name="chatbubble-outline" size={44} color={OLX_COLORS.mutedLight} />
              <Text style={styles.emptyTitle}>No conversations yet</Text>
              <Text style={styles.emptySub}>Tap Chat on any listing to start negotiating.</Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: OLX_COLORS.teal },
  header: { backgroundColor: OLX_COLORS.teal, paddingHorizontal: 16, paddingVertical: 14 },
  headerTitle: { color: '#FFFFFF', fontSize: 19, fontWeight: '900' },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: OLX_COLORS.borderLight,
  },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    backgroundColor: OLX_COLORS.canvas,
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
  },
  pillActive: { backgroundColor: OLX_COLORS.teal, borderColor: OLX_COLORS.teal },
  pillText: { fontSize: 12, fontWeight: '700', color: OLX_COLORS.teal },
  pillTextActive: { color: '#FFFFFF' },
  chatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    padding: 14,
    borderBottomWidth: 1,
    borderBottomColor: OLX_COLORS.borderLight,
  },
  thumb: { width: 54, height: 54, borderRadius: RADIUS.sm },
  thumbPlaceholder: {
    backgroundColor: OLX_COLORS.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  userName: { fontSize: 15, fontWeight: '800', color: OLX_COLORS.teal },
  time: { fontSize: 11, color: OLX_COLORS.mutedLight },
  listingTitle: { fontSize: 12, fontWeight: '600', color: OLX_COLORS.muted, marginTop: 2 },
  bottomLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  preview: { fontSize: 13, color: OLX_COLORS.teal, flex: 1 },
  badge: {
    backgroundColor: OLX_COLORS.danger,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    marginLeft: 8,
  },
  badgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: OLX_COLORS.teal, marginTop: 12 },
  emptySub: { fontSize: 13, color: OLX_COLORS.muted, marginTop: 4, textAlign: 'center' },
  authGate: {
    flex: 1,
    backgroundColor: OLX_COLORS.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
  },
  authTitle: { fontSize: 20, fontWeight: '900', color: OLX_COLORS.teal, marginTop: 14 },
  authSub: { fontSize: 13, color: OLX_COLORS.muted, textAlign: 'center', marginTop: 8 },
  loginBtn: {
    marginTop: 20,
    backgroundColor: OLX_COLORS.teal,
    paddingHorizontal: 22,
    paddingVertical: 13,
    borderRadius: RADIUS.sm,
  },
  loginBtnText: { color: '#FFFFFF', fontWeight: '800' },
});
