/** Who owes what. Tap a name for the history, payments and left money. */
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import type { Store } from '../db/store';
import { formatPeso } from '../logic/money';
import { sortByDebt } from '../logic/utang';
import { cards } from './cards';
import { Label } from './Label';
import { Header, HeaderAction } from './Header';
import { BigButton, Sheet } from './Sheet';
import { SukiSheet } from './SukiSheet';
import { Text, TextInput } from './Text';
import { space } from './theme';

type Person = Awaited<ReturnType<Store['listBalances']>>[number];

/** `refresh` changes whenever the screen should read the data again. */
type Props = {
  store: Store;
  refresh?: number;
  /** Deletes the copies on the phone that still hold an erased name. */
  forgetCopies?: () => void | Promise<void>;
};

export function UtangScreen({ store, refresh = 0, forgetCopies }: Props) {
  const [people, setPeople] = useState<Person[]>();
  const [by, setBy] = useState<'biggest' | 'oldest'>('biggest');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');

  const say = (error: unknown) => setMessage(error instanceof Error ? error.message : String(error));
  const read = () => store.listBalances().then(setPeople, say);
  useEffect(() => {
    read();
  }, [store, refresh]);

  async function erased() {
    setOpen(null);
    await read();
    try {
      await forgetCopies?.();
      setMessage('Erased. Delete old backup files you saved or shared: they still have the name.');
    } catch (error) {
      setMessage(`Erased, but old copies on this phone were not deleted: ${String(error)}`);
    }
  }

  async function add() {
    try {
      const wanted = name.trim().toLowerCase();
      // A name already listed is opened, so one person does not get two lists.
      const found = people?.find((p) => p.name.toLowerCase() === wanted);
      const id = found?.id ?? (await store.addSuki(name));
      await read();
      setAdding(false);
      setName('');
      setOpen(id);
    } catch (error) {
      say(error);
    }
  }

  const wanted = search.trim().toLowerCase();
  const shown = sortByDebt(people ?? [], by).filter((p) => p.name.toLowerCase().includes(wanted));
  const owed = (people ?? []).reduce((sum, p) => sum + p.owedCentavos, 0);
  const left = (people ?? []).reduce((sum, p) => sum + p.leftCentavos, 0);

  return (
    <View style={styles.screen}>
      <Header title="Utang">
        <HeaderAction icon="person-add-outline" label="Add customer" onPress={() => setAdding(true)} />
      </Header>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={[cards.card, cards.hero]}>
          <Text style={cards.sub}>Total utang</Text>
          <Text style={cards.money}>{formatPeso(owed)}</Text>
          {left > 0 && <Text style={cards.sub}>Left money you are keeping {formatPeso(left)}</Text>}
        </View>
        <TextInput style={cards.field} value={search} onChangeText={setSearch} placeholder="Search name" autoCorrect={false} />
        <View style={styles.pair}>
          <View style={cards.grow}>
            <BigButton plain={by !== 'biggest'} label="Biggest" onPress={() => setBy('biggest')} />
          </View>
          <View style={cards.grow}>
            <BigButton plain={by !== 'oldest'} label="Oldest" onPress={() => setBy('oldest')} />
          </View>
        </View>
        {!!message && <Text style={cards.warning}>{message}</Text>}
        {people?.length === 0 && <Text style={cards.sub}>No customers yet</Text>}
        {shown.length > 0 && (
          <View style={cards.card}>
            {shown.map((p, index) => (
              <Pressable
                key={p.id}
                accessibilityRole="button"
                style={[cards.row, index > 0 && cards.divide]}
                onPress={() => setOpen(p.id)}
              >
                <Text style={[cards.name, cards.grow]}>{p.name}</Text>
                <View style={cards.right}>
                  <Text style={p.owedCentavos > 0 ? cards.name : cards.sub}>
                    {p.owedCentavos > 0 ? formatPeso(p.owedCentavos) : 'No utang'}
                  </Text>
                  {p.leftCentavos > 0 && <Text style={cards.sub}>left {formatPeso(p.leftCentavos)}</Text>}
                </View>
              </Pressable>
            ))}
          </View>
        )}
      </ScrollView>

      {adding && (
        <Sheet title="Add customer" onClose={() => setAdding(false)}>
          <Label text="Customer name" required />
          <TextInput accessibilityLabel="Customer name" style={cards.field} value={name} onChangeText={setName} autoFocus />
          <BigButton label="Save" disabled={!name.trim()} onPress={add} />
          <BigButton plain label="Back" onPress={() => setAdding(false)} />
        </Sheet>
      )}
      {open && people?.some((p) => p.id === open) && (
        <SukiSheet
          store={store}
          person={people.find((p) => p.id === open)!}
          onChanged={read}
          onClose={() => setOpen(null)}
          onErased={erased}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { gap: space.s, paddingBottom: space.xl },
  pair: { flexDirection: 'row', gap: space.s },
});
