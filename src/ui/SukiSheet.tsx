/** One customer: balances, money in and out, history and undo. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { WRITE_OFF_NOTE, type Store } from '../db/store';
import { DATE_FILTERS, inDateFilter, type DateFilter } from '../logic/dateFilter';
import { formatPeso, parsePeso } from '../logic/money';
import { pesoText } from '../logic/productForm';
import { manilaDay } from '../logic/time';
import { cards } from './cards';
import { DayPicker } from './DayPicker';
import { Label } from './Label';
import { confirm } from './confirm';
import { Popup } from './Popup';
import { UndoReason, UndoSale } from './RecentSales';
import { Select } from './Select';
import { BigButton, Sheet } from './Sheet';
import { Text, TextInput } from './Text';
import { space } from './theme';

type Person = Awaited<ReturnType<Store['listBalances']>>[number];
type Entry = Awaited<ReturnType<Store['sukiHistory']>>[number];
type Action = 'pay' | 'lend' | 'old' | 'leave' | 'take' | 'use' | 'rename';

function title(entry: Entry): string {
  if (entry.type === 'charge') return entry.saleId ? 'Utang' : entry.via === 'lent' ? 'Cash' : 'Old utang';
  if (entry.type === 'payment') return entry.note === WRITE_OFF_NOTE ? 'Marked as paid' : entry.via === 'gcash' ? 'Paid by GCash' : 'Paid';
  return entry.type === 'deposit' ? 'Left money' : 'Took left money';
}

type Props = {
  store: Store;
  person: Person;
  onChanged: () => Promise<unknown>;
  onClose: () => void;
  onErased: () => void;
};

export function SukiSheet({ store, person, onChanged, onClose, onErased }: Props) {
  const [history, setHistory] = useState<Entry[]>();
  const [action, setAction] = useState<Action | null>(null);
  const [undoing, setUndoing] = useState<Entry | null>(null);
  const [message, setMessage] = useState('');
  const [filter, setFilter] = useState<DateFilter>('all');
  const [picked, setPicked] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  /** The day whose utang is being paid, and how. */
  const [payingDay, setPayingDay] = useState<string | null>(null);
  const [byGcash, setByGcash] = useState(false);
  const say = (error: unknown) => setMessage(error instanceof Error ? error.message : String(error));

  const read = () => store.sukiHistory(person.id).then(setHistory);
  useEffect(() => {
    read();
  }, [store, person.id]);

  async function done() {
    await onChanged();
    await read();
    setAction(null);
    setUndoing(null);
  }

  if (undoing?.saleId) {
    return <UndoSale store={store} saleId={undoing.saleId} onDone={done} onClose={() => setUndoing(null)} />;
  }
  if (undoing) {
    return (
      <UndoReason
        title="Why undo this entry?"
        keepLabel="Keep it"
        reasons={['Wrong amount', 'Wrong customer']}
        run={(reason) => store.undoUtang(undoing.id, reason)}
        onDone={done}
        onClose={() => setUndoing(null)}
      />
    );
  }
  if (action) return <ActionSheet store={store} person={person} action={action} onDone={done} onClose={() => setAction(null)} />;

  async function markPaid() {
    const ok = await confirm(
      'Mark as paid?',
      `Use this only if you will not collect ${formatPeso(person.owedCentavos)}. It is not counted as money received.`,
      'Mark as paid',
      true,
    );
    if (ok) await store.markPaid(person.id).then(done, say);
  }

  async function erase() {
    setMessage('');
    if (person.owedCentavos || person.leftCentavos) {
      return setMessage('Settle first: they must owe nothing and have no left money.');
    }
    const ok = await confirm(
      `Erase ${person.name}?`,
      'Their name and notes are removed. The amounts stay. The "Undo a restore" copies on this phone are deleted too. This cannot be undone.',
      'Erase',
      true,
    );
    if (ok) await store.eraseSuki(person.id).then(onErased, say);
  }

  async function payDay() {
    if (!payingDay) return;
    await store.payUtangDay(person.id, payingDay, byGcash ? 'gcash' : undefined).then(
      () => {
        setPayingDay(null);
        setByGcash(false);
        return done();
      },
      (error) => {
        setPayingDay(null);
        say(error);
      },
    );
  }

  const owed = person.owedCentavos;
  const left = person.leftCentavos;
  const keep = inDateFilter(filter, manilaDay(Date.now()), picked);
  const shown = (history ?? []).filter((entry) => keep(manilaDay(entry.at)));
  /** What is unpaid from each day's utang, and the one row that gets that day's Pay button. */
  const unpaidOn = new Map<string, number>();
  const payRow = new Map<string, string>();
  for (const entry of history ?? []) {
    if (entry.type !== 'charge' || entry.undoneReason !== null || !entry.unpaidCentavos) continue;
    const day = manilaDay(entry.at);
    unpaidOn.set(day, (unpaidOn.get(day) ?? 0) + entry.unpaidCentavos);
  }
  for (const entry of shown) {
    const day = manilaDay(entry.at);
    if (unpaidOn.has(day) && !payRow.has(day) && entry.type === 'charge' && entry.undoneReason === null && entry.unpaidCentavos) {
      payRow.set(day, entry.id);
    }
  }
  const filterLabel = filter === 'day' && picked ? picked : filter;
  return (
    <Sheet title={person.name} onClose={onClose}>
      <View style={[cards.card, cards.hero]}>
        <Text style={cards.sub}>Owes</Text>
        <Text accessibilityLabel={`Owes ${formatPeso(owed)}`} style={cards.money}>
          {formatPeso(owed)}
        </Text>
        <Text style={cards.sub}>Left money {formatPeso(left)}</Text>
      </View>
      <View style={styles.grid}>
        {half(<BigButton label="Pay any amount" onPress={() => setAction('pay')} />)}
        {half(<BigButton label="Lend cash" onPress={() => setAction('lend')} />)}
      </View>
      {owed > 0 && left > 0 && <BigButton plain label="Use left money to pay" onPress={() => setAction('use')} />}
      <View style={styles.grid}>
        {half(<BigButton plain label="Leave money" onPress={() => setAction('leave')} />)}
        {left > 0 && half(<BigButton plain label="Take left money" onPress={() => setAction('take')} />)}
        {half(<BigButton plain label="Add old utang" onPress={() => setAction('old')} />)}
        {owed > 0 && half(<BigButton plain label="Mark as paid" onPress={markPaid} />)}
      </View>
      <BigButton plain label="Back" onPress={onClose} />

      <Text style={cards.heading}>History</Text>
      {!!history?.length && (
        <Select
          label="Show history for"
          value={filterLabel}
          options={DATE_FILTERS.map((option) => ({ value: option.value as string, label: option.label }))}
          onChange={(next) => {
            setFilter(next as DateFilter);
            if (next === 'day') setPicking(true);
          }}
        />
      )}
      {history?.length === 0 && <Text style={cards.sub}>Nothing yet</Text>}
      {!!history?.length && shown.length === 0 && <Text style={cards.sub}>Nothing on these dates</Text>}
      {shown.length > 0 && (
        <View style={cards.card}>
          {shown.map((entry, index) => {
            const day = manilaDay(entry.at);
            return (
              <View key={entry.id} style={[cards.row, index > 0 && cards.divide]}>
                <View style={cards.grow}>
                  <Text style={cards.name}>
                    {title(entry)} {formatPeso(entry.amountCentavos)}
                  </Text>
                  <Text style={cards.sub}>{day}</Text>
                  {!!entry.items && <Text style={cards.sub}>{entry.items}</Text>}
                  {!!entry.note && entry.note !== WRITE_OFF_NOTE && <Text style={cards.sub}>{entry.note}</Text>}
                  {!!entry.forDay && <Text style={cards.sub}>For the utang of {entry.forDay}</Text>}
                  {entry.type === 'charge' && entry.undoneReason === null && entry.unpaidCentavos !== null && (
                    <Text style={cards.sub}>
                      {entry.unpaidCentavos === 0
                        ? 'Paid'
                        : entry.unpaidCentavos === entry.amountCentavos
                          ? 'Not paid'
                          : `${formatPeso(entry.unpaidCentavos)} not paid`}
                    </Text>
                  )}
                  {entry.undoneReason !== null && <Text style={cards.tag}>Undone: {entry.undoneReason}</Text>}
                </View>
                <View style={styles.side}>
                  {payRow.get(day) === entry.id && (
                    <BigButton label={`Pay ${formatPeso(unpaidOn.get(day) ?? 0)}`} onPress={() => setPayingDay(day)} />
                  )}
                  {entry.undoneReason === null && <BigButton plain label="Undo" onPress={() => setUndoing(entry)} />}
                </View>
              </View>
            );
          })}
        </View>
      )}
      {picking && (
        <DayPicker
          today={manilaDay(Date.now())}
          picked={picked}
          onPick={(day) => {
            setPicked(day);
            setPicking(false);
          }}
          onClose={() => {
            setPicking(false);
            if (!picked) setFilter('all');
          }}
        />
      )}
      {payingDay !== null && (
        <Popup title={`Pay the utang of ${payingDay}`} yes="Pay" onYes={payDay} onNo={() => setPayingDay(null)}>
          <Text accessibilityLabel={`Total ${formatPeso(unpaidOn.get(payingDay) ?? 0)}`} style={styles.total}>
            {formatPeso(unpaidOn.get(payingDay) ?? 0)}
          </Text>
          <View style={styles.grid}>
            {half(<BigButton plain={byGcash} label="Cash" onPress={() => setByGcash(false)} />)}
            {half(<BigButton plain={!byGcash} label="GCash" onPress={() => setByGcash(true)} />)}
          </View>
        </Popup>
      )}
      {!!message && <Text style={cards.warning}>{message}</Text>}
      <View style={styles.grid}>
        {half(<BigButton plain label="Change name" onPress={() => setAction('rename')} />)}
        {half(<BigButton plain label="Erase customer" onPress={erase} />)}
      </View>
    </Sheet>
  );
}

/** Two buttons to a row. */
const half = (button: ReactNode) => <View style={styles.half}>{button}</View>;

const TITLES: Record<Action, string> = {
  pay: 'Payment',
  lend: 'Lend cash',
  old: 'Add old utang',
  leave: 'Leave money',
  take: 'Take left money',
  use: 'Use left money to pay',
  rename: 'Change name',
};

function ActionSheet(props: { store: Store; person: Person; action: Action; onDone: () => Promise<void>; onClose: () => void }) {
  const { store, person, action } = props;
  const [text, setText] = useState(action === 'rename' ? person.name : '');
  const [note, setNote] = useState('');
  const [message, setMessage] = useState('');
  const [gcash, setGcash] = useState(false);
  const saving = useRef(false);

  const amount = parsePeso(text);
  const extra = action === 'pay' && amount ? amount - person.owedCentavos : 0;
  /** The most that one tap can fill in. */
  const all =
    action === 'pay'
      ? person.owedCentavos
      : action === 'take'
        ? person.leftCentavos
        : action === 'use'
          ? Math.min(person.owedCentavos, person.leftCentavos)
          : 0;
  const takesNote = action === 'lend' || action === 'old' || action === 'leave' || action === 'take';

  async function save() {
    if (saving.current) return;
    saving.current = true;
    try {
      const said = note.trim() || undefined;
      if (action === 'rename') await store.renameSuki(person.id, text);
      else {
        if (!amount) throw new Error('Type an amount');
        if (action === 'pay') await store.payUtang(person.id, amount, gcash ? 'gcash' : undefined);
        else if (action === 'lend') await store.lendCash(person.id, amount, said);
        else if (action === 'old') await store.addOldUtang(person.id, amount, said);
        else if (action === 'leave') await store.leaveMoney(person.id, amount, said);
        else if (action === 'take') await store.takeMoney(person.id, amount, said);
        else await store.useLeftMoneyForUtang(person.id, amount);
      }
      await props.onDone();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
      saving.current = false;
    }
  }

  return (
    <Sheet title={`${TITLES[action]}: ${person.name}`} onClose={props.onClose}>
      <Label text={action === 'rename' ? 'New name' : 'Amount'} required />
      <TextInput
        accessibilityLabel={action === 'rename' ? 'New name' : 'Amount'}
        style={cards.field}
        value={text}
        onChangeText={(next) => {
          setText(next);
          setMessage('');
        }}
        keyboardType={action === 'rename' ? 'default' : 'decimal-pad'}
      />
      {all > 0 && <BigButton plain label={`All ${formatPeso(all)}`} onPress={() => setText(pesoText(all))} />}
      {action === 'pay' && (
        <View style={styles.grid}>
          {half(<BigButton plain={gcash} label="Cash" onPress={() => setGcash(false)} />)}
          {half(<BigButton plain={!gcash} label="GCash" onPress={() => setGcash(true)} />)}
        </View>
      )}
      {action === 'lend' && <Text style={cards.sub}>Adds to their utang. Not a sale, no profit.</Text>}
      {extra > 0 && <Text style={cards.name}>{formatPeso(extra)} will be kept as left money</Text>}
      {takesNote && (
        <TextInput
          accessibilityLabel="Note"
          placeholder="Note (optional)"
          style={cards.field}
          value={note}
          onChangeText={setNote}
        />
      )}
      {!!message && <Text style={cards.warning}>{message}</Text>}
      <BigButton label="Save" onPress={save} />
      <BigButton plain label="Back" onPress={props.onClose} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  half: { width: '48.7%', flexGrow: 1 },
  side: { gap: space.xs, alignItems: 'stretch' },
  total: { fontSize: 30, fontWeight: '800', textAlign: 'center' },
});
