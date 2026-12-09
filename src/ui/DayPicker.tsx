/** A month of days to tap, with arrows to go to the months before. */
import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { monthCells } from '../logic/dateFilter';
import { Press } from './Press';
import { BigButton, Drawer } from './Sheet';
import { Text } from './Text';
import { colors } from './theme';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

type Props = {
  title?: string;
  /** Today, "2026-12-07": later days cannot be picked. */
  today: string;
  picked?: string | null;
  onPick: (day: string) => void;
  onClose: () => void;
};

export function DayPicker({ title = 'Pick a date', today, picked, onPick, onClose }: Props) {
  const start = (picked ?? today).split('-').map(Number);
  const [year, setYear] = useState(start[0]);
  const [month, setMonth] = useState(start[1]);
  const [thisYear, thisMonth] = today.split('-').map(Number);
  const atEnd = year > thisYear || (year === thisYear && month >= thisMonth);

  function move(by: number) {
    const next = month - 1 + by;
    setYear(year + Math.floor(next / 12));
    setMonth(((next % 12) + 12) % 12 + 1);
  }

  return (
    <Drawer title={title} onClose={onClose}>
      <View style={styles.bar}>
        <Press accessibilityRole="button" accessibilityLabel="Earlier month" style={styles.arrow} onPress={() => move(-1)}>
          <Ionicons name="chevron-back" size={24} color={colors.greenDeep} />
        </Press>
        <Text style={styles.month}>
          {MONTHS[month - 1]} {year}
        </Text>
        <Press
          accessibilityRole="button"
          accessibilityLabel="Later month"
          accessibilityState={{ disabled: atEnd }}
          disabled={atEnd}
          style={[styles.arrow, atEnd && styles.off]}
          onPress={() => move(1)}
        >
          <Ionicons name="chevron-forward" size={24} color={colors.greenDeep} />
        </Press>
      </View>
      <View style={styles.grid}>
        {WEEKDAYS.map((letter, index) => (
          <View key={`w${index}`} style={styles.cell}>
            <Text style={styles.weekday}>{letter}</Text>
          </View>
        ))}
        {monthCells(year, month).map((day, index) => (
          <View key={day ?? `b${index}`} style={styles.cell}>
            {day && (
              <Press
                accessibilityRole="button"
                accessibilityLabel={`${MONTHS[month - 1]} ${Number(day.slice(8))}`}
                accessibilityState={{ selected: day === picked, disabled: day > today }}
                disabled={day > today}
                style={[styles.day, day === picked && styles.chosen, day > today && styles.off]}
                onPress={() => onPick(day)}
              >
                <Text style={[styles.dayText, day === picked && styles.chosenText]}>{Number(day.slice(8))}</Text>
              </Press>
            )}
          </View>
        ))}
      </View>
      <BigButton plain label="Cancel" onPress={onClose} />
    </Drawer>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  arrow: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 24, backgroundColor: colors.tint },
  month: { fontSize: 16, fontWeight: 'bold' },
  off: { opacity: 0.35 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, alignItems: 'center', paddingVertical: 2 },
  weekday: { fontSize: 12, color: colors.muted, fontWeight: 'bold' },
  day: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
  dayText: { fontSize: 16 },
  chosen: { backgroundColor: colors.green },
  chosenText: { color: colors.paper, fontWeight: 'bold' },
});
