export type StudioPresetId = 'studio_white' | 'soft_gray' | 'warm_desk' | 'teal_spotlight';

export interface StudioPreset {
  id: StudioPresetId;
  label: string;
  subtitle: string;
  swatchTop: string;
  swatchBottom: string;
  promptBackdrop: string;
}

export const STUDIO_PRESETS: StudioPreset[] = [
  {
    id: 'studio_white',
    label: 'Studio White',
    subtitle: 'Crisp e-commerce sweep',
    swatchTop: '#FFFFFF',
    swatchBottom: '#EDF2F7',
    promptBackdrop: 'clean bright white seamless e-commerce photography studio sweep with soft natural shadow underneath',
  },
  {
    id: 'soft_gray',
    label: 'Showroom Gray',
    subtitle: 'Neutral matte studio',
    swatchTop: '#F1F5F9',
    swatchBottom: '#CBD5E1',
    promptBackdrop: 'minimal matte light-gray product photography cyclorama background with balanced studio rim lighting and soft contact shadow',
  },
  {
    id: 'warm_desk',
    label: 'Warm Oak',
    subtitle: 'Natural sunlit surface',
    swatchTop: '#FDE68A',
    swatchBottom: '#D97706',
    promptBackdrop: 'clean warm natural oak tabletop surface with soft sunlit depth-of-field studio bokeh behind the item',
  },
  {
    id: 'teal_spotlight',
    label: 'BechDe Glow',
    subtitle: 'Premium dark showcase',
    swatchTop: '#004850',
    swatchBottom: '#001F24',
    promptBackdrop: 'sleek deep teal luxury showroom spotlight gradient with subtle soft floor reflection',
  },
];

export interface EnhanceImageResponse {
  ok: boolean;
  code?: 'AI_KEY_NEEDED' | 'ENHANCE_FAILED';
  message?: string;
  enhancedBase64?: string;
  mimeType?: string;
  provider?: string;
  preset?: StudioPresetId;
}

export function getStudioPreset(id: string): StudioPreset {
  return STUDIO_PRESETS.find((p) => p.id === id) ?? STUDIO_PRESETS[0];
}

export function buildImageDataUri(base64: string, mimeType = 'image/jpeg'): string {
  const clean = base64.trim();
  if (clean.startsWith('data:image/')) return clean;
  return `data:${mimeType};base64,${clean}`;
}
