import React, { useReducer } from 'react';
import { Alert, Text, View } from 'react-native';
import { Button, Card, Sheet } from './common';
import { scaleTheme } from '../constants/theme';
import { useTheme } from '../store/ThemeContext';
import { chooseLedgerSyncConflict, getLedgerSyncConflicts } from '../services/ledgerSync';

const copy = {
  en: {
    title: 'Review sync changes', family: 'Family', personal: 'Personal',
    local: 'This phone', remote: 'Shared copy', deleted: 'Deleted', updated: 'Updated',
    keepLocal: 'Keep this phone’s version', keepRemote: 'Use the shared version', done: 'All changes reviewed.',
    failed: 'Could not apply this choice.', invalid: 'Edit this record on the phone before trying again.',
  },
  gu: {
    title: 'સિંકના ફેરફારો જુઓ', family: 'કુટુંબ', personal: 'અંગત',
    local: 'આ ફોન', remote: 'શેર કરેલી નકલ', deleted: 'કાઢી નાખ્યું', updated: 'સુધાર્યું',
    keepLocal: 'આ ફોનની નકલ રાખો', keepRemote: 'શેર કરેલી નકલ વાપરો', done: 'બધા ફેરફારો તપાસ્યા.',
    failed: 'આ પસંદગી લાગુ થઈ શકી નથી.', invalid: 'ફરી પ્રયાસ કરતાં પહેલાં આ ફોનમાં નોંધ સુધારો.',
  },
};

const names = {
  categories: 'Category', places: 'Place', days: 'Day', category_items: 'Category item',
  day_places: 'Place visit', expenses: 'Expense', notes: 'Note', vehicle_records: 'Vehicle record',
  recurring_expenses: 'Recurring rule', ledger_movements: 'Cash movement', purchases: 'Purchase',
  ledger_settings: 'Ledger setting',
};

function summary(record, L) {
  if (record?.deleted) return L.deleted;
  const data = record?.data ?? {};
  const headline = data.name || data.text || data.note || data.date || data.next_due_date || data.key;
  const amount = typeof data.amount === 'number' ? '₹' + data.amount.toFixed(2) : null;
  return [headline, amount].filter(Boolean).join(' · ') || L.updated;
}

export default function SyncConflictSheet({ ledgers, onClose }) {
  const { C, language, scale } = useTheme();
  const { Typography, Spacing } = scaleTheme(scale);
  const L = copy[language] ?? copy.en;
  const [, refresh] = useReducer(number => number + 1, 0);
  const entries = ledgers.flatMap(ledger => getLedgerSyncConflicts(ledger).map(entry => ({ ledger, ...entry })));
  const resolve = (entry, choice) => {
    try {
      chooseLedgerSyncConflict(entry.ledger, entry.syncId, choice);
      refresh();
    } catch {
      Alert.alert(L.title, L.failed);
    }
  };
  return (
    <Sheet visible title={L.title} onClose={onClose}>
      <View style={{ gap: Spacing.md }}>
        {!entries.length && <Text style={{ color: C.textSecondary }}>{L.done}</Text>}
        {entries.map(entry => (
          <Card key={entry.ledger + entry.syncId} style={{ gap: Spacing.sm }}>
            <Text style={{ color: C.textPrimary, fontWeight: Typography.weights.bold }}>
              {L[entry.ledger]} · {names[entry.remote?.table_name ?? entry.local?.table_name]}
            </Text>
            <Text style={{ color: C.textSecondary }} numberOfLines={3}>{L.local} · {summary(entry.local, L)}</Text>
            {entry.remote
              ? <Text style={{ color: C.textSecondary }} numberOfLines={3}>{L.remote} · {summary(entry.remote, L)}</Text>
              : <Text style={{ color: C.expense }}>{L.invalid}</Text>}
            <Button label={L.keepLocal} onPress={() => resolve(entry, 'local')} variant="secondary" />
            {entry.remote && <Button label={L.keepRemote} onPress={() => resolve(entry, 'remote')} variant="ghost" />}
          </Card>
        ))}
      </View>
    </Sheet>
  );
}
