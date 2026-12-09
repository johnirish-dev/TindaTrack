/** A pop-up to type a shop key. Tells the person at once if it was mistyped. */
import { useState } from 'react';

import { readShopKey, showShopKey } from '../logic/shopKey';
import { cards } from './cards';
import { Popup } from './Popup';
import { Text, TextInput } from './Text';

export function KeyEntry({ onKey, onNo }: { onKey: (plain: string) => void | Promise<void>; onNo: () => void }) {
  const [typed, setTyped] = useState('');
  const [message, setMessage] = useState('');

  async function join() {
    const plain = readShopKey(typed);
    if (!plain) return setMessage('This key is not right. Check each letter and number.');
    try {
      await onKey(plain);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
  }

  return (
    <Popup title="Join with a shop key" yes="Join" onYes={join} onNo={onNo}>
      <Text style={cards.sub}>Ask the owner for the key. It looks like {showShopKey('K7QMX4TRPD9WH2B3NFVA')}.</Text>
      <TextInput
        accessibilityLabel="Shop key"
        style={cards.field}
        value={typed}
        onChangeText={(text) => {
          setTyped(text);
          setMessage('');
        }}
        autoCapitalize="characters"
        autoCorrect={false}
        autoFocus
        maxLength={30}
      />
      {!!message && <Text style={cards.tag}>{message}</Text>}
    </Popup>
  );
}
