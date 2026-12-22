import React, { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Button, Card, Chip, EmptyState, IconBadge } from './common';
import { scaleTheme } from '../constants/theme';
import { useTheme } from '../store/ThemeContext';

export default function SmsMoneyOverview({ view, overview, loading, onRetry }) {
  const { t, i18n } = useTranslation();
  const { C, scale } = useTheme();
  const { Spacing, Typography, Radius } = scaleTheme(scale);
  const [selectedId, setSelectedId] = useState(null);
  const [expandedId, setExpandedId] = useState(null);
  const locale = i18n.language === 'gu' ? 'gu-IN' : 'en-IN';
  const copy = (en, gu) => i18n.language?.startsWith('gu') ? gu : en;
  const currency = new Intl.NumberFormat(locale, { style: 'currency', currency: 'INR' });
  const formatMoney = paise => currency.format(paise / 100);
  const formatDate = timestamp => new Date(timestamp).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
  const small = { color: C.textSecondary, fontSize: Typography.sizes.sm };
  const title = { color: C.textPrimary, fontSize: Typography.sizes.lg, fontWeight: Typography.weights.bold };
  const strong = { color: C.textPrimary, fontSize: Typography.sizes.base, fontWeight: Typography.weights.bold };
  const rows = overview?.[view] ?? [];
  const selected = rows.find(group => group.id === selectedId);
  const bankView = view === 'banks';
  const accountName = account => t('sms.' + account.kind, { lastDigits: account.lastDigits });
  const groupTitle = group => group.account ? accountName(group.account)
    : group.bank ?? t(bankView ? 'sms.unknownBank' : 'sms.unassignedAccount');
  const balanceLine = balance => t('sms.balance.' + balance.kind, { amount: formatMoney(balance.amountPaise) });

  const renderTotals = summary => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
      {[
        { label: t('sms.totalDebit'), value: summary.debitPaise, tint: C.expense, background: C.expenseBg },
        { label: t('sms.totalCredit'), value: summary.creditPaise, tint: C.income, background: C.incomeBg },
      ].map(metric => (
        <View key={metric.label} style={{ flexGrow: 1, flexBasis: 120, minWidth: 0, padding: Spacing.sm, borderRadius: Radius.md, backgroundColor: metric.background, gap: Spacing.xs }}>
          <Text style={small}>{metric.label}</Text>
          <Text style={[strong, { color: metric.tint, fontVariant: ['tabular-nums'] }]}>{formatMoney(metric.value)}</Text>
        </View>
      ))}
    </View>
  );

  const renderGroup = ({ item }) => (
    <Pressable accessibilityRole="button" onPress={() => { setSelectedId(item.id); setExpandedId(null); }}>
      <Card padding="md" elevation="none" style={{ gap: Spacing.md, marginBottom: Spacing.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
          <IconBadge icon={bankView ? 'business-outline' : 'wallet-outline'} color={C.primary} />
          <View style={{ flex: 1, minWidth: 0, gap: Spacing.xs }}>
            <Text style={strong}>{groupTitle(item)}</Text>
            <Text style={small}>
              {item.account ? item.bank : t('sms.transactionCount', { count: item.transactions })}
              {bankView && item.accountCount ? ' · ' + t('sms.accountCount', { count: item.accountCount }) : ''}
            </Text>
          </View>
          <Ionicons name="chevron-forward" color={C.textMuted} size={18} />
        </View>
        {!!item.lastBalance && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, alignItems: 'baseline' }}>
            <Text style={strong}>{balanceLine(item.lastBalance)}</Text>
            <Text style={small}>{copy('Last reported', 'છેલ્લી જાણકારી')} · {formatDate(item.lastBalance.receivedAt)}</Text>
          </View>
        )}
      </Card>
    </Pressable>
  );

  const renderAlert = ({ item }) => {
    const tx = item.transaction;
    const expanded = expandedId === item.id;
    const details = [formatDate(item.receivedAt), bankView && item.account ? accountName(item.account) : null].filter(Boolean).join(' · ');
    const label = tx ? t(tx.direction === 'expense' ? 'sms.debitTitle' : tx.direction === 'credit' ? 'sms.creditTitle' : 'sms.refundTitle') : t('sms.balanceUpdate');
    const color = tx?.direction === 'expense' ? C.expense : C.income;

    return (
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpandedId(expanded ? null : item.id)}>
        <Card padding="md" elevation="none" style={{ gap: Spacing.sm, marginBottom: Spacing.sm }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', gap: Spacing.sm }}>
            <View style={{ flexGrow: 1, flexBasis: 100, minWidth: 0 }}>
              <Text style={strong}>{tx?.counterparty || label}</Text>
              {!tx?.counterparty ? null : <Text style={small}>{label}</Text>}
            </View>
            {!!tx && <Text style={[strong, { color, fontVariant: ['tabular-nums'] }]}>{formatMoney(tx.amountPaise)}</Text>}
          </View>
          <Text style={small}>{details}</Text>
          {item.possibleTransfer && <Chip label={t('sms.possibleTransfer')} icon="swap-horizontal-outline" color={C.online} />}
          {item.balances.map(balance => <Text key={balance.kind + ':' + balance.amountPaise} style={small}>{balanceLine(balance)}</Text>)}
          {expanded && (
            <View style={{ backgroundColor: C.bgElevated, padding: Spacing.sm, borderRadius: Radius.md, gap: Spacing.xs }}>
              {!!(item.displayReference || (!item.fromCloud && tx?.reference)) &&
                <Text style={small}>{t('sms.reference', { reference: item.displayReference || tx.reference })}</Text>}
              {item.fromCloud ? <Text style={small}>{t('sms.cloudRecord')}</Text>
                : <Text selectable style={{ color: C.textPrimary, fontSize: Typography.sizes.sm }}>{item.body}</Text>}
            </View>
          )}
        </Card>
      </Pressable>
    );
  };

  if (loading && !overview) return <ActivityIndicator accessibilityLabel={t('sms.readingArchive')} color={C.primary} style={{ marginTop: Spacing.xl }} />;
  if (!overview) {
    return <Button label={t('sms.retryOverview')} icon="refresh-outline" variant="secondary" onPress={onRetry}
      style={{ alignSelf: 'center', marginTop: Spacing.md }} />;
  }

  const summary = selected ?? overview;
  return (
    <FlatList
      key={selected?.id ?? view}
      data={selected?.items ?? rows}
      keyExtractor={item => item.id}
      renderItem={selected ? renderAlert : renderGroup}
      contentContainerStyle={{ paddingHorizontal: Spacing.base, paddingBottom: Spacing.lg }}
      ListHeaderComponent={(
        <View style={{ gap: Spacing.sm, marginBottom: Spacing.md }}>
          {selected && <Button label={t(bankView ? 'sms.allBanks' : 'sms.allAccounts')} icon="chevron-back"
            size="sm" variant="ghost" onPress={() => setSelectedId(null)} style={{ alignSelf: 'flex-start' }} />}
          <Text accessibilityRole="header" style={title}>{selected ? groupTitle(selected) : t(bankView ? 'sms.bankActivity' : 'sms.accountActivity')}</Text>
          {selected && selected.account && <Text style={small}>{selected.bank}</Text>}
          <Text style={small}>{copy('Totals are based on imported SMS alerts on this phone.', 'કુલ રકમ આ ફોનમાં આયાત કરેલા SMS સંદેશા પર આધારિત છે.')}</Text>
          <Text style={small}>{t('sms.transactionCount', { count: summary.transactions })}</Text>
          {renderTotals(summary)}
        </View>
      )}
      ListEmptyComponent={<EmptyState icon="wallet-outline" title={t('sms.noTransactions')} />}
    />
  );
}
