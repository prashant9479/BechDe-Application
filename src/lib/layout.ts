import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { computeResponsiveMetrics, type ResponsiveMetrics } from '@/lib/layoutMetrics';

export { computeResponsiveMetrics, type ResponsiveMetrics };

export function useResponsiveLayout(): ResponsiveMetrics {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const base = computeResponsiveMetrics(width, height);

  return {
    ...base,
    bottomInset: insets.bottom,
    topInset: insets.top,
  };
}
