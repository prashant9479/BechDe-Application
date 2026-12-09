import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { OLX_COLORS, RADIUS } from '@/lib/theme';
import { useResponsiveLayout } from '@/lib/layout';
import {
  FREE_AD_LIMIT,
  PRO_PLAN,
  buildUpiPaymentUrl,
  isValidUtr,
  type QuotaSummary,
} from '@/lib/subscription';
import { submitUpiSubscription } from '@/lib/api';

interface SubscriptionModalProps {
  visible: boolean;
  quota: QuotaSummary | null;
  reason?: 'limit' | 'boost' | 'upgrade';
  onClose: () => void;
  onSuccess: () => void;
}

const UPI_VPA = process.env.EXPO_PUBLIC_UPI_VPA?.trim() ?? '';
const UPI_NAME = process.env.EXPO_PUBLIC_UPI_NAME?.trim() || 'BechDe Marketplace';

export function SubscriptionModal({
  visible,
  quota,
  reason = 'upgrade',
  onClose,
  onSuccess,
}: SubscriptionModalProps) {
  const [utr, setUtr] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const insets = useSafeAreaInsets();
  const { maxContentWidth } = useResponsiveLayout();

  const handleOpenUpiApp = async () => {
    if (!UPI_VPA) {
      Alert.alert(
        'Configure UPI ID',
        'Set EXPO_PUBLIC_UPI_VPA in your .env file to launch UPI apps directly, or pay ₹59 to the seller/admin UPI ID and submit your UTR below.'
      );
      return;
    }
    const url = buildUpiPaymentUrl(UPI_VPA, UPI_NAME, PRO_PLAN.name);
    const supported = await Linking.canOpenURL(url).catch(() => false);
    if (!supported) {
      Alert.alert(
        'No UPI App Found',
        `Pay ₹${PRO_PLAN.priceInr} to ${UPI_VPA} via any UPI app (GPay, PhonePe, Paytm), then enter your 12-digit UTR below.`
      );
      return;
    }
    await Linking.openURL(url);
  };

  const handleSubmitUtr = async () => {
    if (!isValidUtr(utr)) {
      Alert.alert(
        'Invalid UTR / Reference',
        'Please enter a valid 8-40 character UPI Transaction / UTR reference number.'
      );
      return;
    }
    setSubmitting(true);
    try {
      await submitUpiSubscription(utr);
      setUtr('');
      Alert.alert(
        'Payment Reference Submitted',
        'Your ₹59 BechDe Pro request is recorded and awaiting verification. Once approved, extra ads and 2 top boosts unlock automatically!'
      );
      onSuccess();
      onClose();
    } catch (err) {
      Alert.alert('Submission Failed', err instanceof Error ? err.message : 'Unable to submit UTR.');
    } finally {
      setSubmitting(false);
    }
  };

  const headline =
    reason === 'limit'
      ? `Free ${FREE_AD_LIMIT}-Ad Limit Reached`
      : reason === 'boost'
        ? 'Feature Your Ad at the Top'
        : 'Upgrade to BechDe Pro';

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.backdrop}
      >
        <View
          style={[
            styles.sheet,
            {
              width: '100%',
              maxWidth: maxContentWidth,
              alignSelf: 'center',
              paddingBottom: Math.max(insets.bottom, 22),
            },
          ]}
        >
          <View style={styles.headerRow}>
            <View style={styles.titleRow}>
              <Ionicons name="sparkles" size={20} color={OLX_COLORS.yellow} />
              <Text style={styles.title}>{headline}</Text>
            </View>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={22} color={OLX_COLORS.teal} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            {/* Current quota summary */}
            {quota && (
              <View style={styles.usageCard}>
                <Text style={styles.usageText}>
                  Current Plan:{' '}
                  <Text style={styles.usageBold}>
                    {quota.hasActivePlan ? PRO_PLAN.name : 'Free Starter'}
                  </Text>
                </Text>
                <Text style={styles.usageSub}>
                  Ads posted (30d): {quota.adsUsed30d} / {quota.totalAdLimit} • Top Boosts left:{' '}
                  {quota.boostsRemaining}
                </Text>
              </View>
            )}

            {/* Plan offer card */}
            <View style={styles.planCard}>
              <View style={styles.priceBadgeRow}>
                <Text style={styles.planName}>{PRO_PLAN.name}</Text>
                <View style={styles.pricePill}>
                  <Text style={styles.priceText}>₹{PRO_PLAN.priceInr} / month</Text>
                </View>
              </View>

              <View style={styles.perkRow}>
                <Ionicons name="checkmark-circle" size={18} color={OLX_COLORS.teal} />
                <Text style={styles.perkText}>
                  Post up to {FREE_AD_LIMIT + PRO_PLAN.extraAdQuota} ads per month (+
                  {PRO_PLAN.extraAdQuota} extra beyond {FREE_AD_LIMIT} free ads)
                </Text>
              </View>
              <View style={styles.perkRow}>
                <Ionicons name="flash" size={18} color={OLX_COLORS.warning} />
                <Text style={styles.perkText}>
                  {PRO_PLAN.boostQuota} Featured Top Boosts — pin your ads to the very top of Home &
                  Search results
                </Text>
              </View>
              <View style={styles.perkRow}>
                <Ionicons name="time-outline" size={18} color={OLX_COLORS.teal} />
                <Text style={styles.perkText}>Valid for {PRO_PLAN.durationDays} days</Text>
              </View>
            </View>

            {quota?.hasActivePlan ? (
              <View style={styles.activeBox}>
                <Ionicons name="shield-checkmark" size={22} color={OLX_COLORS.success} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.activeTitle}>BechDe Pro is Active</Text>
                  <Text style={styles.activeSub}>
                    You have {quota.adsRemaining} ad slots and {quota.boostsRemaining} top boosts
                    remaining this cycle.
                  </Text>
                </View>
              </View>
            ) : quota?.pendingSubscription ? (
              <View style={styles.pendingBox}>
                <Ionicons name="hourglass-outline" size={22} color={OLX_COLORS.warning} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.pendingTitle}>Verification Pending</Text>
                  <Text style={styles.pendingSub}>
                    UTR Reference: {quota.pendingSubscription.paymentRef || 'Submitted'}. Your Pro
                    plan & boosts activate once verified.
                  </Text>
                </View>
              </View>
            ) : (
              <>
                <Pressable onPress={handleOpenUpiApp} style={styles.upiBtn}>
                  <Ionicons name="qr-code-outline" size={18} color="#FFFFFF" />
                  <Text style={styles.upiBtnText}>
                    Pay ₹{PRO_PLAN.priceInr} via UPI App (GPay / PhonePe / Paytm)
                  </Text>
                </Pressable>

                <Text style={styles.stepNote}>
                  {UPI_VPA
                    ? `UPI ID: ${UPI_VPA} • After paying ₹${PRO_PLAN.priceInr}, paste the 12-digit UTR below:`
                    : `After paying ₹${PRO_PLAN.priceInr} via UPI, enter your 12-digit UTR/reference number below:`}
                </Text>

                <TextInput
                  value={utr}
                  onChangeText={setUtr}
                  placeholder="Enter 12-digit UPI UTR / Reference No."
                  placeholderTextColor={OLX_COLORS.mutedLight}
                  autoCapitalize="characters"
                  style={styles.input}
                />

                <Pressable
                  onPress={handleSubmitUtr}
                  disabled={submitting}
                  style={[styles.submitBtn, submitting && styles.disabledBtn]}
                >
                  {submitting ? (
                    <ActivityIndicator color={OLX_COLORS.teal} />
                  ) : (
                    <Text style={styles.submitBtnText}>Verify ₹{PRO_PLAN.priceInr} Payment</Text>
                  )}
                </Pressable>
              </>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: RADIUS.lg,
    borderTopRightRadius: RADIUS.lg,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 26,
    maxHeight: '88%',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: OLX_COLORS.teal,
  },
  body: {
    gap: 12,
    paddingBottom: 12,
  },
  usageCard: {
    backgroundColor: OLX_COLORS.canvas,
    borderRadius: RADIUS.md,
    padding: 12,
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
  },
  usageText: {
    fontSize: 13,
    color: OLX_COLORS.teal,
  },
  usageBold: {
    fontWeight: '800',
    color: OLX_COLORS.teal,
  },
  usageSub: {
    fontSize: 12,
    color: OLX_COLORS.muted,
    marginTop: 4,
  },
  planCard: {
    backgroundColor: '#FFFDF2',
    borderRadius: RADIUS.md,
    padding: 14,
    borderWidth: 1.5,
    borderColor: OLX_COLORS.yellow,
    gap: 10,
  },
  priceBadgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  planName: {
    fontSize: 16,
    fontWeight: '800',
    color: OLX_COLORS.teal,
  },
  pricePill: {
    backgroundColor: OLX_COLORS.teal,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
  },
  priceText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 13,
  },
  perkRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  perkText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    color: OLX_COLORS.teal,
  },
  activeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: OLX_COLORS.successBg,
    borderColor: '#A7F3D0',
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: 12,
  },
  activeTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: OLX_COLORS.success,
  },
  activeSub: {
    fontSize: 12,
    color: OLX_COLORS.teal,
    marginTop: 2,
  },
  pendingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: OLX_COLORS.warningBg,
    borderColor: '#FED7AA',
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: 12,
  },
  pendingTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: OLX_COLORS.warning,
  },
  pendingSub: {
    fontSize: 12,
    color: OLX_COLORS.teal,
    marginTop: 2,
  },
  upiBtn: {
    backgroundColor: OLX_COLORS.teal,
    borderRadius: RADIUS.md,
    paddingVertical: 13,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  upiBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  stepNote: {
    fontSize: 12,
    color: OLX_COLORS.muted,
    lineHeight: 17,
  },
  input: {
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
    color: OLX_COLORS.teal,
    backgroundColor: '#FFFFFF',
  },
  submitBtn: {
    backgroundColor: OLX_COLORS.yellow,
    borderRadius: RADIUS.md,
    paddingVertical: 13,
    alignItems: 'center',
  },
  submitBtnText: {
    color: OLX_COLORS.teal,
    fontWeight: '800',
    fontSize: 15,
  },
  disabledBtn: {
    opacity: 0.65,
  },
});
