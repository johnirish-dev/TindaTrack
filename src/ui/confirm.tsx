/** A yes/no question. Closing it counts as no. */
import { useEffect, useState } from 'react';
import { Alert, StyleSheet } from 'react-native';

import { Popup } from './Popup';
import { Text } from './Text';
import { colors } from './theme';

type Question = { title: string; message: string; yes: string; danger?: boolean; answer: (ok: boolean) => void };

let show: ((question: Question) => void) | null = null;

export function confirm(title: string, message: string, yes: string, danger = false): Promise<boolean> {
  return new Promise((resolve) => {
    if (show) return show({ title, message, yes, danger, answer: resolve });
    // Without the app's own pop-up on screen, the phone's box still asks.
    Alert.alert(
      title,
      message,
      [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
        { text: yes, onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

/** Placed once, above every screen. */
export function ConfirmHost() {
  const [question, setQuestion] = useState<Question | null>(null);
  useEffect(() => {
    show = setQuestion;
    return () => {
      show = null;
    };
  }, []);
  if (!question) return null;
  const answer = (ok: boolean) => {
    setQuestion(null);
    question.answer(ok);
  };
  return (
    <Popup title={question.title} yes={question.yes} danger={question.danger} onYes={() => answer(true)} onNo={() => answer(false)}>
      <Text style={styles.message}>{question.message}</Text>
    </Popup>
  );
}

const styles = StyleSheet.create({
  message: { fontSize: 14, color: colors.muted, textAlign: 'center' },
});
