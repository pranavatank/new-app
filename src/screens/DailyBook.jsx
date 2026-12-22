import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Platform, View, Text, Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../store/ThemeContext';
import { useLedgerAccount } from '../store/LedgerAccountContext';
import useAppStore from '../store/useAppStore';
import ScreenScrollView from '../components/common/ScreenScrollView';
import DayNavigator from '../components/DayNavigator';
import DayOverview from '../components/DayOverview';
import LedgerEntryRow, { money } from '../components/ledger/LedgerEntryRow';
import LedgerEntryForm from '../components/ledger/LedgerEntryForm';
import CashBalanceCard from '../components/ledger/CashBalanceCard';
import { getDayLedger, removeLedgerEntry, restoreLedgerEntry } from '../db/ledger';
import { Card, SummaryRow, Button, Row, ScreenHeader, SectionHeader, Sheet } from '../components/common';
import { Layout, scaleTheme } from '../constants/theme';

export default function DailyBook({ navigation }) {
  const { C, scale } = useTheme();
  const { t, i18n } = useTranslation();
  const { ledger: scope } = useLedgerAccount();
  const ledgerRevision = useAppStore(state => state.ledgerRevision);
  const selectedDate = useAppStore(s => s.selectedDate);
  const [ledger, setLedger] = useState(null);
  const [form, setForm] = useState({ visible: false, mode: 'expense', entry: null });
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [showActions, setShowActions] = useState(false);
  const scrollView = useRef(null);
  const [showOverview, setShowOverview] = useState(false);
  const previousDate = useRef(selectedDate);
  const transition = useRef(new Animated.Value(1)).current;
  const [reduceMotion, setReduceMotion] = useState(false);
  const { Typography, Spacing } = scaleTheme(scale);
  const load = useCallback(() => {
    try { setLedger({ ...getDayLedger(selectedDate), date: selectedDate }); }
    catch { setLedger({ error: true, date: selectedDate }); }
  }, [selectedDate, ledgerRevision]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then(enabled => { if (mounted) setReduceMotion(enabled); }).catch(() => {});
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { mounted = false; listener?.remove(); };
  }, []);
  useLayoutEffect(() => {
    if (ledger?.date !== selectedDate || previousDate.current === selectedDate) return;
    previousDate.current = selectedDate;
    scrollView.current?.scrollTo({ y: 0, animated: false });
    if (reduceMotion) return;
    transition.setValue(0);
    const animation = Animated.timing(transition, { toValue: 1, duration: 150, useNativeDriver: Platform.OS !== 'web' });
    animation.start();
    return () => { animation.stop(); transition.setValue(1); };
  }, [selectedDate, ledger?.date, reduceMotion, transition]);
  const add = mode => {
    setShowActions(false);
    setForm({ visible: true, mode, entry: null });
  };
  const edit = entry => {
    if (entry.vehicle_record_id != null) {
      navigation.navigate('Vehicle', { editVehicleId: entry.vehicle_record_id });
      return;
    }
    if (entry.kind === 'transfer' && entry.direction === 'out') return;
    if (entry.kind === 'legacy_receipt') { navigation.navigate('Expense'); return; }
    setForm({ visible: true, mode: null, entry });
  };
  const askDelete = entry => Alert.alert(t('ledger.remove_title'), t('ledger.remove_prompt'), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('common.delete'), style: 'destructive', onPress: () => {
      try {
        const snapshot = removeLedgerEntry({ kind: entry.kind, id: entry.id, date: entry.date || selectedDate });
        load();
        Alert.alert(t('ledger.removed'), '', [{ text: t('ledger.undo'), onPress: () => { try { restoreLedgerEntry(snapshot || entry); load(); } catch { Alert.alert(t('ledger.error'), t('ledger.remove_failed')); } } }, { text: t('common.ok') }]);
      } catch { Alert.alert(t('ledger.error'), t('ledger.remove_failed')); }
    } },
  ]);
  const day = ledger?.day || {};
  const entries = ledger?.entries || [];
  const onlineNotes = entries.filter(entry => entry.payment_type === 'online');
  const cashEntries = entries.filter(entry => entry.payment_type !== 'online');
  const lockerBalance = ledger?.locker_balance;
  const displayMoney = amount => ledger?.error ? '—' : money(amount, i18n.language);

  return <View style={{ flex: 1, backgroundColor: C.bg }}>
    <ScreenHeader showSync title={t(scope === 'family' ? 'ui.familyLedger' : 'ui.personalLedger')}
      rightIcon="settings-outline" rightLabel={t('nav.settings')} onRightPress={() => navigation.navigate('Settings')} />
    <Animated.View style={{ flex: 1, opacity: transition.interpolate({ inputRange: [0, 1], outputRange: [0.75, 1] }) }}>
    <ScreenScrollView ref={scrollView} contentContainerStyle={{ width: '100%', maxWidth: Layout.contentWidth, alignSelf: 'center', padding: Spacing.md, paddingBottom: Spacing.xl, gap: Spacing.md }} keyboardShouldPersistTaps="handled">
      <DayNavigator />
      {!!ledger?.error && <Text accessibilityRole="alert" style={{ color: C.expense, fontSize: Typography.sizes.base }}>{t('ledger.load_failed')}</Text>}
      <CashBalanceCard wallet={day.closing_balance} locker={lockerBalance} spent={day.cash_spent} unavailable={!ledger || ledger.error} />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.xs }}>
        <Button label={showBreakdown ? t('ledger.hide_breakdown') : t('ledger.show_breakdown')}
          icon={showBreakdown ? 'chevron-up' : 'chevron-down'} size="sm" variant="ghost" style={{ flexShrink: 1 }}
          accessibilityState={{ expanded: showBreakdown }} onPress={() => setShowBreakdown(value => !value)} />
        <Button icon="ellipsis-horizontal" label={t('ui.moreEntryShort')} accessibilityLabel={t('ui.moreEntryActions')}
          size="sm" variant="ghost" onPress={() => setShowActions(true)} />
      </View>
      {showBreakdown && <Card padding="md" elevation="none">
        <SummaryRow label={t('ledger.opening')} value={displayMoney(day.opening_balance)} />
        {!!day.deposit_today && <SummaryRow label={t('ledger.cash_receipts')} value={displayMoney(day.deposit_today)} />}
        {!!day.wallet_receipts && <SummaryRow label={t('ledger.receipts')} value={displayMoney(day.wallet_receipts)} />}
        <SummaryRow label={t('ledger.outside_cash')} value={displayMoney(day.locker_receipts)} />
        <SummaryRow label={t('ledger.wallet_spent')} value={displayMoney(day.wallet_spent)} />
        <SummaryRow label={t('ledger.locker_spent')} value={displayMoney(day.locker_spent)} />
        {entries.filter(e => e.kind === 'transfer').map(e => <SummaryRow key={`transfer-${e.id}`} label={e.direction === 'out' ? t('ledger.historical_cash_adjustment') : t('ledger.locker_in')} value={`${e.direction === 'out' ? '−' : '+'}${money(e.amount, i18n.language)}`} />)}
      </Card>}
      {ledger && !ledger.error && (cashEntries.length > 0 || onlineNotes.length === 0) && <Card padding="md" elevation="none">
        <SectionHeader icon="list" title={t('ledger.entries')} badge={cashEntries.length || undefined} style={{ marginBottom: Spacing.sm }} />
        {cashEntries.length ? cashEntries.map(entry => <LedgerEntryRow key={`${entry.kind}:${entry.id}`} entry={entry} onEdit={edit} onDelete={askDelete} />) :
          <Text style={{ color: C.textSecondary, fontSize: Typography.sizes.base }}>{t('ledger.empty_day')}</Text>}
      </Card>}
      {onlineNotes.length > 0 && <Card padding="md" elevation="none" style={{ backgroundColor: C.onlineBg, borderWidth: 0 }}>
        <SectionHeader icon="card-outline" color={C.online} title={t('ledger.online_notes')} badge={onlineNotes.length} style={{ marginBottom: Spacing.xs }} />
        {onlineNotes.map(entry => <LedgerEntryRow key={entry.id} entry={entry} onEdit={edit} onDelete={askDelete} />)}
      </Card>}
      <Button label={t(showOverview ? 'home.hideOverview' : 'home.overview')} icon={showOverview ? 'chevron-up' : 'chevron-down'}
        variant="secondary" fullWidth accessibilityState={{ expanded: showOverview }} onPress={() => setShowOverview(value => !value)} />
      {showOverview && <DayOverview date={ledger?.date ?? selectedDate} navigation={navigation} refreshKey={ledger} />}
    </ScreenScrollView>
    </Animated.View>
    {showActions && <Sheet visible title={t('ui.moreEntryActions')} onClose={() => setShowActions(false)}>
      <Row icon="lock-closed-outline" label={t('ledger.add_deposit_locker')} onPress={() => add('deposit_locker')} />
      <Row icon="wallet-outline" label={t('ledger.add_take_locker')} onPress={() => add('take_locker')} />
      <Row icon="help-circle-outline" label={t('ledger.add_forgotten')} onPress={() => add('forgotten')} />
      <Row icon="document-text-outline" label={t('ledger.add_note')} onPress={() => {
        setShowActions(false);
        navigation.navigate('Notes', { autoAdd: true });
      }} />
      <Row icon="search-outline" label={t('search.title')} onPress={() => {
        setShowActions(false);
        navigation.navigate('Search');
      }} />
      <Row icon="grid-outline" label={t('ui.originalExpenseGrid')} onPress={() => {
        setShowActions(false);
        navigation.navigate('Expense');
      }} />
    </Sheet>}
    <LedgerEntryForm visible={form.visible} mode={form.mode} entry={form.entry} date={selectedDate}
      walletBalance={day.closing_balance}
      onClose={() => setForm(v => ({ ...v, visible: false }))} onSaved={load} />
  </View>;
}
