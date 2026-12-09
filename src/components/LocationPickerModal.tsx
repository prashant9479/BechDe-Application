import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { OLX_COLORS, RADIUS } from '@/lib/theme';
import { useResponsiveLayout } from '@/lib/layout';
import {
  DEFAULT_LOCATION,
  INDIAN_LOCATIONS,
  findNearestIndianCity,
  type CityPreset,
  type SelectedLocation,
} from '@/lib/locations';

interface LocationPickerModalProps {
  visible: boolean;
  current: SelectedLocation;
  onSelect: (loc: SelectedLocation) => void;
  onClose: () => void;
}

const RADIUS_OPTIONS = [5, 15, 30, 50, 0];

export function LocationPickerModal({
  visible,
  current,
  onSelect,
  onClose,
}: LocationPickerModalProps) {
  const [detecting, setDetecting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [selectedCity, setSelectedCity] = useState<CityPreset | null>(null);
  const [radiusKm, setRadiusKm] = useState<number>(current.radiusKm || 30);
  const { maxContentWidth, bottomInset } = useResponsiveLayout();

  const handleUseGps = async () => {
    setErrorMsg('');
    setDetecting(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setErrorMsg('Location permission denied. Pick a city manually below.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const { latitude, longitude } = pos.coords;
      const [rev] = await Location.reverseGeocodeAsync({ latitude, longitude }).catch(() => []);
      const fallbackCity = findNearestIndianCity(latitude, longitude);
      onSelect({
        city: rev?.city || rev?.subregion || fallbackCity.city,
        state: rev?.region || fallbackCity.state,
        locality: rev?.district || rev?.name || undefined,
        latitude,
        longitude,
        radiusKm: radiusKm || 30,
      });
      onClose();
    } catch {
      setErrorMsg('Unable to read GPS signal. Please pick a city from the list.');
    } finally {
      setDetecting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Pressable onPress={onClose} hitSlop={10}>
            <Ionicons name="close" size={24} color={OLX_COLORS.teal} />
          </Pressable>
          <Text style={styles.headerTitle}>Choose Location</Text>
          <View style={{ width: 24 }} />
        </View>

        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: Math.max(bottomInset, 32) }]}>
          <View style={{ width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' }}>
          <Pressable
            onPress={handleUseGps}
            disabled={detecting}
            style={styles.gpsBtn}
          >
            {detecting ? (
              <ActivityIndicator size="small" color={OLX_COLORS.blue} />
            ) : (
              <Ionicons name="locate" size={20} color={OLX_COLORS.blue} />
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.gpsTitle}>Use Current GPS Location</Text>
              <Text style={styles.gpsSub}>Automatically detect neighborhood & nearby ads</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={OLX_COLORS.muted} />
          </Pressable>

          {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

          <Text style={styles.sectionLabel}>SEARCH RADIUS</Text>
          <View style={styles.chipRow}>
            {RADIUS_OPTIONS.map((km) => {
              const active = radiusKm === km;
              return (
                <Pressable
                  key={km}
                  onPress={() => setRadiusKm(km)}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {km === 0 ? 'Entire City' : `${km} km`}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            onPress={() => {
              onSelect(DEFAULT_LOCATION);
              onClose();
            }}
            style={styles.rowItem}
          >
            <Ionicons name="earth-outline" size={20} color={OLX_COLORS.teal} />
            <Text style={styles.rowText}>All India</Text>
            {current.city === 'All India' && (
              <Ionicons name="checkmark-circle" size={20} color={OLX_COLORS.success} />
            )}
          </Pressable>

          {selectedCity ? (
            <>
              <Pressable
                onPress={() => setSelectedCity(null)}
                style={styles.backToCities}
              >
                <Ionicons name="arrow-back" size={16} color={OLX_COLORS.blue} />
                <Text style={styles.backToCitiesText}>All Cities</Text>
              </Pressable>
              <Text style={styles.sectionLabel}>LOCALITIES IN {selectedCity.city.toUpperCase()}</Text>
              <Pressable
                onPress={() => {
                  onSelect({
                    city: selectedCity.city,
                    state: selectedCity.state,
                    latitude: selectedCity.latitude,
                    longitude: selectedCity.longitude,
                    radiusKm,
                  });
                  onClose();
                }}
                style={styles.rowItem}
              >
                <Ionicons name="business-outline" size={18} color={OLX_COLORS.teal} />
                <Text style={[styles.rowText, { fontWeight: '700' }]}>
                  All of {selectedCity.city}
                </Text>
              </Pressable>
              {selectedCity.localities.map((loc) => (
                <Pressable
                  key={loc.name}
                  onPress={() => {
                    onSelect({
                      city: selectedCity.city,
                      state: selectedCity.state,
                      locality: loc.name,
                      latitude: loc.latitude,
                      longitude: loc.longitude,
                      radiusKm: radiusKm || 15,
                    });
                    onClose();
                  }}
                  style={styles.rowItem}
                >
                  <Ionicons name="location-outline" size={18} color={OLX_COLORS.muted} />
                  <Text style={styles.rowText}>{loc.name}</Text>
                </Pressable>
              ))}
            </>
          ) : (
            <>
              <Text style={styles.sectionLabel}>POPULAR CITIES</Text>
              {INDIAN_LOCATIONS.map((city) => (
                <Pressable
                  key={city.city}
                  onPress={() => setSelectedCity(city)}
                  style={styles.rowItem}
                >
                  <Ionicons name="location-outline" size={18} color={OLX_COLORS.teal} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowText}>{city.city}</Text>
                    <Text style={styles.rowSub}>{city.state}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={OLX_COLORS.mutedLight} />
                </Pressable>
              ))}
            </>
          )}
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: OLX_COLORS.surface },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: OLX_COLORS.borderLight,
  },
  headerTitle: { fontSize: 17, fontWeight: '800', color: OLX_COLORS.teal },
  content: { padding: 16, paddingBottom: 40 },
  gpsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    backgroundColor: '#EFF6FF',
    marginBottom: 14,
  },
  gpsTitle: { fontSize: 14, fontWeight: '700', color: OLX_COLORS.blue },
  gpsSub: { fontSize: 12, color: OLX_COLORS.muted, marginTop: 2 },
  errorText: { fontSize: 12, color: OLX_COLORS.danger, marginBottom: 12 },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: OLX_COLORS.muted,
    letterSpacing: 0.7,
    marginTop: 12,
    marginBottom: 8,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: OLX_COLORS.border,
    backgroundColor: OLX_COLORS.canvas,
  },
  chipActive: {
    backgroundColor: OLX_COLORS.teal,
    borderColor: OLX_COLORS.teal,
  },
  chipText: { fontSize: 12, fontWeight: '700', color: OLX_COLORS.teal },
  chipTextActive: { color: '#FFFFFF' },
  rowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: OLX_COLORS.borderLight,
  },
  rowText: { fontSize: 15, color: OLX_COLORS.teal, flex: 1 },
  rowSub: { fontSize: 12, color: OLX_COLORS.mutedLight },
  backToCities: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8 },
  backToCitiesText: { fontSize: 13, fontWeight: '700', color: OLX_COLORS.blue },
});
