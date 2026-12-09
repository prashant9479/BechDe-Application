import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { OLX_COLORS, RADIUS } from '@/lib/theme';
import { useResponsiveLayout } from '@/lib/layout';
import { useApp } from '@/context/AppContext';
import { INDIAN_LOCATIONS, findNearestIndianCity } from '@/lib/locations';
import { AiModerationError, createOrUpdateListing, fetchListingById, fetchMyQuota } from '@/lib/api';
import { listingInputSchema } from '@/lib/validation';
import { PRO_PLAN, type QuotaSummary } from '@/lib/subscription';
import { SubscriptionModal } from '@/components/SubscriptionModal';
import { StudioEnhancerModal } from '@/components/StudioEnhancerModal';

export default function SellScreen() {
  const { editId } = useLocalSearchParams<{ editId?: string }>();
  const { userId, categories } = useApp();
  const { bottomInset, maxContentWidth } = useResponsiveLayout();

  const [step, setStep] = useState(1);
  const [selectedCatId, setSelectedCatId] = useState('');
  const [subcategory, setSubcategory] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [isNegotiable, setIsNegotiable] = useState(true);
  const [attributes, setAttributes] = useState<Record<string, string | number>>({});
  const [images, setImages] = useState<string[]>([]);
  const [city, setCity] = useState('Indore');
  const [stateName, setStateName] = useState('Madhya Pradesh');
  const [locality, setLocality] = useState('Vijay Nagar');
  const [latitude, setLatitude] = useState(22.7533);
  const [longitude, setLongitude] = useState(75.8937);
  const [showPhone, setShowPhone] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [draftListingId, setDraftListingId] = useState<string | undefined>(undefined);
  const [detectingLoc, setDetectingLoc] = useState(false);
  const [quota, setQuota] = useState<QuotaSummary | null>(null);
  const [subModalOpen, setSubModalOpen] = useState(false);
  const [studioIndex, setStudioIndex] = useState<number | null>(null);

  const resetForm = useCallback(() => {
    setStep(1);
    setSelectedCatId('');
    setSubcategory('');
    setTitle('');
    setDescription('');
    setPrice('');
    setIsNegotiable(true);
    setAttributes({});
    setImages([]);
    setShowPhone(false);
    setDraftListingId(undefined);
  }, []);

  const refreshQuota = useCallback(() => {
    if (!userId) return;
    fetchMyQuota()
      .then(setQuota)
      .catch(() => {});
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      let active = true;
      fetchMyQuota()
        .then((q) => {
          if (active) setQuota(q);
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }, [userId])
  );

  const activeCategory = categories.find((c) => c.id === selectedCatId) ?? categories[0];

  useEffect(() => {
    if (!editId) return;
    fetchListingById(String(editId)).then((item) => {
      if (!item) return;
      setSelectedCatId(item.categoryId);
      setSubcategory(item.subcategory);
      setTitle(item.title);
      setDescription(item.description);
      setPrice(String(item.price));
      setIsNegotiable(item.isNegotiable);
      setAttributes(item.attributes as Record<string, string | number>);
      setImages(item.images);
      setCity(item.city);
      setStateName(item.state);
      setLocality(item.locality);
      setLatitude(item.latitude);
      setLongitude(item.longitude);
      setShowPhone(item.showPhone);
    });
  }, [editId]);

  if (!userId) {
    return (
      <SafeAreaView style={styles.authGate}>
        <Ionicons name="camera-outline" size={52} color={OLX_COLORS.teal} />
        <Text style={styles.authTitle}>Sell Anything Locally in Minutes</Text>
        <Text style={styles.authSub}>
          Sign in for free to post ads with photos, manage chats, and receive offers.
        </Text>
        <Pressable onPress={() => router.push('/auth/login')} style={styles.loginBtn}>
          <Text style={styles.loginBtnText}>Login / Create Free Account</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const handlePickFromGallery = async () => {
    if (images.length >= 8) {
      Alert.alert('Photo Limit', 'Maximum 8 photos per ad.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: 8 - images.length,
      quality: 0.85,
    });
    if (!res.canceled) {
      setImages((prev) => [...prev, ...res.assets.map((a) => a.uri)].slice(0, 8));
    }
  };

  const handleTakePhoto = async () => {
    if (images.length >= 8) {
      Alert.alert('Photo Limit', 'Maximum 8 photos per ad.');
      return;
    }
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (perm.status !== 'granted') {
      Alert.alert('Camera Permission', 'Please allow camera access in Settings to take photos.');
      return;
    }
    const res = await ImagePicker.launchCameraAsync({ quality: 0.85 });
    if (!res.canceled && res.assets[0]) {
      setImages((prev) => [...prev, res.assets[0].uri].slice(0, 8));
    }
  };

  const handleDetectGps = async () => {
    setDetectingLoc(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Denied', 'Pick your city manually from the presets.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const { latitude: lat, longitude: lng } = pos.coords;
      setLatitude(lat);
      setLongitude(lng);
      const [rev] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng }).catch(() => []);
      const nearest = findNearestIndianCity(lat, lng);
      setCity(rev?.city || rev?.subregion || nearest.city);
      setStateName(rev?.region || nearest.state);
      setLocality(rev?.district || rev?.name || nearest.localities[0]?.name || 'City Center');
    } catch {
      Alert.alert('GPS Unavailable', 'Select your city from the list below.');
    } finally {
      setDetectingLoc(false);
    }
  };

  const handlePublish = async () => {
    const parsed = listingInputSchema.safeParse({
      title,
      description,
      price: Math.round(Number(price)),
      isNegotiable,
      showPhone,
      condition: String(attributes.condition || ''),
      categoryId: activeCategory.id,
      subcategory,
      attributes,
      images,
      state: stateName,
      city,
      locality,
      latitude,
      longitude,
    });

    if (!parsed.success) {
      Alert.alert('Check Your Ad Details', parsed.error.issues[0]?.message ?? 'Invalid input.');
      return;
    }

    const targetEditId = editId ? String(editId) : draftListingId;
    if (!targetEditId && quota && quota.adsRemaining <= 0) {
      setSubModalOpen(true);
      return;
    }

    setSubmitting(true);
    try {
      const created = await createOrUpdateListing(userId, {
        id: targetEditId,
        ...parsed.data,
      });
      if (!editId) resetForm();
      refreshQuota();
      Alert.alert(
        'AI Verified & Live!',
        editId
          ? 'Your updated ad passed BechDe AI verification.'
          : 'Your ad passed BechDe AI safety verification and is now live!'
      );
      router.navigate('/(tabs)/my-ads');
      router.push(`/item/${created.id}`);
    } catch (e) {
      if (e instanceof AiModerationError) {
        if (e.listingId) setDraftListingId(e.listingId);
        refreshQuota();
        Alert.alert('Rejected by BechDe AI Safety', e.message);
      } else if (e instanceof Error && e.message === 'AD_LIMIT_REACHED') {
        refreshQuota();
        setSubModalOpen(true);
      } else {
        Alert.alert('Publish Failed', e instanceof Error ? e.message : 'Unable to publish ad.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>{editId ? 'Edit Ad' : 'Post Your Ad'}</Text>
        <Text style={styles.stepPill}>Step {step} / 4</Text>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scroll,
            { paddingBottom: Math.max(bottomInset, 24) },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={{ width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' }}>
          {!editId && quota && (
            <Pressable
              onPress={() => setSubModalOpen(true)}
              style={[
                styles.quotaBanner,
                quota.adsRemaining <= 0 && styles.quotaBannerLimit,
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.quotaTitle}>
                  {quota.adsRemaining <= 0
                    ? `Free Limit Reached (${quota.adsUsed30d}/${quota.totalAdLimit} ads)`
                    : quota.hasActivePlan
                      ? `BechDe Pro Active • ${quota.adsRemaining} of ${quota.totalAdLimit} ads left`
                      : `Free Quota • ${quota.adsUsed30d} / ${quota.freeLimit} ads used`}
                </Text>
                <Text style={styles.quotaSub}>
                  {quota.adsRemaining <= 0
                    ? `Upgrade to ${PRO_PLAN.name} (₹${PRO_PLAN.priceInr}/mo) to post more ads & boost to top`
                    : `${PRO_PLAN.priceInr}/mo unlocks +${PRO_PLAN.extraAdQuota} ads & ${PRO_PLAN.boostQuota} top boosts`}
                </Text>
              </View>
              <View style={styles.quotaCta}>
                <Text style={styles.quotaCtaText}>
                  {quota.hasActivePlan ? 'Pro' : `₹${PRO_PLAN.priceInr}`}
                </Text>
              </View>
            </Pressable>
          )}
          {step === 1 && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>1. Choose Category</Text>
              <View style={styles.catGrid}>
                {categories.map((c) => {
                  const selected = activeCategory?.id === c.id && selectedCatId !== '';
                  return (
                    <Pressable
                      key={c.id}
                      onPress={() => {
                        setSelectedCatId(c.id);
                        setSubcategory(c.subcategories[0] ?? '');
                      }}
                      style={[styles.catBox, selected && styles.catBoxActive]}
                    >
                      <Ionicons
                        name={c.icon as keyof typeof Ionicons.glyphMap}
                        size={24}
                        color={OLX_COLORS.teal}
                      />
                      <Text style={styles.catBoxText}>{c.name}</Text>
                    </Pressable>
                  );
                })}
              </View>

              {selectedCatId !== '' && activeCategory && (
                <>
                  <Text style={styles.label}>Subcategory</Text>
                  <View style={styles.chipWrap}>
                    {activeCategory.subcategories.map((sub) => (
                      <Pressable
                        key={sub}
                        onPress={() => setSubcategory(sub)}
                        style={[styles.chip, subcategory === sub && styles.chipActive]}
                      >
                        <Text style={[styles.chipText, subcategory === sub && styles.chipTextActive]}>
                          {sub}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </>
              )}

              <Pressable
                onPress={() => {
                  if (!selectedCatId) {
                    setSelectedCatId(activeCategory.id);
                    setSubcategory(activeCategory.subcategories[0] ?? '');
                  }
                  setStep(2);
                }}
                style={styles.nextBtn}
              >
                <Text style={styles.nextBtnText}>Continue to Details</Text>
              </Pressable>
            </View>
          )}

          {step === 2 && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>2. Details & Price</Text>

              {activeCategory?.attributeSchema.map((field) => (
                <View key={field.key} style={styles.field}>
                  <Text style={styles.label}>
                    {field.label} {field.required ? '*' : ''}
                  </Text>
                  {field.type === 'select' && field.options ? (
                    <View style={styles.chipWrap}>
                      {field.options.map((opt) => {
                        const active = attributes[field.key] === opt;
                        return (
                          <Pressable
                            key={opt}
                            onPress={() => setAttributes((prev) => ({ ...prev, [field.key]: opt }))}
                            style={[styles.chip, active && styles.chipActive]}
                          >
                            <Text style={[styles.chipText, active && styles.chipTextActive]}>
                              {opt}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : (
                    <TextInput
                      value={String(attributes[field.key] ?? '')}
                      onChangeText={(val) =>
                        setAttributes((prev) => ({
                          ...prev,
                          [field.key]: field.type === 'number' ? Number(val) || '' : val,
                        }))
                      }
                      keyboardType={field.type === 'number' ? 'numeric' : 'default'}
                      placeholder={field.placeholder || `Enter ${field.label}`}
                      style={styles.input}
                    />
                  )}
                </View>
              ))}

              <View style={styles.field}>
                <Text style={styles.label}>Ad Title *</Text>
                <TextInput
                  value={title}
                  onChangeText={setTitle}
                  placeholder="e.g., iPhone 15 128GB Blue — Like New"
                  maxLength={120}
                  style={styles.input}
                />
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>Description *</Text>
                <TextInput
                  value={description}
                  onChangeText={setDescription}
                  placeholder="Include condition, accessories, reason for selling..."
                  multiline
                  numberOfLines={4}
                  style={[styles.input, { minHeight: 96, textAlignVertical: 'top' }]}
                />
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>Price (₹ INR) *</Text>
                <TextInput
                  value={price}
                  onChangeText={setPrice}
                  placeholder="e.g., 45000"
                  keyboardType="numeric"
                  style={styles.input}
                />
              </View>

              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Price is Negotiable</Text>
                <Switch
                  value={isNegotiable}
                  onValueChange={setIsNegotiable}
                  trackColor={{ true: OLX_COLORS.teal }}
                />
              </View>

              <View style={styles.navRow}>
                <Pressable onPress={() => setStep(1)} style={styles.backStepBtn}>
                  <Text style={styles.backStepText}>Back</Text>
                </Pressable>
                <Pressable onPress={() => setStep(3)} style={[styles.nextBtn, { flex: 1 }]}>
                  <Text style={styles.nextBtnText}>Continue to Photos</Text>
                </Pressable>
              </View>
            </View>
          )}

          {step === 3 && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>3. Upload Photos (1–8)</Text>
              <Text style={styles.helperText}>
                First photo is your cover image. Photos are automatically compressed to save data.
              </Text>

              <View style={styles.photoBtnRow}>
                <Pressable onPress={handleTakePhoto} style={styles.photoPickerBtn}>
                  <Ionicons name="camera" size={22} color={OLX_COLORS.teal} />
                  <Text style={styles.photoPickerText}>Take Photo</Text>
                </Pressable>
                <Pressable onPress={handlePickFromGallery} style={styles.photoPickerBtn}>
                  <Ionicons name="images" size={22} color={OLX_COLORS.teal} />
                  <Text style={styles.photoPickerText}>Choose Gallery</Text>
                </Pressable>
              </View>

              <View style={styles.photoGrid}>
                {images.map((uri, idx) => (
                  <View key={`${uri}-${idx}`} style={styles.photoTile}>
                    <Image source={{ uri }} style={styles.photoImg} contentFit="cover" />
                    {idx === 0 && (
                      <View style={styles.coverTag}>
                        <Text style={styles.coverTagText}>COVER</Text>
                      </View>
                    )}
                    <Pressable
                      onPress={() => setStudioIndex(idx)}
                      style={styles.studioPhotoBtn}
                      accessibilityLabel="Make studio ready backdrop"
                    >
                      <Ionicons name="sparkles" size={13} color={OLX_COLORS.yellow} />
                    </Pressable>
                    <Pressable
                      onPress={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                      style={styles.removePhotoBtn}
                    >
                      <Ionicons name="trash" size={14} color="#FFFFFF" />
                    </Pressable>
                  </View>
                ))}
              </View>

              {images.length > 0 && (
                <Pressable onPress={() => setStudioIndex(0)} style={styles.studioBanner}>
                  <View style={styles.studioIconCircle}>
                    <Ionicons name="sparkles" size={18} color={OLX_COLORS.teal} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={styles.studioTitleRow}>
                      <Text style={styles.studioTitle}>Make Studio Ready Image</Text>
                      <View style={styles.betaBadge}>
                        <Text style={styles.betaBadgeText}>BETA</Text>
                      </View>
                    </View>
                    <Text style={styles.studioSub}>
                      Upgrade backdrop cleanly while keeping your exact item unchanged. Or tap ✨ on
                      any photo.
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={OLX_COLORS.teal} />
                </Pressable>
              )}

              <View style={styles.navRow}>
                <Pressable onPress={() => setStep(2)} style={styles.backStepBtn}>
                  <Text style={styles.backStepText}>Back</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    if (images.length === 0) {
                      Alert.alert('Photo Required', 'Add at least 1 photo of your item.');
                      return;
                    }
                    setStep(4);
                  }}
                  style={[styles.nextBtn, { flex: 1 }]}
                >
                  <Text style={styles.nextBtnText}>Continue to Location</Text>
                </Pressable>
              </View>
            </View>
          )}

          {step === 4 && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>4. Confirm Location & Privacy</Text>

              <Pressable onPress={handleDetectGps} disabled={detectingLoc} style={styles.gpsBtn}>
                {detectingLoc ? (
                  <ActivityIndicator size="small" color={OLX_COLORS.blue} />
                ) : (
                  <Ionicons name="locate" size={18} color={OLX_COLORS.blue} />
                )}
                <Text style={styles.gpsText}>Detect My Current Location</Text>
              </Pressable>

              <Text style={styles.label}>Quick City Select</Text>
              <View style={styles.chipWrap}>
                {INDIAN_LOCATIONS.map((c) => {
                  const active = city === c.city;
                  return (
                    <Pressable
                      key={c.city}
                      onPress={() => {
                        setCity(c.city);
                        setStateName(c.state);
                        setLocality(c.localities[0]?.name ?? c.city);
                        setLatitude(c.localities[0]?.latitude ?? c.latitude);
                        setLongitude(c.localities[0]?.longitude ?? c.longitude);
                      }}
                      style={[styles.chip, active && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {c.city}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>City *</Text>
                <TextInput value={city} onChangeText={setCity} style={styles.input} />
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>Neighborhood / Locality *</Text>
                <TextInput value={locality} onChangeText={setLocality} style={styles.input} />
              </View>

              <View style={styles.switchRow}>
                <View style={{ flex: 1, paddingRight: 12 }}>
                  <Text style={styles.switchLabel}>Show Phone Number on Ad</Text>
                  <Text style={styles.helperText}>
                    Leave off to receive inquiries safely via BechDe Chat only.
                  </Text>
                </View>
                <Switch
                  value={showPhone}
                  onValueChange={setShowPhone}
                  trackColor={{ true: OLX_COLORS.teal }}
                />
              </View>

              <View style={styles.navRow}>
                <Pressable onPress={() => setStep(3)} style={styles.backStepBtn}>
                  <Text style={styles.backStepText}>Back</Text>
                </Pressable>
                <Pressable
                  onPress={handlePublish}
                  disabled={submitting}
                  style={[styles.publishBtn, { flex: 1 }]}
                >
                  {submitting ? (
                    <View style={styles.verifyingRow}>
                      <ActivityIndicator color={OLX_COLORS.teal} size="small" />
                      <Text style={styles.publishBtnText}>AI Verifying Ad...</Text>
                    </View>
                  ) : (
                    <Text style={styles.publishBtnText}>
                      {editId
                        ? 'Save Changes'
                        : quota?.hasActivePlan
                          ? 'Post Ad Now (Pro)'
                          : 'Post Ad Now (Free)'}
                    </Text>
                  )}
                </Pressable>
              </View>
            </View>
          )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <SubscriptionModal
        visible={subModalOpen}
        quota={quota}
        reason="limit"
        onClose={() => setSubModalOpen(false)}
        onSuccess={refreshQuota}
      />

      <StudioEnhancerModal
        visible={studioIndex !== null}
        imageUri={studioIndex !== null ? (images[studioIndex] ?? null) : null}
        categoryHint={activeCategory?.name}
        onClose={() => setStudioIndex(null)}
        onApply={(enhancedUri) => {
          if (studioIndex === null) return;
          setImages((prev) => prev.map((uri, i) => (i === studioIndex ? enhancedUri : uri)));
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: OLX_COLORS.teal },
  header: {
    backgroundColor: OLX_COLORS.teal,
    paddingHorizontal: 16,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '900' },
  stepPill: {
    color: OLX_COLORS.teal,
    backgroundColor: OLX_COLORS.yellow,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
    fontSize: 11,
    fontWeight: '800',
  },
  scroll: { backgroundColor: OLX_COLORS.canvas, padding: 16, flexGrow: 1 },
  quotaBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    padding: 12,
    marginBottom: 12,
  },
  quotaBannerLimit: {
    backgroundColor: OLX_COLORS.warningBg,
    borderColor: OLX_COLORS.warning,
  },
  quotaTitle: { fontSize: 13, fontWeight: '800', color: OLX_COLORS.teal },
  quotaSub: { fontSize: 11, color: OLX_COLORS.muted, marginTop: 2 },
  quotaCta: {
    backgroundColor: OLX_COLORS.yellow,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
  },
  quotaCtaText: { fontSize: 12, fontWeight: '900', color: OLX_COLORS.teal },
  section: {
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.md,
    padding: 16,
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
  },
  sectionTitle: { fontSize: 17, fontWeight: '900', color: OLX_COLORS.teal, marginBottom: 14 },
  catGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 16 },
  catBox: {
    flexBasis: '46%',
    flexGrow: 1,
    maxWidth: '49%',
    padding: 14,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    alignItems: 'center',
    gap: 6,
    backgroundColor: OLX_COLORS.canvas,
  },
  catBoxActive: {
    backgroundColor: '#E0F7F6',
    borderColor: OLX_COLORS.teal,
    borderWidth: 2,
  },
  catBoxText: { fontSize: 12, fontWeight: '800', color: OLX_COLORS.teal, textAlign: 'center' },
  field: { marginBottom: 14 },
  label: { fontSize: 12, fontWeight: '800', color: OLX_COLORS.teal, marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: OLX_COLORS.teal,
    backgroundColor: '#FFFFFF',
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    backgroundColor: OLX_COLORS.canvas,
  },
  chipActive: { backgroundColor: OLX_COLORS.teal, borderColor: OLX_COLORS.teal },
  chipText: { fontSize: 12, fontWeight: '700', color: OLX_COLORS.teal },
  chipTextActive: { color: '#FFFFFF' },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    marginBottom: 12,
  },
  switchLabel: { fontSize: 14, fontWeight: '700', color: OLX_COLORS.teal },
  helperText: { fontSize: 12, color: OLX_COLORS.muted, marginBottom: 10 },
  photoBtnRow: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  photoPickerBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: OLX_COLORS.teal,
    borderRadius: RADIUS.md,
    backgroundColor: '#F0FDFB',
  },
  photoPickerText: { fontSize: 13, fontWeight: '800', color: OLX_COLORS.teal },
  photoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 16 },
  photoTile: {
    flexBasis: '30%',
    flexGrow: 1,
    maxWidth: '32%',
    aspectRatio: 1,
    borderRadius: RADIUS.sm,
    overflow: 'hidden',
    position: 'relative',
  },
  photoImg: { width: '100%', height: '100%' },
  coverTag: {
    position: 'absolute',
    bottom: 4,
    left: 4,
    backgroundColor: OLX_COLORS.yellow,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 3,
  },
  coverTagText: { fontSize: 9, fontWeight: '900', color: OLX_COLORS.teal },
  removePhotoBtn: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(220,38,38,0.88)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  studioPhotoBtn: {
    position: 'absolute',
    top: 4,
    left: 4,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(0,47,52,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  studioBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#E0F7F6',
    borderWidth: 1,
    borderColor: OLX_COLORS.cyan,
    borderRadius: RADIUS.md,
    padding: 11,
    marginBottom: 14,
  },
  studioIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: OLX_COLORS.yellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  studioTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  studioTitle: { fontSize: 13, fontWeight: '900', color: OLX_COLORS.teal },
  betaBadge: {
    backgroundColor: OLX_COLORS.teal,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  betaBadgeText: { fontSize: 9, fontWeight: '900', color: OLX_COLORS.cyan },
  studioSub: { fontSize: 11, color: OLX_COLORS.muted, marginTop: 2, lineHeight: 15 },
  gpsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: RADIUS.sm,
    paddingVertical: 12,
    marginBottom: 14,
  },
  gpsText: { fontSize: 13, fontWeight: '800', color: OLX_COLORS.blue },
  navRow: { flexDirection: 'row', gap: 10, marginTop: 8 },
  backStepBtn: {
    paddingHorizontal: 18,
    paddingVertical: 13,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    justifyContent: 'center',
  },
  backStepText: { fontWeight: '800', color: OLX_COLORS.teal },
  nextBtn: {
    backgroundColor: OLX_COLORS.teal,
    paddingVertical: 13,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
  },
  nextBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
  publishBtn: {
    backgroundColor: OLX_COLORS.yellow,
    paddingVertical: 13,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
  },
  publishBtnText: { color: OLX_COLORS.teal, fontWeight: '900', fontSize: 14 },
  verifyingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  authGate: {
    flex: 1,
    backgroundColor: OLX_COLORS.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
  },
  authTitle: { fontSize: 20, fontWeight: '900', color: OLX_COLORS.teal, marginTop: 14, textAlign: 'center' },
  authSub: { fontSize: 13, color: OLX_COLORS.muted, textAlign: 'center', marginTop: 8, lineHeight: 20 },
  loginBtn: {
    marginTop: 20,
    backgroundColor: OLX_COLORS.teal,
    paddingHorizontal: 22,
    paddingVertical: 13,
    borderRadius: RADIUS.sm,
  },
  loginBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
});
