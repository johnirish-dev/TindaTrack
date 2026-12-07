/** Who is selling right now; saved on each sale. */
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Store } from '../db/store';
import { SELLER } from './SellScreen';
import { Text, TextInput } from './Text';
import { colors, radius } from './theme';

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
        placeholderTextColor={colors.muted}
        onChangeText={change}
        autoCorrect={false}
      />
      {!!note && <Text style={styles.label}>{note}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 4 },
  label: { fontSize: 14, color: colors.ink },
  input: { borderWidth: 1.5, borderColor: colors.field, backgroundColor: colors.paper, borderRadius: radius.s, padding: 12, fontSize: 16, color: colors.ink },
});
