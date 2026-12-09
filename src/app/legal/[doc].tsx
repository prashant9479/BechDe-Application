import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { OLX_COLORS } from '@/lib/theme';
import { useResponsiveLayout } from '@/lib/layout';

const DOCS: Record<string, { title: string; sections: { heading: string; body: string }[] }> = {
  privacy: {
    title: 'BechDe Privacy Policy',
    sections: [
      {
        heading: '1. Data We Collect',
        body: 'BechDe collects only the account information you provide (name, email, optional phone number, city/locality), photos you choose to upload for your classifieds ads, and buyer-seller chat messages.',
      },
      {
        heading: '2. Device Permissions',
        body: 'Camera & Photos: Used solely when you take or select photos for listings or your avatar. Location: Used only when you tap "Use Current GPS Location" to discover nearby listings or auto-fill your ad city.',
      },
      {
        heading: '3. Account & Data Deletion',
        body: 'You can permanently delete your BechDe account, active listings, messages, and profile data anytime from Account → Delete Account & Data inside the app or on our web deletion portal.',
      },
    ],
  },
  terms: {
    title: 'Terms of Service',
    sections: [
      {
        heading: '1. Marketplace Role',
        body: 'BechDe is a free local classifieds venue connecting buyers and sellers. BechDe does not inspect physical goods, handle escrow, or guarantee transactions.',
      },
      {
        heading: '2. Prohibited Content',
        body: 'Illegal items, weapons, counterfeit goods, adult content, stolen property, and fraudulent listings are strictly prohibited and subject to immediate removal and account ban.',
      },
    ],
  },
  safety: {
    title: 'Buyer & Seller Safety Guide',
    sections: [
      {
        heading: 'Inspect In Person First',
        body: 'Always meet in a well-lit public place (mall, metro station, café) and thoroughly inspect the item before making any payment.',
      },
      {
        heading: 'Never Pay Advance / Token UPI',
        body: 'Scammers often ask for booking advances, courier charges, or QR code scans to "receive" money. Remember: scanning a QR code or entering your UPI PIN ALWAYS sends money out.',
      },
    ],
  },
};

export default function LegalDocScreen() {
  const { doc } = useLocalSearchParams<{ doc: string }>();
  const { bottomInset, maxContentWidth } = useResponsiveLayout();
  const content = DOCS[String(doc)] ?? DOCS.privacy;

  return (
    <ScrollView
      contentContainerStyle={[
        styles.container,
        { paddingBottom: Math.max(bottomInset, 28) },
      ]}
    >
      <View style={{ width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' }}>
        <Text style={styles.title}>{content.title}</Text>
        {content.sections.map((s) => (
          <View key={s.heading} style={styles.section}>
            <Text style={styles.heading}>{s.heading}</Text>
            <Text style={styles.body}>{s.body}</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, backgroundColor: '#FFFFFF', flexGrow: 1 },
  title: { fontSize: 22, fontWeight: '900', color: OLX_COLORS.teal, marginBottom: 18 },
  section: { marginBottom: 18 },
  heading: { fontSize: 15, fontWeight: '800', color: OLX_COLORS.teal, marginBottom: 6 },
  body: { fontSize: 14, lineHeight: 21, color: OLX_COLORS.muted },
});
