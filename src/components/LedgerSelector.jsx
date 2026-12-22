import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../store/ThemeContext';
import useAppStore from '../store/useAppStore';

export default function LedgerSelector({ ledger, onSelect, familyAvailable = true }) {
  const { C, language } = useTheme();
  const locked = useAppStore(state => state.ledgerOperationLocked);
  const family = language === 'gu' ? 'કુટુંબ' : 'Family';
  const personal = language === 'gu' ? 'અંગત' : 'Personal';
  return (
    <View accessibilityRole="tablist" style={[styles.wrap, { backgroundColor: C.bgCard, borderColor: C.border }]}>
      {[
        ['family', family],
        ['personal', personal],
      ].map(([value, label]) => {
        const selected = ledger === value;
        const unavailable = locked || (value === 'family' && !familyAvailable);
        return (
          <Pressable key={value} accessibilityRole="tab" accessibilityState={{ selected, disabled: unavailable }}
            disabled={unavailable || selected} onPress={() => onSelect(value)}
            style={[styles.option, selected && { backgroundColor: C.primaryDim }, unavailable && styles.disabled]}>
            <Text style={{ color: selected ? C.primary : C.textSecondary, fontWeight: selected ? '700' : '500' }}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', borderWidth: 1, borderRadius: 18, padding: 3 },
  option: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 15, paddingHorizontal: 14 },
  disabled: { opacity: 0.55 },
});
