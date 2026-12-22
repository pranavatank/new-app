import React, { useState } from 'react';
import { Keyboard, Pressable, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';
import { Layout, scaleTheme } from '../constants/theme';
import { useTheme } from '../store/ThemeContext';
import { formatLedgerDate } from '../utils/dateUtils';
import CalendarPicker from './CalendarPicker';

export default function DateField({ label, value, onChange, style }) {
  const { C, scale } = useTheme();
  const { i18n } = useTranslation();
  const { Spacing, Typography } = scaleTheme(scale);
  const [open, setOpen] = useState(false);
  const formatted = formatLedgerDate(value, i18n.language, { day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <View style={style}>
      <Text style={{ color: C.textSecondary, fontSize: Typography.sizes.base, fontWeight: Typography.weights.bold }}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label + ', ' + formatted}
        onPress={() => { Keyboard.dismiss(); setOpen(true); }}
        style={({ pressed }) => ({
          minHeight: Layout.fieldHeight + 2, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
          paddingHorizontal: Spacing.xs, paddingVertical: Spacing.sm,
          borderBottomWidth: 2, borderBottomColor: pressed ? C.primary : C.fieldBorder,
          backgroundColor: pressed ? C.bgInput : C.transparent,
        })}
      >
        <Ionicons name="calendar-outline" size={20} color={C.primary} />
        <Text style={{ flex: 1, color: C.textPrimary, fontSize: Typography.sizes.md, fontWeight: Typography.weights.medium }}>{formatted}</Text>
        <Ionicons name="chevron-down" size={16} color={C.textSecondary} />
      </Pressable>
      {open && <CalendarPicker visible selected={value} onSelect={onChange} onClose={() => setOpen(false)} />}
    </View>
  );
}
