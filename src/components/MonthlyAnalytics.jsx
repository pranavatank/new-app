import React, { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Card, Row, SectionHeader, Sheet, SummaryRow } from './common';
import { money } from './ledger/LedgerEntryRow';
import { Layout, scaleTheme } from '../constants/theme';
import { translateCategoryName } from '../constants/defaultCategories';
import { getCashCategoryByDay, getDailyTotals, getMonthlySummary, getMonthTotals } from '../db/queries';
import useAppStore from '../store/useAppStore';
import { useTheme } from '../store/ThemeContext';

const monthKey = date => date.getFullYear() * 12 + date.getMonth();
const dayNumber = date => Number(date.slice(-2));
const sum = (rows, field) => rows.reduce((total, row) => total + row[field], 0);

export default function MonthlyAnalytics({ month, onOpenDay }) {
  const ledgerRevision = useAppStore(state => state.ledgerRevision);
  const { C, scale } = useTheme();
  const { Typography, Spacing, Radius } = scaleTheme(scale);
  const { t, i18n } = useTranslation();
  const [categoryGroup, setCategoryGroup] = useState(null);
  const locale = i18n.language === 'gu' ? 'gu-IN-u-nu-latn' : 'en-IN';
  const today = new Date();
  const currentMonth = monthKey(today);
  const [result, setResult] = useState(null);
  const [year, number] = month.split('-').map(Number);
  const selectedMonth = monthKey(new Date(year, number - 1, 1));

  useFocusEffect(useCallback(() => {
    try {
      const days = getDailyTotals(year, number);
      const previous = new Date(year, number - 2, 1);
      const previousDays = getDailyTotals(previous.getFullYear(), previous.getMonth() + 1);
      const cutoff = selectedMonth === currentMonth ? new Date().getDate() : 31;
      const comparedCash = sum(days.filter(day => dayNumber(day.date) <= cutoff), 'total');
      const comparison = comparedCash -
        sum(previousDays.filter(day => dayNumber(day.date) <= cutoff), 'total');
      setResult({ month, data: {
        days, comparedCash, comparison, categories: getMonthlySummary(year, number), totals: getMonthTotals(year, number),
      } });
    } catch {
      setResult({ month, error: true });
    }
  }, [month, year, number, selectedMonth, currentMonth, ledgerRevision]));

  const data = result?.month === month ? result.data : null;
  const error = result?.month === month && result.error;
  const active = data?.days.filter(day => day.total > 0) || [];
  const topDays = [...active].sort((a, b) => b.total - a.total || a.date.localeCompare(b.date)).slice(0, 3);
  const cash = data?.totals.cash_spent || 0;
  const length = selectedMonth === currentMonth ? today.getDate() : new Date(year, number, 0).getDate();
  const weekTotals = Array.from({ length: Math.ceil(length / 7) }, (_, index) => {
    const start = index * 7 + 1;
    const end = Math.min(start + 6, length);
    const label = start === end ? String(start) : `${start}–${end}`;
    const total = sum(active.filter(day => dayNumber(day.date) >= start && dayNumber(day.date) <= end), 'total');
    return { label, total };
  });
  const peak = Math.max(...weekTotals.map(week => week.total));
  const amount = value => money(value, i18n.language);
  const online = data?.totals.online_spent || 0;
  const hasActivity = !!(cash || online || data?.totals.deposited || data?.totals.transfer_net);
  const muted = { color: C.textSecondary, fontSize: Typography.sizes.sm };
  const totalStyle = { fontSize: Typography.sizes.lg, fontWeight: Typography.weights.black };
  const panel = { borderWidth: 0 };
  const shareStyle = { height: 8, borderRadius: Radius.full, backgroundColor: C.bgElevated, overflow: 'hidden' };
  const dateLabel = day => new Date(day + 'T00:00:00').toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' });
  const openCategory = category => {
    const title = translateCategoryName(category.name, t);
    try { setCategoryGroup({ title, days: getCashCategoryByDay(selectedMonth, category.id) }); }
    catch { setCategoryGroup({ title, error: true }); }
  };

  return (
    <>
        {error && <Text accessibilityRole="alert" style={{ ...muted, color: C.expense }}>{t('ledger.load_failed')}</Text>}
        {data && <>
          <Card gradient={C.gradients.balance} padding="base" elevation="none" style={{ ...panel, gap: Spacing.xs }}>
            <Text style={{ ...muted, color: C.gradientMuted }}>{i18n.language === 'gu' ? 'કુલ નોંધાયેલ ખર્ચ' : 'Total recorded spending'}</Text>
            <Text style={{ color: C.textOnGradient, fontSize: Typography.sizes.xxl, fontWeight: Typography.weights.black }}>{amount(cash + online)}</Text>
            {hasActivity ? <View style={{ flexDirection: 'row', gap: Spacing.md, paddingTop: Spacing.sm, borderTopWidth: 1, borderTopColor: C.gradientBorder }}>
              {[[t('analytics.cashSpent'), cash], [t('ledger.online_spent'), online]].map(([label, value]) => (
                <View key={label} style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ ...muted, color: C.gradientMuted }}>{label}</Text>
                  <Text style={{ ...totalStyle, color: C.textOnGradient }}>{amount(value)}</Text>
                </View>
              ))}
            </View> : <Text style={{ ...muted, color: C.gradientMuted }}>{t('analytics.noSpending')}</Text>}
            {selectedMonth <= currentMonth && (data.comparedCash > 0 || data.comparison !== 0) && (
              <View style={{ marginTop: Spacing.xs }}>
                <Text style={{ ...muted, color: C.textOnGradient }}>
                  {t(data.comparison > 0 ? 'analytics.moreCash' : data.comparison < 0 ? 'analytics.lessCash' : 'analytics.sameCash', { amount: amount(Math.abs(data.comparison)) })}
                </Text>
                <Text style={{ ...muted, color: C.gradientMuted }}>
                  {t(selectedMonth === currentMonth ? 'analytics.sameDaysLastMonth' : 'analytics.previousMonth', { amount: amount(data.comparedCash) })}
                </Text>
              </View>
            )}
          </Card>

          {!!(data.totals.deposited || data.totals.transfer_net) && <Card padding="sm" elevation="none" style={panel}>
            {!!data.totals.deposited && <SummaryRow label={t('analytics.deposited')} value={amount(data.totals.deposited)} color={C.income} />}
            {!!data.totals.transfer_net && <SummaryRow label={t('analytics.cashMoved')} value={amount(data.totals.transfer_net)} color={C.primary} />}
          </Card>}
          {cash > 0 && <>
            <Card padding="md" elevation="none" style={panel}>
              <SectionHeader icon="wallet-outline" title={t('analytics.cashSources')} />
              <View style={[shareStyle, { flexDirection: 'row' }]}>
                <View style={{ flex: sum(active, 'wallet_total'), backgroundColor: C.primary }} />
                <View style={{ flex: sum(active, 'locker_total'), backgroundColor: C.online }} />
              </View>
              <SummaryRow label={t('ledger.wallet_spent')} value={amount(sum(active, 'wallet_total'))} color={C.primary} />
              <SummaryRow label={t('ledger.locker_spent')} value={amount(sum(active, 'locker_total'))} color={C.online} />
              {sum(active, 'recurring_total') > 0 && <SummaryRow label={t('analytics.recurringCash')} value={amount(sum(active, 'recurring_total'))} />}
              {sum(active, 'forgotten_total') > 0 && <SummaryRow label={t('ledger.add_forgotten')} value={amount(sum(active, 'forgotten_total'))} />}
            </Card>

            <Card padding="md" elevation="none" style={panel}>
              <SectionHeader icon="pulse-outline" title={t('analytics.weeklyTrend')} />
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.xs }}>
                {weekTotals.map(week => <View key={week.label} accessible accessibilityLabel={t('analytics.weekValue', { days: week.label, amount: amount(week.total) })}
                  style={{ flex: 1, minWidth: 0, alignItems: 'center', gap: Spacing.xs }}>
                  <Text numberOfLines={1} adjustsFontSizeToFit style={{ ...muted, color: C.primary }}>
                    {week.total > 0 ? amount(week.total) : '—'}
                  </Text>
                  <View style={{ height: 56, width: '80%', maxWidth: 54, justifyContent: 'flex-end' }}>
                    {week.total > 0
                      ? <LinearGradient colors={[C.primarySoft, C.primary]} style={{ height: Math.max(6, Math.round(56 * week.total / peak)), borderRadius: Radius.sm }} />
                      : <View style={{ height: 4, borderRadius: Radius.sm, backgroundColor: C.bgElevated }} />}
                  </View>
                  <Text style={muted}>{week.label}</Text>
                </View>)}
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs, marginTop: Spacing.sm }}>
                {[
                  [t('analytics.activeDays'), active.length],
                  [t('analytics.avgDay'), amount(cash / active.length)],
                  [t('analytics.cashEntries'), sum(active, 'cash_count')],
                ].map(([label, value]) => (
                  <View key={label} style={{ flexGrow: 1, flexBasis: '30%', backgroundColor: C.skyBg, borderRadius: Radius.md, padding: Spacing.sm }}>
                    <Text style={muted}>{label}</Text>
                    <Text style={{ ...totalStyle, color: C.primary }}>{value}</Text>
                  </View>
                ))}
              </View>
            </Card>

            <Card padding="md" elevation="none" style={panel}>
              <SectionHeader icon="pie-chart-outline" color={C.online}
                title={t('analytics.categoryBreakdown') + ' · ' + t('analytics.cashSpent')} />
              {data.categories.map((category, index) => {
                const color = C.accents[index % C.accents.length];
                const share = Math.min(100, Math.max(0, category.total / cash * 100));
                return <Pressable key={category.id} accessibilityRole="button" onPress={() => openCategory(category)}
                  style={{ minHeight: Layout.touchTarget, justifyContent: 'center', paddingVertical: Spacing.sm, gap: Spacing.xs }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.sm }}>
                    <Text style={{ ...muted, color: C.textPrimary, flexShrink: 1 }}>{translateCategoryName(category.name, t)}</Text>
                    <Text style={{ ...muted, color, fontWeight: Typography.weights.bold }}>{amount(category.total)} · {Math.round(share)}%</Text>
                  </View>
                  <View style={shareStyle}><View style={{ height: '100%', width: share + '%', backgroundColor: color }} /></View>
                </Pressable>;
              })}
            </Card>

            <Card padding="md" elevation="none" style={panel}>
              <SectionHeader icon="calendar-outline" color={C.warning} title={t('analytics.topDays')} />
              {topDays.map(day => <Row key={day.date} label={dateLabel(day.date)} onPress={() => onOpenDay(day.date)}
                right={<Text style={{ ...muted, color: C.primary, fontWeight: Typography.weights.bold }}>{amount(day.total)}</Text>}
                icon="calendar-clear-outline" iconColor={C.warning} />)}
            </Card>
          </>}
        </>}
        {!!categoryGroup && <Sheet visible title={categoryGroup.title} onClose={() => setCategoryGroup(null)}>
          {categoryGroup.error && <Text accessibilityRole="alert" style={muted}>{t('ledger.load_failed')}</Text>}
          {categoryGroup.days?.map(day => <Row key={day.date} icon="calendar-outline" label={dateLabel(day.date)}
            subtitle={amount(day.total)} onPress={() => { setCategoryGroup(null); onOpenDay(day.date); }} />)}
        </Sheet>}
    </>
  );
}
