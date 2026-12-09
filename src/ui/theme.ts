/**
 * The one place for colours, fonts, spacing and sizes. Bright and
 * high-contrast, because the phone is read at a store counter in daylight.
 */
export const colors = {
  /** Behind everything, so white cards stand out. */
  background: '#fafafa',
  paper: '#ffffff',
  ink: '#101a14',
  muted: '#4d5c53',
  green: '#12594f',
  greenDeep: '#0d4239',
  /** Behind things that are selected, saved or tappable but quiet. */
  tint: '#e9f1ef',
  line: '#e7e7e9',
  /** Borders of boxes you type in. */
  field: '#7d9187',
  /** The one quickest way to pay. */
  gold: '#12594f',
  onGold: '#ffffff',
  /** The logo's orange: only for counts and the profit line. */
  accent: '#b85a14',
  danger: '#b3261e',
  /** Low stock and other things to look at soon. */
  amber: '#8a5200',
  amberTint: '#fff0d2',
};

export const fonts = {
  regular: 'PlusJakartaSans_500Medium',
  semi: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  heavy: 'PlusJakartaSans_800ExtraBold',
};

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24 };

export const radius = { s: 12, m: 16 };

/** Button heights: the main action, other actions, and small steppers. */
export const height = { main: 52, other: 48, step: 44 };

export const text = { small: 14, body: 16, large: 18, heading: 20, money: 30 };

/** Digits of equal width, so prices line up and totals do not jump. */
export const digits = { fontVariant: ['tabular-nums' as const] };
