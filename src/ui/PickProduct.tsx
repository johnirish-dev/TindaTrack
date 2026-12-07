/** Find a product by name or by scanning, for screens that work on many items. */
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { Store } from '../db/store';
import { BarcodeScanner } from './BarcodeScanner';
import { BigButton } from './Sheet';
import { Text, TextInput } from './Text';
import { colors, height, radius } from './theme';

type Props = {
  store: Store;
  /** Says what happened, for the line under the camera. Empty means nothing to say. */
  onPick: (productId: string, unitId?: string) => Promise<string | void> | string | void;
  /** A barcode that is not a product. Without this the camera just says so. */
  onUnknown?: (barcode: string) => void;
  /** Shown on the camera screen, for typing without closing it. */
  onCamera?: ReactNode;
};

export function PickProduct({ store, onPick, onUnknown, onCamera }: Props) {
  const [names, setNames] = useState<{ id: string; name: string }[]>([]);
  const [search, setSearch] = useState('');
  const [camera, setCamera] = useState(false);
  const [note, setNote] = useState('');

  const read = () => store.listProducts().then((all) => setNames(all.map(({ id, name }) => ({ id, name }))));
  useEffect(() => {
    read();
  }, [store]);

  async function scanned(code: string) {
    try {
      const found = await store.findByBarcode(code);
      if (!found) {
        if (!onUnknown) return setNote(`Not in the list: ${code}`);
        setCamera(false);
        return onUnknown(code);
      }
      setNote((await onPick(found.productId, found.unitId)) || '');
    } catch (error) {
      setNote(error instanceof Error ? error.message : String(error));
    }
  }

  const wanted = search.trim().toLowerCase();
  const results = wanted ? names.filter((p) => p.name.toLowerCase().includes(wanted)).slice(0, 8) : [];

  return (
    <View style={styles.box}>
      <BigButton
        label="Scan"
        onPress={() => {
          setNote('');
          setCamera(true);
        }}
      />
      <TextInput
        style={styles.input}
        value={search}
        onChangeText={setSearch}
        // A product may have just been added.
        onFocus={read}
        placeholder="Search by name"
        placeholderTextColor={colors.muted}
        autoCorrect={false}
      />
      {results.map((p) => (
        <Pressable
          key={p.id}
          accessibilityRole="button"
          style={styles.result}
          onPress={async () => {
            setSearch('');
            await onPick(p.id);
          }}
        >
          <Text style={styles.resultText}>{p.name}</Text>
        </Pressable>
      ))}
      {camera && <BarcodeScanner many status={note} above={onCamera} onScanned={scanned} onClose={() => setCamera(false)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 8 },
  input: { borderWidth: 1.5, borderColor: colors.field, backgroundColor: colors.paper, borderRadius: radius.s, padding: 12, fontSize: 16, color: colors.ink },
  result: { minHeight: height.other, justifyContent: 'center', paddingHorizontal: 12, borderWidth: 2, borderColor: colors.green, borderRadius: radius.s },
  resultText: { fontSize: 16, fontWeight: 'bold', color: colors.ink },
});
