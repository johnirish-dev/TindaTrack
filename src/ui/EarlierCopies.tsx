/** The copies made before restores, to choose which to go back to. */
import { StyleSheet, View } from 'react-native';

import type { Backup } from '../db/backup';
import { manilaDay } from '../logic/time';
import { BigButton, Sheet } from './Sheet';
import { Text } from './Text';
import { colors, radius } from './theme';

const clock = (at: number) => new Date(at + 8 * 60 * 60 * 1000).toISOString().slice(11, 16);

export function EarlierCopies(props: { copies: Backup[]; onPick: (copy: Backup) => void; onClose: () => void }) {
  return (
    <Sheet title="Data from before a restore" onClose={props.onClose}>
      <BigButton plain label="Back" onPress={props.onClose} />
      {props.copies.length === 0 && <Text style={styles.text}>No copies</Text>}
      {props.copies.map((copy) => (
        <View key={copy.createdAt} style={styles.item}>
          <Text style={styles.name}>
            {manilaDay(copy.createdAt)} {clock(copy.createdAt)}
          </Text>
          <Text style={styles.text}>
            Products: {copy.tables.products.filter((row) => row.deletedAt === null).length} · Sales:{' '}
            {copy.tables.sales.filter((row) => row.voidedAt === null).length}
          </Text>
          <BigButton label="Go back to this" onPress={() => props.onPick(copy)} />
        </View>
      ))}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  item: { gap: 6, padding: 14, backgroundColor: colors.paper, borderRadius: radius.m },
  name: { fontSize: 16, fontWeight: 'bold', color: colors.ink },
  text: { fontSize: 16, color: colors.muted },
});
