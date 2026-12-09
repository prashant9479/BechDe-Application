import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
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
import { reportContent } from '@/lib/api';

const REPORT_REASONS = [
  'Fraud / Scam Attempt',
  'Prohibited or Illegal Item',
  'Duplicate / Spam Listing',
  'Wrong Category or Misleading Price',
  'Abusive Behavior in Chat',
] as const;

interface ReportModalProps {
  visible: boolean;
  reporterId: string | null;
  listingId?: string;
  reportedUserId?: string;
  title?: string;
  onClose: () => void;
}

export function ReportModal({
  visible,
  reporterId,
  listingId,
  reportedUserId,
  title = 'Report Content',
  onClose,
}: ReportModalProps) {
  const [reason, setReason] = useState<(typeof REPORT_REASONS)[number]>(REPORT_REASONS[0]);
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const insets = useSafeAreaInsets();
  const { maxContentWidth } = useResponsiveLayout();

  const handleSubmit = async () => {
    if (!reporterId) {
      Alert.alert('Login Required', 'Please sign in to submit a safety report.');
      return;
    }
    setSubmitting(true);
    try {
      await reportContent({
        reporterId,
        listingId,
        reportedUserId,
        reason,
        details: details.trim(),
      });
      setDetails('');
      Alert.alert('Report Submitted', 'Thank you. Our safety team will review this shortly.');
      onClose();
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Failed to submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={[styles.backdrop, { paddingBottom: Math.max(insets.bottom, 20) }]}
      >
        <View style={[styles.card, { width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' }]}>
          <ScrollView bounces={false} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <View style={styles.header}>
            <Text style={styles.title}>{title}</Text>
            <Pressable onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={22} color={OLX_COLORS.teal} />
            </Pressable>
          </View>

          {REPORT_REASONS.map((r) => (
            <Pressable
              key={r}
              onPress={() => setReason(r)}
              style={styles.reasonRow}
            >
              <Ionicons
                name={reason === r ? 'radio-button-on' : 'radio-button-off'}
                size={18}
                color={reason === r ? OLX_COLORS.teal : OLX_COLORS.mutedLight}
              />
              <Text style={styles.reasonText}>{r}</Text>
            </Pressable>
          ))}

          <TextInput
            value={details}
            onChangeText={setDetails}
            placeholder="Optional details to help our moderation team..."
            placeholderTextColor={OLX_COLORS.mutedLight}
            multiline
            numberOfLines={3}
            style={styles.input}
          />

          <View style={styles.actions}>
            <Pressable onPress={onClose} style={styles.cancelBtn}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={handleSubmit}
              disabled={submitting}
              style={styles.submitBtn}
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.submitText}>Submit Report</Text>
              )}
            </Pressable>
          </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: OLX_COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: 18,
    maxHeight: '86%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  title: { fontSize: 17, fontWeight: '800', color: OLX_COLORS.teal },
  reasonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
  },
  reasonText: { fontSize: 14, color: OLX_COLORS.teal },
  input: {
    marginTop: 10,
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    borderRadius: RADIUS.sm,
    padding: 10,
    fontSize: 13,
    minHeight: 72,
    textAlignVertical: 'top',
    color: OLX_COLORS.teal,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 16,
  },
  cancelBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
  },
  cancelText: { fontSize: 13, fontWeight: '700', color: OLX_COLORS.teal },
  submitBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: RADIUS.sm,
    backgroundColor: OLX_COLORS.danger,
  },
  submitText: { fontSize: 13, fontWeight: '800', color: '#FFFFFF' },
});
