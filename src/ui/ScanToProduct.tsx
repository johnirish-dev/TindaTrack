/** A scan button that says whether the barcode is already a known product. */
import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import type { Store } from '../db/store';
import { BarcodeScanner } from './BarcodeScanner';
import { Text } from './Text';
import { colors, height, radius } from './theme';

type Props = {
  store: Store;
  onKnown: (productId: string) => void;
  onUnknown: (barcode: string) => void;
};

export function ScanToProduct({ store, onKnown, onUnknown }: Props) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');

  async function scanned(code: string) {
    setOpen(false);
    try {
      const found = await store.findByBarcode(code);
      if (found) onKnown(found.productId);
      else onUnknown(code);
    } catch (problem) {
      setError(String(problem));
    }
  }

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Scan"
        style={styles.button}
        onPress={() => {
          setError('');
          setOpen(true);
        }}
      >
        <Ionicons name="barcode-outline" size={24} color={colors.paper} />
      </Pressable>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {open && <BarcodeScanner onScanned={scanned} onClose={() => setOpen(false)} />}
    </>
  );
}

const styles = StyleSheet.create({
  button: { width: height.other, height: height.other, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.green, borderRadius: radius.s },
  error: { color: colors.danger, fontSize: 16 },
});
