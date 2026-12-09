/** The white blocks, rows and figures shared by the list screens. */
import { StyleSheet } from 'react-native';

import { colors, digits, height, radius, space, text } from './theme';

export const cards = StyleSheet.create({
  card: { backgroundColor: colors.paper, borderRadius: radius.m, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 64, paddingHorizontal: space.l, paddingVertical: space.m },
  /** Between rows of one block. */
  divide: { borderTopWidth: 1, borderColor: colors.line },
  grow: { flex: 1 },
  right: { alignItems: 'flex-end', gap: 2 },
  name: { fontSize: text.body, fontWeight: 'bold', ...digits },
  sub: { fontSize: text.small, color: colors.muted, ...digits },
  hero: { padding: space.l },
  money: { fontSize: text.money, lineHeight: 40, fontWeight: '800', ...digits },
  /** Something to look at soon. */
  tag: { fontSize: 12, lineHeight: 20, fontWeight: 'bold', color: colors.amber, backgroundColor: colors.amberTint, borderRadius: 8, paddingHorizontal: space.s, overflow: 'hidden' },
  heading: { fontSize: text.body, fontWeight: 'bold', marginTop: space.m },
  field: { minHeight: height.other, borderWidth: 1, borderColor: colors.field, backgroundColor: colors.paper, borderRadius: radius.s, paddingHorizontal: space.m, fontSize: text.body },
  warning: { fontSize: text.body, fontWeight: 'bold', color: colors.danger },
});
