/** Who is selling right now; saved on each sale. */
import { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import type { Store } from '../db/store';
import { SELLER } from './SellScreen';

export function SellerName({ store }: { store: Store }) {
  const [name, setName] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    store.getSetting(SELLER).then((saved) => setName(saved ?? ''));
  }, [store]);

  // Saved while typing: switching tabs may not leave the box first.
  function change(text: string) {
    setName(text);
    store.setSetting(SELLER, text.trim()).then(
      () => setNote('Saved'),
      (error) => setNote(String(error)),
    );
  }

  return (
    <View style={styles.box}>
      <Text style={styles.label}>Seller name</Text>
      <TextInput
        accessibilityLabel="Seller name"
        style={styles.input}
        value={name}
        placeholder="Owner"
        placeholderTextColor="#555"
        onChangeText={change}
        autoCorrect={false}
      />
      {!!note && <Text style={styles.label}>{note}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 4 },
  label: { fontSize: 16, color: '#000' },
  input: { borderWidth: 2, borderColor: '#000', borderRadius: 8, padding: 12, fontSize: 18, color: '#000' },
});
