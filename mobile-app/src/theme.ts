import { Platform, useColorScheme } from 'react-native';

// Palet sama dengan web-simulasi.html (terang/gelap mengikuti pengaturan perangkat).
const light = {
  bg: '#f2f0eb',
  panel: '#fbfaf7',
  ink: '#1c1b19',
  ink2: '#5d5a54',
  line: '#d9d5cc',
  line2: '#e8e5de',
  amber: '#b86e00',
  ok: '#2f7a4f',
  bad: '#b3342b',
  warn: '#9a6a00',
  sel: '#1c1b19',
  selInk: '#fbfaf7',
  dark: false,
};
const dark: typeof light = {
  bg: '#141413',
  panel: '#1b1b19',
  ink: '#ecebe6',
  ink2: '#a09d94',
  line: '#34332f',
  line2: '#2a2927',
  amber: '#f0b54a',
  ok: '#58c184',
  bad: '#ef7a70',
  warn: '#e0b04a',
  sel: '#ecebe6',
  selInk: '#141413',
  dark: true,
};

export type Palette = typeof light;
export const useTheme = (): Palette => (useColorScheme() === 'dark' ? dark : light);

export const mono = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'ui-monospace, Consolas, monospace' }) as string;

export const DEFAULT_PREFIX = 'sekolah/siraj/streetlight/01';
