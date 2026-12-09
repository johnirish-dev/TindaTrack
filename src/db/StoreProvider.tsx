/**
 * Opens the database once for the whole app. While demo data is loaded the app
 * works on the demo file; otherwise on the real one.
 */
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, StyleSheet, View } from 'react-native';

import { openPhoneStore } from './expo';
import { phoneRandom } from './phoneRandom';
import { RELAY_URL } from './relayConfig';
import { syncNow } from './syncClient';
import { Text } from '../ui/Text';
import { colors } from '../ui/theme';

export const REAL_FILE = 'tindatrack.db';
export const DEMO_FILE = 'demo.db';

type Opened = Awaited<ReturnType<typeof openPhoneStore>> & { isDemo: boolean };

async function openActive(): Promise<Opened> {
  const demo = await openPhoneStore(DEMO_FILE);
  if ((await demo.store.listProducts()).length > 0) return { ...demo, isDemo: true };
  await demo.close();
  return { ...(await openPhoneStore(REAL_FILE)), isDemo: false };
}

type Shared = {
  store: Opened['store'];
  isDemo: boolean;
  /** Goes up when the data is swapped out, so screens know to read again. */
  revision: number;
  /** Goes up when another phone's records arrive, so screens read again without closing. */
  stamp: number;
  dataChanged: () => void;
  /** For loading, clearing or restoring: closes, does the work, reopens. */
  changeData: (work: (current: Opened) => Promise<void>, options?: { keepOpen: boolean }) => Promise<void>;
};

const StoreContext = createContext<Shared | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ opened: Opened; revision: number }>();
  const [error, setError] = useState('');
  const [stamp, setStamp] = useState(0);
  const current = useRef<Opened | null>(null);
  const opening = useRef(false);

  async function reopen() {
    let opened: Opened;
    try {
      opened = await openActive();
    } catch (problem) {
      current.current = null;
      setState(undefined);
      setError(String(problem));
      throw problem;
    }
    current.current = opened;
    setState((before) => ({ opened, revision: (before?.revision ?? 0) + 1 }));
  }

  useEffect(() => {
    if (opening.current) return;
    opening.current = true;
    reopen().catch(() => {});
  }, []);

  async function changeData(work: (opened: Opened) => Promise<void>, { keepOpen } = { keepOpen: false }) {
    const opened = current.current!;
    if (!keepOpen) await opened.close();
    try {
      await work(opened);
    } finally {
      if (keepOpen) await opened.close();
      await reopen();
    }
  }

  const sharedStore = state?.opened.store;
  const sharedDemo = state?.opened.isDemo;
  // Share quietly when the app opens, comes back to the front, and every few minutes.
  // Failures are ignored here: the Sharing section in More shows them when asked.
  useEffect(() => {
    if (!RELAY_URL || !sharedStore || sharedDemo) return;
    const quietly = () =>
      syncNow(sharedStore, { url: RELAY_URL, fetch, random: phoneRandom })
        .then((result) => result.pulled > 0 && setStamp((n) => n + 1))
        .catch(() => {});
    quietly();
    const timer = setInterval(quietly, 5 * 60 * 1000);
    const listener = AppState.addEventListener('change', (next) => next === 'active' && quietly());
    return () => {
      clearInterval(timer);
      listener.remove();
    };
  }, [sharedStore, sharedDemo]);

  if (!state) {
    return (
      <View style={styles.waiting}>
        <Text style={styles.text}>{error ? `Cannot open the data: ${error}` : 'Opening...'}</Text>
      </View>
    );
  }

  const { store, isDemo } = state.opened;
  return <StoreContext.Provider value={{ store, isDemo, revision: state.revision, stamp, dataChanged: () => setStamp((n) => n + 1), changeData }}>{children}</StoreContext.Provider>;
}

export function useStore(): Shared {
  const shared = useContext(StoreContext);
  if (!shared) throw new Error('StoreProvider is missing');
  return shared;
}

const styles = StyleSheet.create({
  waiting: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: colors.paper },
  text: { fontSize: 20, color: colors.ink, textAlign: 'center' },
});
