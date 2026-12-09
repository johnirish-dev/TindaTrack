/** First-run slides, then the owner's name. Swipe or use Back and Next. */
import { useRef, useState, type ComponentRef } from 'react';
import { Image, KeyboardAvoidingView, ScrollView, StyleSheet, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BigButton } from './Sheet';
import { KeyEntry } from './KeyEntry';
import { Label } from './Label';
import { Press } from './Press';
import { Text, TextInput } from './Text';
import { colors, space } from './theme';

/** The soft cream of the supplied pictures. */
const CREAM = '#fbf8f2';

const SLIDES = [
  { art: require('../../assets/intro-sell.png'), title: 'Sell fast', text: 'Tap an item or scan it, check the list, then take the money.' },
  { art: require('../../assets/intro-earn.png'), title: 'Know what you earn', text: 'See sales and profit for today, last month or last year.' },
  { art: require('../../assets/intro-utang.png'), title: 'Never lose an utang', text: 'Each name, each item, and what has been paid.' },
];
const LAST = SLIDES.length;
const DOT = 8;
const GAP = 16;

export function Intro({ onDone }: { onDone: (name: string, shopKey?: string) => void | Promise<void> }) {
  const { width } = useWindowDimensions();
  const still = useReducedMotion();
  const pager = useRef<ComponentRef<typeof ScrollView>>(null);
  const [page, setPage] = useState(0);
  const [name, setName] = useState('');
  const [shopKey, setShopKey] = useState<string>();
  const [asking, setAsking] = useState(false);
  const saving = useRef(false);

  function go(next: number) {
    const to = Math.min(LAST, Math.max(0, next));
    setPage(to);
    pager.current?.scrollTo({ x: to * width, animated: !still });
  }

  function settled(event: NativeSyntheticEvent<NativeScrollEvent>) {
    setPage(Math.round(event.nativeEvent.contentOffset.x / width));
  }

  async function start() {
    if (!name.trim() || saving.current) return;
    saving.current = true;
    try {
      await onDone(name.trim(), shopKey);
    } finally {
      saving.current = false;
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <ScrollView
          ref={pager}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          onMomentumScrollEnd={settled}
          style={styles.fill}
        >
          {SLIDES.map((slide) => (
            <View key={slide.title} style={[styles.slide, { width }]}>
              <Image source={slide.art} style={styles.art} resizeMode="contain" accessibilityIgnoresInvertColors />
              <Text style={styles.title}>{slide.title}</Text>
              <Text style={styles.text}>{slide.text}</Text>
            </View>
          ))}
          <View style={[styles.slide, { width }]}>
            <Image source={require('../../assets/intro-logo.png')} style={styles.mark} resizeMode="contain" accessibilityIgnoresInvertColors />
            <Image source={require('../../assets/intro-word.png')} style={styles.word} resizeMode="contain" accessibilityLabel="TindaTrack" />
            <Text style={styles.title}>Welcome</Text>
            <View style={styles.field}>
              <Label text="Your name" required />
              <TextInput
                accessibilityLabel="Your name"
                style={styles.input}
                value={name}
                onChangeText={setName}
                maxLength={30}
                autoCorrect={false}
                returnKeyType="done"
                onSubmitEditing={start}
              />
            </View>
            <Press accessibilityRole="button" style={styles.skipButton} onPress={() => setAsking(true)}>
              <Text style={styles.skipText}>{shopKey ? 'Shop key added. Change it' : 'Have a shop key? Join the shop'}</Text>
            </Press>
          </View>
        </ScrollView>

        <View style={styles.foot}>
          <View style={styles.dots}>
            {[0, 1, 2, 3].map((i) => (
              <View key={i} style={styles.dot} />
            ))}
            <Animated.View
              style={[
                styles.here,
                {
                  transform: [{ translateX: page * (DOT + GAP) }],
                  transitionProperty: 'transform',
                  transitionDuration: still ? 0 : 220,
                  transitionTimingFunction: 'ease-out',
                },
              ]}
            />
          </View>
          <View style={styles.buttons}>
            {page > 0 && (
              <View style={styles.back}>
                <BigButton plain label="Back" onPress={() => go(page - 1)} />
              </View>
            )}
            <View style={styles.next}>
              {page < LAST ? (
                <BigButton label="Next" onPress={() => go(page + 1)} />
              ) : (
                <BigButton label="Start" disabled={!name.trim()} onPress={start} />
              )}
            </View>
          </View>
          {/* Keeps the buttons from jumping when Skip is not shown. */}
          <View style={styles.skip}>
            {page < LAST && (
              <Press accessibilityRole="button" style={styles.skipButton} onPress={() => go(LAST)}>
                <Text style={styles.skipText}>Skip</Text>
              </Press>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
      {asking && (
        <KeyEntry
          onNo={() => setAsking(false)}
          onKey={(plain) => {
            setShopKey(plain);
            setAsking(false);
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: CREAM },
  fill: { flex: 1 },
  slide: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.m, paddingHorizontal: space.xl },
  art: { width: 240, height: 260 },
  mark: { width: 120, height: 121 },
  word: { width: 260, height: 40 },
  title: { fontSize: 22, lineHeight: 28, fontWeight: 'bold', color: colors.ink, textAlign: 'center' },
  text: { fontSize: 16, lineHeight: 24, color: colors.muted, textAlign: 'center' },
  field: { alignSelf: 'stretch', gap: 4 },
  input: { minHeight: 48, borderWidth: 1, borderColor: colors.field, backgroundColor: colors.paper, borderRadius: 12, paddingHorizontal: space.m, fontSize: 16 },
  foot: { padding: space.l, gap: space.m },
  dots: { flexDirection: 'row', gap: GAP, alignSelf: 'center', height: DOT },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: colors.line },
  here: { position: 'absolute', left: 0, top: 0, width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: colors.green },
  buttons: { flexDirection: 'row', gap: space.s },
  back: { flex: 1 },
  next: { flex: 2 },
  skip: { height: 48, alignItems: 'center', justifyContent: 'center' },
  skipButton: { minHeight: 48, minWidth: 96, alignItems: 'center', justifyContent: 'center' },
  skipText: { fontSize: 16, fontWeight: 'bold', color: colors.muted },
});
