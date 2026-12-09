/** Correct the stock of one product to what is really there. */
import { useRef, useState } from 'react';

import type { Store } from '../db/store';
import { parseQty } from '../logic/productForm';
import { formatStock } from '../logic/quantity';
import { cards } from './cards';
import { Label } from './Label';
import { BigButton, Drawer } from './Sheet';
import { Text, TextInput } from './Text';

type Props = {
  store: Store;
  product: { id: string; name: string; baseUnit: 'piece' | 'gram'; stock: number };
  onSaved: () => void;
  onClose: () => void;
};

export function CountDrawer({ store, product, onSaved, onClose }: Props) {
  const [seen, setSeen] = useState('');
  const [message, setMessage] = useState('');
  const saving = useRef(false);
  const question = product.baseUnit === 'gram' ? 'How many kilos do you see?' : 'How many pieces do you see?';

  async function save() {
    const qty = parseQty(seen, product.baseUnit);
    if (qty === null) return setMessage('Type what you see');
    if (saving.current) return;
    saving.current = true;
    try {
      await store.recordCount(product.id, qty, 'Counted');
      onSaved();
    } catch (error) {
      saving.current = false;
      setMessage(error instanceof Error ? error.message : String(error));
    }
  }

  return (
    <Drawer title={product.name} onClose={onClose}>
      <Text style={cards.sub}>
        {product.stock < 0 ? 'The app is not sure how many are left.' : `The app shows ${formatStock(product.stock, product.baseUnit)}.`}
      </Text>
      <Label text={question} required />
      <TextInput accessibilityLabel={question} style={cards.field} value={seen} onChangeText={setSeen} keyboardType="decimal-pad" autoFocus />
      {!!message && <Text style={cards.tag}>{message}</Text>}
      <BigButton label="Save count" onPress={save} />
      <BigButton plain label="Cancel" onPress={onClose} />
    </Drawer>
  );
}
