/** A full-screen camera that reads barcodes and hands them back. */
import { useAudioPlayer } from 'expo-audio';
import { CameraView, useCameraPermissions, type BarcodeType } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { useRef, useState, type ReactNode } from 'react';
import { Linking, Modal, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { createScanFilter } from '../logic/scanFilter';
import { Text } from './Text';
import { colors, height, radius } from './theme';

const BARCODE_TYPES: BarcodeType[] = ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128'];

type Props = {
  onScanned: (code: string) => void;
  onClose: () => void;
  /** Keeps reading until closed; each barcode still counts once. */
  many?: boolean;
  /** What happened to the last scan. */
  status?: string;
  children?: ReactNode;
  /** Shown above the camera, where the keyboard cannot cover it. */
  above?: ReactNode;
};

/** Mount it only while scanning, so the camera is off the rest of the time. */
export function BarcodeScanner({ onScanned, onClose, many, status, children, above }: Props) {
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [filter] = useState(createScanFilter);
  const beep = useAudioPlayer(require('../../assets/beep.wav'));

  /** Two barcodes in view must not both be handed back. */
  const done = useRef(false);

  function read(data: string, type: string) {
    if (done.current || !filter.fromCamera(data, type, Date.now())) return;
    done.current = !many;
    beep.seekTo(0);
    beep.play();
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    onScanned(data);
  }

  const button = (label: string, onPress: () => void) => (
    <Pressable accessibilityRole="button" style={styles.button} onPress={onPress}>
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.screen}>
        <Text style={styles.title}>Point the camera at the barcode</Text>
        {above}
        {permission?.granted ? (
          <CameraView
            style={styles.camera}
            facing="back"
            enableTorch={torch}
            barcodeScannerSettings={{ barcodeTypes: BARCODE_TYPES }}
            onBarcodeScanned={({ data, type }) => read(data, type)}
          />
        ) : (
          <View style={styles.camera}>
            {permission?.canAskAgain === false ? (
              // Android stops asking after two refusals; only Settings can undo that.
              <>
                <Text style={styles.title}>The camera is turned off for this app.</Text>
                {button('Open settings', () => Linking.openSettings())}
              </>
            ) : (
              button('Allow camera', requestPermission)
            )}
          </View>
        )}
        {!!status && <Text style={styles.title}>{status}</Text>}
        {children}
        {button(torch ? 'Light off' : 'Light on', () => setTorch((on) => !on))}
        {button(many ? 'Done' : 'Close', onClose)}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16, gap: 12, backgroundColor: colors.background },
  title: { fontSize: 16, fontWeight: 'bold', color: colors.ink },
  camera: { flex: 1, justifyContent: 'center' },
  button: { minHeight: height.main, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.green, borderRadius: radius.s },
  buttonText: { color: colors.paper, fontSize: 16, fontWeight: 'bold' },
});
