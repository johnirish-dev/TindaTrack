/** Text and text boxes in the app's font. */
import {
  StyleSheet,
  Text as PlainText,
  TextInput as PlainInput,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
} from 'react-native';

import { colors, fonts } from './theme';

/** Android cannot thicken a loaded font, so each weight is its own family. */
function withFont(style: StyleProp<TextStyle>): TextStyle {
  const { fontWeight, ...rest } = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  const family =
    fontWeight === '800'
      ? fonts.heavy
      : fontWeight === 'bold' || fontWeight === '700'
        ? fonts.bold
        : fontWeight === '600'
          ? fonts.semi
          : fonts.regular;
  return { color: colors.ink, ...rest, fontFamily: family };
}

export function Text({ style, ...props }: TextProps) {
  return <PlainText {...props} style={withFont(style)} />;
}

export function TextInput({ style, ...props }: TextInputProps) {
  return <PlainInput placeholderTextColor={colors.muted} {...props} style={withFont(style)} />;
}
