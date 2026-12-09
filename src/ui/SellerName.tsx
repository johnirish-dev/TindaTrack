/** Who is selling; saved on each sale. */
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import type { Store } from '../db/store';
import { cards } from './cards';
import { Popup } from './Popup';
import { Press } from './Press';
import { SELLER } from './SellScreen';
import { Text, TextInput } from './Text';
import { colors } from './theme';

export function SellerName({ store }: { store: Store }) {
  const [name, setName] = useState('');
  const [typed, setTyped] = useState<string | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    store.getSetting(SELLER).then((saved) => setName(saved ?? ''));
  }, [store]);

  function save() {
    const next = (typed ?? '').trim();
    if (!next) return setMessage('Type your name');
    store.setSetting(SELLER, next).then(
      () => {
        setName(next);
        setTyped(null);
      },
      (error) => setMessage(String(error)),
    );
  }

  return (
    <>
      <Text style={cards.heading}>Your name</Text>
      <View style={cards.card}>
        <Press
          accessibilityRole="button"
          accessibilityLabel="Change your name"
          style={cards.row}
          onPress={() => {
            setMessage('');
            setTyped(name);
          }}
        >
          <View style={cards.grow}>
            <Text style={cards.name}>{name || 'Owner'}</Text>
            <Text style={cards.sub}>Saved on each sale</Text>
          </View>
          <Ionicons name="create-outline" size={24} color={colors.greenDeep} />
        </Press>
      </View>
      {typed !== null && (
        <Popup title="Change your name" yes="Change" onYes={save} onNo={() => setTyped(null)}>
          <Text style={cards.sub}>Past sales keep the old name.</Text>
          <TextInput accessibilityLabel="Your name" style={cards.field} value={typed} onChangeText={setTyped} maxLength={30} autoCorrect={false} autoFocus />
          {!!message && <Text style={cards.tag}>{message}</Text>}
        </Popup>
      )}
    </>
  );
}
