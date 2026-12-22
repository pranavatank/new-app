import React, { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Layout, scaleTheme } from '../constants/theme';
import { useTheme } from '../store/ThemeContext';
import useAppStore from '../store/useAppStore';
import { useTranslation } from 'react-i18next';
import IconButton from './common/IconButton';
import Card from './common/Card';
import CalendarPicker from './CalendarPicker';

const toDStr = (d) =>
  `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;

const parseD = (s) => { const [y,m,d] = s.split('-').map(Number); return new Date(y,m-1,d); };

export default function DayNavigator({ style }) {
  const { C, scale } = useTheme();
  const { Typography, Spacing, Radius } = scaleTheme(scale);
  const { t, i18n } = useTranslation();
  const [calOpen, setCalOpen] = useState(false);
  const { selectedDate, goToPrevDay, goToNextDay, setSelectedDate } = useAppStore();
  const lastClickRef = React.useRef(0);

  const display = (dateStr) => {
    const d = parseD(dateStr);
    const locale = i18n.language === 'gu' ? 'gu-IN-u-nu-latn' : 'en-IN';
    const dayName = d.toLocaleDateString(locale, { weekday: 'long' });
    const dateOnly = d.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
    return { label: dayName, sub: dateOnly };
  };

  const handlePrev = () => {
    const now = Date.now();
    if (now - lastClickRef.current < 230) return;
    lastClickRef.current = now;
    goToPrevDay();
  };

  const handleNext = () => {
    const now = Date.now();
    if (now - lastClickRef.current < 230) return;
    lastClickRef.current = now;
    goToNextDay();
  };

  const { label, sub } = display(selectedDate);
  const isToday = selectedDate === toDStr(new Date());

  return (
    <>
      <Card padding="xs" elevation="none" style={[{
        width: '100%', maxWidth: Layout.contentWidth, alignSelf: 'center',
        flexDirection: 'row', alignItems: 'center', borderRadius: Radius.lg,
      }, style]}>
        <IconButton icon="chevron-back" label={t('ledger.previous_day')} onPress={handlePrev} variant="quiet" />

        {/* Date tap */}
        <Pressable accessibilityRole="button" accessibilityLabel={t('ledger.select_date') + ', ' + label + ' ' + sub}
          style={({ pressed }) => ({
            flex: 1, minHeight: Layout.touchTarget, justifyContent: 'center', alignItems: 'center',
            paddingVertical: Spacing.xs, borderRadius: Radius.md, backgroundColor: pressed ? C.primaryDim : C.transparent,
          })}
          onPress={() => setCalOpen(true)}>
          <Text style={{ fontSize: Typography.sizes.md, fontWeight: Typography.weights.heavy, color: isToday ? C.primary : C.textPrimary, textAlign: 'center' }}>
            {isToday ? t('ledger.today') + ' · ' + label : label}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs }}>
            <Text style={{ flexShrink: 1, textAlign: 'center', color: C.textSecondary, fontSize: Typography.sizes.sm }}>
              {sub}
            </Text>
            <Ionicons name="chevron-down" size={12} color={C.textMuted} />
          </View>
        </Pressable>

        <IconButton icon="chevron-forward" label={t('ledger.next_day')} onPress={handleNext} variant="quiet" />
      </Card>

      <CalendarPicker
        visible={calOpen}
        selected={selectedDate}
        onSelect={setSelectedDate}
        onClose={() => setCalOpen(false)}
      />
    </>
  );
}
