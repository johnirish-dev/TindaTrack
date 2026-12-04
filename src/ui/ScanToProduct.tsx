/** A scan button that says whether the barcode is already a known product. */
import { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import type { Store } from '../db/store';
import { BarcodeScanner } from './BarcodeScanner';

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
        style={styles.button}
        onPress={() => {
          setError('');
          setOpen(true);
        }}
      >
        <Text style={styles.text}>Scan</Text>
      </Pressable>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {open && <BarcodeScanner onScanned={scanned} onClose={() => setOpen(false)} />}
    </>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 52, justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: '#0b5d1e', borderRadius: 8, marginTop: 10 },
  text: { color: '#0b5d1e', fontSize: 18, fontWeight: 'bold' },
  error: { color: '#b00020', fontSize: 16 },
});
