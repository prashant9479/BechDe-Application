import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { OLX_COLORS, RADIUS } from '@/lib/theme';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Something went wrong.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <View style={styles.container}>
          <Text style={styles.title}>Something went wrong</Text>
          <Text style={styles.subtitle}>{this.state.message}</Text>
          <Pressable
            onPress={() => this.setState({ hasError: false, message: '' })}
            style={styles.button}
          >
            <Text style={styles.buttonText}>Reload Screen</Text>
          </Pressable>
        </View>
      );
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: OLX_COLORS.canvas,
  },
  title: { fontSize: 18, fontWeight: '800', color: OLX_COLORS.teal, marginBottom: 8 },
  subtitle: { fontSize: 13, color: OLX_COLORS.muted, textAlign: 'center', marginBottom: 16 },
  button: {
    backgroundColor: OLX_COLORS.teal,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: RADIUS.sm,
  },
  buttonText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
});
