/**
 * The one place for colours, spacing and text sizes. Bright and high-contrast,
 * because the phone is read at a store counter in daylight.
 */
export const colors = {
  paper: '#ffffff',
  ink: '#0f1f16',
  muted: '#45564c',
  green: '#0b5d1e',
  greenDeep: '#073f14',
  /** Behind things that are selected, saved or being pressed. */
  tint: '#e6f2e8',
  line: '#d5dfd8',
  /** Borders of boxes you type in. */
  field: '#5f7167',
  danger: '#a3001a',
};

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24 };

export const radius = { s: 10, m: 14 };

export const text = { small: 15, body: 17, large: 20, heading: 22, money: 32 };

/** Digits of equal width, so prices line up and totals do not jump. */
export const digits = { fontVariant: ['tabular-nums' as const] };

/** Instant feedback under the finger, without animation work. */
export const pressedStyle = { transform: [{ scale: 0.97 }], opacity: 0.85 };
