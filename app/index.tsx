// Temporary screen for testing the scanner on the store phone.
import { useAudioPlayer } from 'expo-audio';
import { CameraView, useCameraPermissions, type BarcodeType } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { runSelfTest } from '../src/db/selfTest';
import { createScanFilter } from '../src/logic/scanFilter';

const BARCODE_TYPES: BarcodeType[] = ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128'];

type Item = { code: string; source: string; quantity: string };

export default function ScanTest() {
  const [permission, requestPermission] = useCameraPermissions();
  const [items, setItems] = useState<Item[]>([]);
  const [torch, setTorch] = useState(false);
  const [typed, setTyped] = useState('');
  const beep = useAudioPlayer(require('../assets/beep.wav'));
  const [filter] = useState(createScanFilter);
  const [report, setReport] = useState<string[]>([]);

  function testDatabase() {
    setReport(['Sinusubukan...']);
    runSelfTest().then(setReport, (error) => setReport([`FAIL  ${String(error)}`]));
  }

  function addItem(code: string, source: string) {
    beep.seekTo(0);
    beep.play();
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setItems((list) => [{ code, source, quantity: '1' }, ...list]);
  }

  function submitTyped() {
    const code = typed.trim();
    if (code && filter.fromScanner(code)) addItem(code, 'scanner / type');
    setTyped('');
  }

  function setQuantity(code: string, quantity: string) {
    setItems((list) => list.map((item) => (item.code === code ? { ...item, quantity } : item)));
  }

  function step(item: Item, change: number) {
    setQuantity(item.code, String(Math.max(1, (Number(item.quantity) || 0) + change)));
  }

  function clear() {
    filter.reset();
    setItems([]);
  }

  const header = (
    <View style={styles.header}>
      <Text style={styles.title}>Scan test</Text>

      <Pressable style={styles.button} onPress={testDatabase}>
        <Text style={styles.buttonText}>DB self-test</Text>
      </Pressable>
      {report.map((text) => (
        <Text key={text} style={styles.code}>
          {text}
        </Text>
      ))}

      {permission?.granted ? (
        <CameraView
          style={styles.camera}
          facing="back"
          enableTorch={torch}
          barcodeScannerSettings={{ barcodeTypes: BARCODE_TYPES }}
          onBarcodeScanned={({ data, type }) => {
            if (filter.fromCamera(data, type, Date.now())) addItem(data, type);
          }}
        />
      ) : (
        <Pressable style={styles.button} onPress={requestPermission}>
          <Text style={styles.buttonText}>Payagan ang camera</Text>
        </Pressable>
      )}

      <View style={styles.row}>
        <Pressable style={[styles.button, styles.grow]} onPress={() => setTorch((on) => !on)}>
          <Text style={styles.buttonText}>{torch ? 'Patayin ang ilaw' : 'Ilaw'}</Text>
        </Pressable>
        <Pressable style={[styles.button, styles.grow]} onPress={clear}>
          <Text style={styles.buttonText}>Burahin</Text>
        </Pressable>
      </View>

      <TextInput
        style={styles.input}
        value={typed}
        onChangeText={setTyped}
        onSubmitEditing={submitTyped}
        submitBehavior="submit"
        placeholder="Pindutin dito para sa external scanner"
        autoCorrect={false}
      />

      <Text style={styles.count}>Mga item: {items.length}</Text>
    </View>
  );

  return (
    <SafeAreaView style={styles.screen}>
      <FlatList
        data={items}
        keyExtractor={(item) => item.code}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={header}
        renderItem={({ item }) => (
          <View style={styles.item}>
            <Text style={styles.code}>
              {item.code} ({item.source})
            </Text>
            <View style={styles.row}>
              <Pressable style={[styles.button, styles.stepButton]} onPress={() => step(item, -1)}>
                <Text style={styles.buttonText}>−</Text>
              </Pressable>
              <TextInput
                style={[styles.input, styles.quantity]}
                value={item.quantity}
                keyboardType="number-pad"
                selectTextOnFocus
                maxLength={4}
                onChangeText={(text) => setQuantity(item.code, text.replace(/\D/g, ''))}
                onBlur={() => step(item, 0)}
              />
              <Pressable style={[styles.button, styles.stepButton]} onPress={() => step(item, 1)}>
                <Text style={styles.buttonText}>+</Text>
              </Pressable>
            </View>
          </View>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 16, backgroundColor: '#fff' },
  header: { gap: 12, paddingTop: 16 },
  title: { fontSize: 28, fontWeight: 'bold', color: '#000' },
  camera: { height: 260 },
  row: { flexDirection: 'row', gap: 12 },
  grow: { flex: 1 },
  button: { minHeight: 56, justifyContent: 'center', alignItems: 'center', backgroundColor: '#0b5d1e', borderRadius: 8, paddingVertical: 12 },
  buttonText: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  input: { borderWidth: 2, borderColor: '#000', borderRadius: 8, padding: 12, fontSize: 18, color: '#000' },
  count: { fontSize: 22, fontWeight: 'bold', color: '#000' },
  item: { paddingVertical: 10, gap: 8 },
  code: { fontSize: 20, color: '#000' },
  stepButton: { width: 72 },
  quantity: { width: 96, textAlign: 'center', fontSize: 22 },
});
