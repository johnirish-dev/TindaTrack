/** The words above a box, with a faint red mark when it must be filled in. */
import { StyleSheet, type StyleProp, type TextStyle } from 'react-native';

import { cards } from './cards';
import { Text } from './Text';
import { colors } from './theme';

export function Label(props: { text: string; required?: boolean; style?: StyleProp<TextStyle> }) {
  return (
    <Text style={props.style ?? cards.sub}>
      {props.text}
      {props.required && <Text style={styles.star}> *</Text>}
    </Text>
  );
}

const styles = StyleSheet.create({
  star: { color: colors.danger, opacity: 0.6, fontWeight: 'bold' },
});
