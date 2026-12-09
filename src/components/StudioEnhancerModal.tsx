import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { OLX_COLORS, RADIUS } from '@/lib/theme';
import { useResponsiveLayout } from '@/lib/layout';
import { STUDIO_PRESETS, type StudioPresetId } from '@/lib/studioEnhancer';
import { enhanceListingImage } from '@/lib/api';

interface StudioEnhancerModalProps {
  visible: boolean;
  imageUri: string | null;
  categoryHint?: string;
  onClose: () => void;
  onApply: (enhancedUri: string) => void;
}

export function StudioEnhancerModal({
  visible,
  imageUri,
  categoryHint,
  onClose,
  onApply,
}: StudioEnhancerModalProps) {
  const insets = useSafeAreaInsets();
  const { maxContentWidth } = useResponsiveLayout();
  const [preset, setPreset] = useState<StudioPresetId>('studio_white');
  const [resultState, setResultState] = useState<{
    sourceUri: string;
    enhancedUri: string;
    providerLabel: string;
  } | null>(null);
  const [showingOriginal, setShowingOriginal] = useState(false);
  const [busy, setBusy] = useState(false);

  const activeResult =
    resultState && imageUri && resultState.sourceUri === imageUri ? resultState : null;
  const enhancedUri = activeResult?.enhancedUri ?? null;
  const providerLabel = activeResult?.providerLabel ?? null;

  const handleClose = () => {
    setResultState(null);
    setShowingOriginal(false);
    onClose();
  };

  const handleGenerate = async () => {
    if (!imageUri) return;
    setBusy(true);
    try {
      const res = await enhanceListingImage({
        imageUri,
        preset,
        categoryHint,
      });
      setResultState({
        sourceUri: imageUri,
        enhancedUri: res.dataUri,
        providerLabel: res.provider,
      });
      setShowingOriginal(false);
    } catch (err) {
      Alert.alert(
        'Studio AI (Beta)',
        err instanceof Error ? err.message : 'Unable to enhance photo right now.'
      );
    } finally {
      setBusy(false);
    }
  };

  const activePreviewUri = showingOriginal || !enhancedUri ? imageUri : enhancedUri;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={handleClose}>
      <View style={styles.backdrop}>
        <View
          style={[
            styles.sheet,
            {
              width: '100%',
              maxWidth: maxContentWidth,
              alignSelf: 'center',
              paddingBottom: Math.max(insets.bottom, 20),
            },
          ]}
        >
          <View style={styles.headerRow}>
            <View style={styles.titleWrap}>
              <Ionicons name="sparkles" size={18} color={OLX_COLORS.yellow} />
              <Text style={styles.title}>AI Studio Photo</Text>
              <View style={styles.betaPill}>
                <Text style={styles.betaText}>BETA</Text>
              </View>
            </View>
            <Pressable onPress={handleClose} hitSlop={10}>
              <Ionicons name="close" size={22} color={OLX_COLORS.teal} />
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
            <View style={styles.subjectNotice}>
              <Ionicons name="lock-closed" size={14} color={OLX_COLORS.teal} />
              <Text style={styles.subjectNoticeText}>
                Subject-Lock Active: Your exact item, condition & details remain unchanged — only the
                background upgrades.
              </Text>
            </View>

            {/* Preview Frame */}
            <View style={styles.previewBox}>
              {activePreviewUri ? (
                <Image source={{ uri: activePreviewUri }} style={styles.previewImg} contentFit="contain" />
              ) : null}

              {enhancedUri && (
                <Pressable
                  onPress={() => setShowingOriginal((v) => !v)}
                  style={styles.comparePill}
                >
                  <Ionicons name="swap-horizontal" size={14} color="#FFFFFF" />
                  <Text style={styles.compareText}>
                    {showingOriginal ? 'Original Photo' : 'Studio Result'}
                  </Text>
                </Pressable>
              )}

              {busy && (
                <View style={styles.loadingOverlay}>
                  <ActivityIndicator size="large" color={OLX_COLORS.yellow} />
                  <Text style={styles.loadingLabel}>Upgrading studio background...</Text>
                </View>
              )}
            </View>

            {providerLabel && (
              <Text style={styles.providerHint}>
                Processed with subject protection ({providerLabel}) • Tap pill above to compare
              </Text>
            )}

            <Text style={styles.sectionLabel}>Choose Studio Backdrop</Text>
            <View style={styles.presetGrid}>
              {STUDIO_PRESETS.map((item) => {
                const selected = preset === item.id;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => setPreset(item.id)}
                    style={[styles.presetCard, selected && styles.presetCardActive]}
                  >
                    <View
                      style={[
                        styles.swatch,
                        { backgroundColor: item.swatchTop, borderColor: item.swatchBottom },
                      ]}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.presetLabel}>{item.label}</Text>
                      <Text style={styles.presetSub} numberOfLines={1}>
                        {item.subtitle}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>

            <Pressable
              onPress={handleGenerate}
              disabled={busy || !imageUri}
              style={[styles.generateBtn, busy && { opacity: 0.7 }]}
            >
              <Ionicons name="color-wand" size={17} color={OLX_COLORS.teal} />
              <Text style={styles.generateBtnText}>
                {enhancedUri ? 'Regenerate Studio Backdrop' : 'Make Studio Ready (Beta)'}
              </Text>
            </Pressable>

            {enhancedUri && (
              <View style={styles.decisionRow}>
                <Pressable onPress={handleClose} style={styles.keepBtn}>
                  <Text style={styles.keepBtnText}>Keep Original</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    onApply(enhancedUri);
                    handleClose();
                  }}
                  style={styles.applyBtn}
                >
                  <Ionicons name="checkmark-circle" size={17} color="#FFFFFF" />
                  <Text style={styles.applyBtnText}>Use Studio Photo</Text>
                </Pressable>
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.58)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: RADIUS.lg,
    borderTopRightRadius: RADIUS.lg,
    paddingHorizontal: 16,
    paddingTop: 14,
    maxHeight: '90%',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  titleWrap: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontSize: 17, fontWeight: '900', color: OLX_COLORS.teal },
  betaPill: {
    backgroundColor: OLX_COLORS.teal,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
  },
  betaText: { color: OLX_COLORS.cyan, fontSize: 10, fontWeight: '900' },
  body: { gap: 12, paddingBottom: 10 },
  subjectNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#E0F7F6',
    borderRadius: RADIUS.sm,
    padding: 9,
  },
  subjectNoticeText: { flex: 1, fontSize: 11, fontWeight: '700', color: OLX_COLORS.teal, lineHeight: 15 },
  previewBox: {
    width: '100%',
    aspectRatio: 1.25,
    borderRadius: RADIUS.md,
    backgroundColor: OLX_COLORS.canvas,
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    overflow: 'hidden',
    position: 'relative',
  },
  previewImg: { width: '100%', height: '100%' },
  comparePill: {
    position: 'absolute',
    bottom: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(0,47,52,0.88)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
  },
  compareText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0,24,28,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingLabel: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  providerHint: { fontSize: 11, color: OLX_COLORS.muted, textAlign: 'center' },
  sectionLabel: { fontSize: 12, fontWeight: '800', color: OLX_COLORS.teal },
  presetGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  presetCard: {
    flexBasis: '48%',
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 9,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    backgroundColor: OLX_COLORS.canvas,
  },
  presetCardActive: {
    borderColor: OLX_COLORS.teal,
    borderWidth: 2,
    backgroundColor: '#E0F7F6',
  },
  swatch: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
  },
  presetLabel: { fontSize: 12, fontWeight: '800', color: OLX_COLORS.teal },
  presetSub: { fontSize: 10, color: OLX_COLORS.muted },
  generateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: OLX_COLORS.yellow,
    borderRadius: RADIUS.md,
    paddingVertical: 13,
  },
  generateBtnText: { color: OLX_COLORS.teal, fontWeight: '900', fontSize: 14 },
  decisionRow: { flexDirection: 'row', gap: 10 },
  keepBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    borderRadius: RADIUS.sm,
    paddingVertical: 12,
  },
  keepBtnText: { color: OLX_COLORS.teal, fontWeight: '800', fontSize: 13 },
  applyBtn: {
    flex: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: OLX_COLORS.teal,
    borderRadius: RADIUS.sm,
    paddingVertical: 12,
  },
  applyBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
});
