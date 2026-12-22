import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import ScreenScrollView from '../components/common/ScreenScrollView';
import { Button, Card, IconButton, ScreenHeader, SectionHeader, SegmentedControl, Sheet, SummaryRow } from '../components/common';
import LedgerEntryRow, { money } from '../components/ledger/LedgerEntryRow';
import CashBalanceCard from '../components/ledger/CashBalanceCard';
import MonthlyAnalytics from '../components/MonthlyAnalytics';
import { Layout, scaleTheme } from '../constants/theme';
import { getMonthLedger } from '../db/ledger';
import { useTheme } from '../store/ThemeContext';
import useAppStore from '../store/useAppStore';

export default function MonthlyLedger({ navigation }) {
  const { C, scale } = useTheme();
  const { Typography, Spacing, Radius } = scaleTheme(scale);
  const { t, i18n } = useTranslation();
  const locale = i18n.language === 'gu' ? 'gu-IN-u-nu-latn' : 'en-IN';
  const ledgerRevision = useAppStore(state => state.ledgerRevision);
  const selectedMonth = useAppStore(state => state.selectedDate.slice(0, 7));
  const setSelectedDate = useAppStore(state => state.setSelectedDate);
  const [month, setMonth] = useState(selectedMonth);
  const [section, setSection] = useState('summary');
  const [result, setResult] = useState(null);
  const [expandedMonth, setExpandedMonth] = useState(null);
  const [expandedDay, setExpandedDay] = useState(null);
  const [pickingMonth, setPickingMonth] = useState(false);
  const [pickerYear, setPickerYear] = useState(Number(selectedMonth.slice(0, 4)));
  const scroll = useRef(null);

  useEffect(() => setMonth(selectedMonth), [selectedMonth]);
  useFocusEffect(useCallback(() => {
    if (section !== 'summary') return;
    const [year, monthNumber] = month.split('-').map(Number);
    try {
      setResult({ month, data: getMonthLedger(year, monthNumber) });
    } catch {
      setResult({ month, error: true });
    }
  }, [month, section, ledgerRevision]));

  const move = offset => setMonth(value => {
    const [year, monthNumber] = value.split('-').map(Number);
    const date = new Date(year, monthNumber - 1 + offset, 1);
    return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0');
  });
  const selectMonth = value => {
    setMonth(value);
    setExpandedDay(null);
    setExpandedMonth(null);
    setPickingMonth(false);
    scroll.current?.scrollTo({ y: 0, animated: false });
  };
  const thisMonth = new Date().getFullYear() + '-' + String(new Date().getMonth() + 1).padStart(2, '0');
  const openDay = date => {
    setSelectedDate(date);
    navigation.navigate('DailyBook');
  };
  const amount = value => money(value, i18n.language);
  const showDetails = expandedMonth === month;
  const monthName = new Date(month + '-01T00:00:00').toLocaleDateString(locale, { month: 'long', year: 'numeric' });
  const data = result?.month === month ? result.data : null;
  const error = result?.month === month && result.error;
  const days = data?.days.filter(day => day.entries.length > 0) || [];
  const legacyReceipts = days.reduce((total, day) => total + day.entries.reduce(
    (subtotal, entry) => entry.kind === 'legacy_receipt' ? subtotal + Number(entry.amount) : subtotal,
    0
  ), 0);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader showSync title={t('ledger.monthly_book')} />
      <View style={{ width: '100%', maxWidth: Layout.contentWidth, alignSelf: 'center', paddingHorizontal: Spacing.md, paddingTop: Spacing.md, gap: Spacing.sm }}>
        <Card padding="xs" elevation="none" style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
          <IconButton icon="chevron-back" label={t('ledger.previous_month')} onPress={() => move(-1)} variant="quiet" />
          <Pressable accessibilityRole="button" accessibilityLabel={monthName + ' · ' + (i18n.language === 'gu' ? 'મહિનો પસંદ કરો' : 'Choose month')}
            onPress={() => { setPickerYear(Number(month.slice(0, 4))); setPickingMonth(true); }}
            style={{ flex: 1, minHeight: 44, justifyContent: 'center' }}>
            <Text style={{ textAlign: 'center', color: C.textPrimary, fontSize: Typography.sizes.lg, fontWeight: Typography.weights.black }}>{monthName} ▾</Text>
          </Pressable>
          <IconButton icon="chevron-forward" label={t('ledger.next_month')} onPress={() => move(1)} variant="quiet" />
        </Card>
        <SegmentedControl value={section} options={[[ 'summary', t('ledger.month_summary') ], [ 'analytics', t('analytics.title') ]]}
          onChange={key => { scroll.current?.scrollTo({ y: 0, animated: false }); setSection(key); }} />
      </View>
      <Sheet visible={pickingMonth} onClose={() => setPickingMonth(false)} title={i18n.language === 'gu' ? 'મહિનો પસંદ કરો' : 'Choose month'}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <IconButton icon="chevron-back" label={t('ledger.previous_month')} onPress={() => setPickerYear(y => y - 1)} />
          <Text style={{ color: C.textPrimary, fontSize: Typography.sizes.lg, fontWeight: Typography.weights.bold }}>{pickerYear}</Text>
          <IconButton icon="chevron-forward" label={t('ledger.next_month')} onPress={() => setPickerYear(y => y + 1)} />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, paddingVertical: Spacing.md }}>
          {Array.from({ length: 12 }, (_, index) => {
            const value = pickerYear + '-' + String(index + 1).padStart(2, '0');
            const name = new Date(pickerYear, index, 1).toLocaleDateString(locale, { month: 'short' });
            return <Button key={value} label={name} variant={value === month ? 'primary' : 'secondary'} size="sm"
              onPress={() => selectMonth(value)} style={{ flexBasis: '28%', flexGrow: 1 }} />;
          })}
        </View>
        <Button label={i18n.language === 'gu' ? 'આ મહિનો' : 'This month'} variant="ghost" onPress={() => selectMonth(thisMonth)} />
      </Sheet>
      <ScreenScrollView ref={scroll} contentContainerStyle={{ width: '100%', maxWidth: Layout.contentWidth, alignSelf: 'center', padding: Spacing.md, gap: Spacing.md }}>
        {section === 'analytics' ? <MonthlyAnalytics month={month} onOpenDay={openDay} /> : <>
        {error && <Text accessibilityRole="alert" style={{ color: C.expense, fontSize: Typography.sizes.base }}>{t('ledger.load_failed')}</Text>}
        {!!data && (
          <View>
            <CashBalanceCard month wallet={data.closing_balance} locker={data.locker_balance} spent={data.totals.cash_spent} />
            {(days.length > 0 || !!data.opening_balance) && <Button
              label={t(showDetails ? 'ledger.hide_breakdown' : 'ledger.show_breakdown')}
              icon={showDetails ? 'chevron-up' : 'chevron-down'} size="sm" variant="ghost"
              accessibilityState={{ expanded: showDetails }} onPress={() => setExpandedMonth(showDetails ? null : month)} />}
            {showDetails && <Card padding="sm" elevation="none" style={{ borderWidth: 0 }}>{[
              ['opening', data.opening_balance],
              ...(legacyReceipts ? [['cash_receipts', legacyReceipts]] : []),
              ...(data.totals.wallet_receipts ? [['receipts', data.totals.wallet_receipts]] : []),
              ['outside_cash', data.totals.locker_receipts],
              ['locker_in', data.totals.transfer_in],
              ['historical_cash_adjustment', data.totals.transfer_out ? -data.totals.transfer_out : 0],
              ['wallet_spent', data.totals.wallet_spent],
              ['locker_spent', data.totals.locker_spent],
              ['online_spent', data.totals.online_spent],
            ].filter(([name, value]) => name === 'opening' || value !== 0).map(([name, value]) =>
              <SummaryRow key={name} label={t('ledger.' + name)} value={value == null ? t('ledger.unknown') : amount(value)} />
            )}</Card>}
          </View>
        )}
        {!!data && days.length === 0 && (
          <Card padding="md" elevation="none" style={{ borderWidth: 0 }}>
            <Text style={{ color: C.textSecondary, fontSize: Typography.sizes.base }}>{t('ledger.empty_month')}</Text>
          </Card>
        )}
        {[...days].reverse().map(day => {
          const date = new Date(day.date + 'T00:00:00').toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' });
          const onlineNotes = day.entries.filter(entry => entry.payment_type === 'online');
          const cashEntries = day.entries.filter(entry => entry.payment_type !== 'online');
          return (
            <Card key={day.date} padding="md" elevation="none" style={{ borderWidth: 0 }}>
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: expandedDay === day.date }}
                onPress={() => setExpandedDay(expandedDay === day.date ? null : day.date)}
                style={{ minHeight: 56, justifyContent: 'center', gap: Spacing.xs }}>
                <Text style={{ color: C.textPrimary, fontSize: Typography.sizes.base, fontWeight: Typography.weights.bold }}>
                  {date} {expandedDay === day.date ? '▴' : '▾'}
                </Text>
                <Text style={{ color: C.textSecondary, fontSize: Typography.sizes.sm }}>{[
                  t('ledger.cash') + ' ' + amount(day.cash_spent),
                  t('ledger.online') + ' ' + amount(day.online_spent),
                ].join(' · ')}</Text>
                <Text style={{ color: C.textMuted, fontSize: Typography.sizes.xs }}>
                  {t('ledger.entry_count', { count: day.entries.length })}
                </Text>
              </Pressable>
              {expandedDay === day.date && <>
              {cashEntries.map(entry => <LedgerEntryRow key={entry.kind + ':' + entry.id} entry={entry}
                onEdit={entry.vehicle_record_id == null ? undefined : () => navigation.navigate('Vehicle', { editVehicleId: entry.vehicle_record_id })} />)}
              {onlineNotes.length > 0 && <View style={{ backgroundColor: C.onlineBg, borderRadius: Radius.lg, padding: Spacing.sm, marginTop: Spacing.sm }}>
                <SectionHeader icon="card-outline" color={C.online} title={t('ledger.online_notes')} style={{ marginBottom: Spacing.xs }} />
                {onlineNotes.map(entry => <LedgerEntryRow key={entry.id} entry={entry}
                  onEdit={entry.vehicle_record_id == null ? undefined : () => navigation.navigate('Vehicle', { editVehicleId: entry.vehicle_record_id })} />)}
              </View>}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm,
                backgroundColor: C.skyBg, borderRadius: Radius.lg, padding: Spacing.sm, marginTop: Spacing.sm }}>
                {[
                  ['day_opening', amount(day.opening_balance), C.textSecondary],
                  ...(day.cash_spent > 0 ? [['cash_spent', '−' + amount(day.cash_spent), C.expense]] : []),
                  ['day_closing', amount(day.closing_balance), C.primary],
                ].map(([name, value, color]) => <View key={name} style={{ flexGrow: 1, flexBasis: '28%', gap: Spacing.xs }}>
                  <Text style={{ color: C.textSecondary, fontSize: Typography.sizes.sm }}>{t('ledger.' + name)}</Text>
                  <Text style={{ color, fontSize: Typography.sizes.base, fontWeight: Typography.weights.bold }}>{value}</Text>
                </View>)}
              </View>
              <Button label={i18n.language === 'gu' ? 'દિવસની નોંધ ખોલો' : 'Open day'} variant="ghost" size="sm" onPress={() => openDay(day.date)} />
              </>}
            </Card>
          );
        })}
        </>}
      </ScreenScrollView>
    </View>
  );
}
