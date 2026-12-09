import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { OLX_COLORS, RADIUS } from '@/lib/theme';
import { useResponsiveLayout } from '@/lib/layout';
import { formatINR, timeAgo } from '@/lib/format';
import { useApp } from '@/context/AppContext';
import { supabase } from '@/lib/supabase';
import {
  blockUser,
  compressAndUploadImage,
  fetchConversations,
  fetchMessages,
  markConversationRead,
  respondToOffer,
  sendMessage,
} from '@/lib/api';
import { ReportModal } from '@/components/ReportModal';
import type { ChatMessage, ConversationSummary } from '@/types/models';

export default function ChatRoomScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { width, maxContentWidth, isTablet } = useResponsiveLayout();
  const { userId, t, refreshUnreadCount } = useApp();
  const offerCardWidth = Math.min(Math.round(width * 0.72), 260);
  const msgImageWidth = Math.min(Math.round(width * 0.56), 220);
  const msgImageHeight = Math.round(msgImageWidth * 0.78);
  const listRef = useRef<FlatList<ChatMessage>>(null);

  const [conv, setConv] = useState<ConversationSummary | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [offerMode, setOfferMode] = useState(false);
  const [offerAmt, setOfferAmt] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  const loadInitial = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const [msgs, convs] = await Promise.all([
        fetchMessages(String(id)),
        fetchConversations(userId ?? 'demo-user-indore-1'),
      ]);
      setMessages(msgs);
      const found = convs.find((c) => c.id === String(id)) ?? null;
      setConv(found);
      if (found) setOfferAmt(String(Math.round(found.listingPrice * 0.9)));
      await markConversationRead(String(id));
      refreshUnreadCount();
    } finally {
      setLoading(false);
    }
  }, [id, userId, refreshUnreadCount]);

  useEffect(() => {
    if (!id) return;
    let active = true;
    Promise.all([
      fetchMessages(String(id)),
      fetchConversations(userId ?? 'demo-user-indore-1'),
    ])
      .then(async ([msgs, convs]) => {
        if (!active) return;
        setMessages(msgs);
        const found = convs.find((c) => c.id === String(id)) ?? null;
        setConv(found);
        if (found) setOfferAmt(String(Math.round(found.listingPrice * 0.9)));
        await markConversationRead(String(id));
        refreshUnreadCount();
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, userId, refreshUnreadCount]);

  useEffect(() => {
    if (!supabase || !id) return;
    const channel = supabase
      .channel(`chat-room-${id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'messages', filter: `conversation_id=eq.${id}` },
        () => {
          fetchMessages(String(id)).then(setMessages).catch(() => {});
          markConversationRead(String(id)).then(() => refreshUnreadCount()).catch(() => {});
        }
      )
      .subscribe();

    return () => {
      supabase?.removeChannel(channel);
    };
  }, [id, refreshUnreadCount]);

  const handleSendText = async () => {
    const clean = text.trim();
    if (!clean || !id) return;
    setSending(true);
    try {
      const msg = await sendMessage({ conversationId: String(id), type: 'TEXT', content: clean });
      setMessages((prev) => [...prev, msg]);
      setText('');
    } catch (e) {
      Alert.alert('Message Failed', e instanceof Error ? e.message : 'Unable to send message.');
    } finally {
      setSending(false);
    }
  };

  const handleSendOffer = async () => {
    const amt = Math.round(Number(offerAmt));
    if (!Number.isFinite(amt) || amt <= 0 || !id) {
      Alert.alert('Invalid Offer', 'Enter a valid amount in ₹.');
      return;
    }
    setSending(true);
    try {
      const msg = await sendMessage({
        conversationId: String(id),
        type: 'OFFER',
        content: `Offer of ${formatINR(amt)}`,
        offerAmount: amt,
      });
      setMessages((prev) => [...prev, msg]);
      setOfferMode(false);
    } catch (e) {
      Alert.alert('Offer Failed', e instanceof Error ? e.message : 'Unable to send offer.');
    } finally {
      setSending(false);
    }
  };

  const handlePickPhoto = async () => {
    if (!userId || !id) return;
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
    });
    if (res.canceled || !res.assets[0]) return;
    setSending(true);
    try {
      const url = await compressAndUploadImage(res.assets[0].uri, userId, 'listing-images');
      const msg = await sendMessage({
        conversationId: String(id),
        type: 'IMAGE',
        content: '',
        imageUrl: url,
      });
      setMessages((prev) => [...prev, msg]);
    } catch (e) {
      Alert.alert('Photo Failed', e instanceof Error ? e.message : 'Could not send photo.');
    } finally {
      setSending(false);
    }
  };

  const handleBlock = () => {
    if (!userId || !conv) return;
    Alert.alert('Block User', `Block ${conv.otherUserName} from messaging you?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Block',
        style: 'destructive',
        onPress: async () => {
          await blockUser(userId, conv.otherUserId);
          router.back();
        },
      },
    ]);
  };

  const currentUid = userId ?? 'demo-user-indore-1';

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 88 : 64}
    >
      {/* Ad Summary Header + Safety Actions */}
      {conv && (
        <View style={styles.adBar}>
          <Pressable
            onPress={() => router.push(`/item/${conv.listingId}`)}
            style={styles.adBarLeft}
          >
            {conv.listingThumbnail ? (
              <Image source={{ uri: conv.listingThumbnail }} style={styles.adThumb} contentFit="cover" />
            ) : null}
            <View style={{ flex: 1 }}>
              <Text style={styles.adTitle} numberOfLines={1}>
                {conv.listingTitle}
              </Text>
              <Text style={styles.adPrice}>{formatINR(conv.listingPrice)}</Text>
            </View>
          </Pressable>
          <View style={styles.adBarActions}>
            <Pressable onPress={() => setReportOpen(true)} hitSlop={8}>
              <Ionicons name="flag-outline" size={18} color={OLX_COLORS.danger} />
            </Pressable>
            <Pressable onPress={handleBlock} hitSlop={8}>
              <Ionicons name="ban-outline" size={18} color={OLX_COLORS.muted} />
            </Pressable>
          </View>
        </View>
      )}

      {/* Safety Banner */}
      <View style={styles.safetyStrip}>
        <Ionicons name="shield-checkmark-outline" size={14} color={OLX_COLORS.warning} />
        <Text style={styles.safetyText}>{t.safetyBanner}</Text>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={OLX_COLORS.teal} />
        </View>
      ) : (
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={[
            styles.msgList,
            isTablet ? { width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' } : null,
          ]}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
          renderItem={({ item }) => {
            const mine = item.senderId === currentUid;
            if (item.type === 'SYSTEM') {
              return (
                <View style={styles.systemBubble}>
                  <Text style={styles.systemText}>{item.content}</Text>
                </View>
              );
            }
            if (item.type === 'OFFER') {
              return (
                <View
                  style={[
                    styles.offerCard,
                    { width: offerCardWidth },
                    mine ? styles.mineAlign : styles.otherAlign,
                  ]}
                >
                  <Text style={styles.offerLabel}>{mine ? 'YOUR OFFER' : 'BUYER OFFER'}</Text>
                  <Text style={styles.offerValue}>{formatINR(item.offerAmount ?? 0)}</Text>
                  <Text style={styles.offerStatus}>Status: {item.offerStatus || 'PENDING'}</Text>
                  {!mine && item.offerStatus === 'PENDING' && (
                    <View style={styles.offerActionRow}>
                      <Pressable
                        onPress={() => respondToOffer(item.id, 'ACCEPTED').then(loadInitial)}
                        style={styles.acceptBtn}
                      >
                        <Text style={styles.acceptText}>Accept</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => respondToOffer(item.id, 'REJECTED').then(loadInitial)}
                        style={styles.rejectBtn}
                      >
                        <Text style={styles.rejectText}>Decline</Text>
                      </Pressable>
                    </View>
                  )}
                </View>
              );
            }
            return (
              <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleOther]}>
                {item.imageUrl ? (
                  <Image
                    source={{ uri: item.imageUrl }}
                    style={[styles.msgImage, { width: msgImageWidth, height: msgImageHeight }]}
                    contentFit="cover"
                  />
                ) : null}
                {item.content ? (
                  <Text style={[styles.msgText, mine && { color: '#FFFFFF' }]}>{item.content}</Text>
                ) : null}
                <Text style={[styles.msgTime, mine && { color: '#CBD5E1' }]}>
                  {timeAgo(item.createdAt)}
                </Text>
              </View>
            );
          }}
        />
      )}

      {offerMode && conv && (
        <View style={styles.offerDrawer}>
          <View style={styles.chipRow}>
            {[0.9, 0.85, 0.8].map((pct) => {
              const v = Math.round(conv.listingPrice * pct);
              return (
                <Pressable key={pct} onPress={() => setOfferAmt(String(v))} style={styles.offerChip}>
                  <Text style={styles.offerChipText}>{formatINR(v)}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput
              value={offerAmt}
              onChangeText={setOfferAmt}
              keyboardType="numeric"
              placeholder="Offer ₹"
              style={styles.offerInput}
            />
            <Pressable onPress={handleSendOffer} disabled={sending} style={styles.offerSendBtn}>
              <Text style={styles.offerSendText}>Send Offer</Text>
            </Pressable>
          </View>
        </View>
      )}

      <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        <Pressable onPress={() => setOfferMode((v) => !v)} style={styles.offerToggleBtn}>
          <Ionicons
            name="pricetag-outline"
            size={16}
            color={offerMode ? '#FFFFFF' : OLX_COLORS.teal}
          />
          <Text style={[styles.offerToggleText, offerMode && { color: '#FFFFFF' }]}>Offer</Text>
        </Pressable>
        <Pressable onPress={handlePickPhoto} style={styles.iconBtn}>
          <Ionicons name="image-outline" size={20} color={OLX_COLORS.teal} />
        </Pressable>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Type a message..."
          style={styles.textInput}
          onSubmitEditing={handleSendText}
        />
        <Pressable onPress={handleSendText} disabled={sending} style={styles.sendBtn}>
          <Ionicons name="send" size={18} color="#FFFFFF" />
        </Pressable>
      </View>

      <ReportModal
        visible={reportOpen}
        reporterId={userId}
        listingId={conv?.listingId}
        reportedUserId={conv?.otherUserId}
        title="Report Conversation"
        onClose={() => setReportOpen(false)}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: OLX_COLORS.canvas },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  adBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: OLX_COLORS.border,
  },
  adBarLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  adThumb: { width: 42, height: 42, borderRadius: 6 },
  adTitle: { fontSize: 13, fontWeight: '700', color: OLX_COLORS.teal },
  adPrice: { fontSize: 14, fontWeight: '900', color: OLX_COLORS.teal },
  adBarActions: { flexDirection: 'row', gap: 14, paddingLeft: 10 },
  safetyStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: OLX_COLORS.warningBg,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  safetyText: { fontSize: 11, color: OLX_COLORS.teal, fontWeight: '600', flex: 1 },
  msgList: { padding: 12, gap: 8, flexGrow: 1 },
  systemBubble: {
    alignSelf: 'center',
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
    marginVertical: 4,
  },
  systemText: { fontSize: 11, fontWeight: '700', color: OLX_COLORS.teal },
  bubble: {
    maxWidth: '78%',
    padding: 10,
    borderRadius: RADIUS.md,
  },
  bubbleMine: { alignSelf: 'flex-end', backgroundColor: OLX_COLORS.teal },
  bubbleOther: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
  },
  msgText: { fontSize: 14, color: OLX_COLORS.teal },
  msgImage: { width: 190, height: 150, borderRadius: 6, marginBottom: 6 },
  msgTime: { fontSize: 10, color: OLX_COLORS.mutedLight, marginTop: 4, alignSelf: 'flex-end' },
  mineAlign: { alignSelf: 'flex-end' },
  otherAlign: { alignSelf: 'flex-start' },
  offerCard: {
    width: 220,
    backgroundColor: '#FFFBEB',
    borderWidth: 1.5,
    borderColor: OLX_COLORS.yellowDark,
    borderRadius: RADIUS.md,
    padding: 12,
  },
  offerLabel: { fontSize: 10, fontWeight: '800', color: OLX_COLORS.muted },
  offerValue: { fontSize: 20, fontWeight: '900', color: OLX_COLORS.teal, marginTop: 2 },
  offerStatus: { fontSize: 11, fontWeight: '700', color: OLX_COLORS.muted, marginTop: 4 },
  offerActionRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  acceptBtn: {
    flex: 1,
    backgroundColor: OLX_COLORS.success,
    paddingVertical: 7,
    borderRadius: 6,
    alignItems: 'center',
  },
  acceptText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  rejectBtn: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    paddingVertical: 7,
    borderRadius: 6,
    alignItems: 'center',
  },
  rejectText: { color: OLX_COLORS.teal, fontSize: 12, fontWeight: '700' },
  offerDrawer: {
    backgroundColor: '#FFFFFF',
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: OLX_COLORS.border,
  },
  chipRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  offerChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 6,
    backgroundColor: '#E0F7F6',
    borderRadius: RADIUS.full,
  },
  offerChipText: { fontSize: 12, fontWeight: '800', color: OLX_COLORS.teal },
  offerInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontWeight: '800',
  },
  offerSendBtn: {
    backgroundColor: OLX_COLORS.yellow,
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderRadius: RADIUS.sm,
  },
  offerSendText: { fontWeight: '900', color: OLX_COLORS.teal, fontSize: 13 },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: OLX_COLORS.border,
  },
  iconBtn: { padding: 6 },
  offerToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: OLX_COLORS.yellow,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: RADIUS.full,
  },
  offerToggleText: { fontSize: 12, fontWeight: '800', color: OLX_COLORS.teal },
  textInput: {
    flex: 1,
    backgroundColor: OLX_COLORS.canvas,
    borderRadius: RADIUS.full,
    paddingHorizontal: 14,
    paddingVertical: 8,
    fontSize: 14,
    color: OLX_COLORS.teal,
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: OLX_COLORS.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
