/** Who owes what. Tap a name for the history, payments and left money. */
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import type { Store } from '../db/store';
import { formatPeso } from '../logic/money';
import { sortByDebt } from '../logic/utang';
import { BigButton, Sheet } from './Sheet';
import { SukiSheet } from './SukiSheet';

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
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.total}>Total utang {formatPeso(owed)}</Text>
        {left > 0 && <Text style={styles.detail}>Left money you are keeping {formatPeso(left)}</Text>}
        <BigButton label="+ Add customer" onPress={() => setAdding(true)} />
        <TextInput
          style={styles.input}
          value={search}
          onChangeText={setSearch}
          placeholder="Search name"
          placeholderTextColor="#555"
          autoCorrect={false}
        />
        <View style={styles.pair}>
          <View style={styles.half}>
            <BigButton plain={by !== 'biggest'} label="Biggest" onPress={() => setBy('biggest')} />
          </View>
          <View style={styles.half}>
            <BigButton plain={by !== 'oldest'} label="Oldest" onPress={() => setBy('oldest')} />
          </View>
        </View>
        {!!message && <Text style={styles.warning}>{message}</Text>}
        {people?.length === 0 && <Text style={styles.detail}>No customers yet</Text>}
        {shown.map((p) => (
          <Pressable key={p.id} accessibilityRole="button" style={styles.row} onPress={() => setOpen(p.id)}>
            <Text style={[styles.name, styles.half]}>{p.name}</Text>
            <View style={styles.right}>
              <Text style={styles.name}>{p.owedCentavos > 0 ? formatPeso(p.owedCentavos) : 'No utang'}</Text>
              {p.leftCentavos > 0 && <Text style={styles.detail}>left {formatPeso(p.leftCentavos)}</Text>}
            </View>
          </Pressable>
        ))}
      </ScrollView>

      {adding && (
        <Sheet title="Add customer" onClose={() => setAdding(false)}>
          <TextInput accessibilityLabel="Customer name" style={styles.input} value={name} onChangeText={setName} autoFocus />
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
  content: { gap: 10, paddingBottom: 32 },
  total: { fontSize: 26, fontWeight: 'bold', color: '#000' },
  input: { borderWidth: 2, borderColor: '#000', borderRadius: 8, padding: 12, fontSize: 19, color: '#000' },
  pair: { flexDirection: 'row', gap: 8 },
  half: { flex: 1 },
  row: { flexDirection: 'row', gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderColor: '#bbb' },
  right: { alignItems: 'flex-end' },
  name: { fontSize: 20, fontWeight: 'bold', color: '#000' },
  detail: { fontSize: 16, color: '#333' },
  warning: { fontSize: 18, fontWeight: 'bold', color: '#b00020' },
});
