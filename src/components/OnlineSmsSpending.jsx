import React, { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Ionicons from '@expo/vector-icons/Ionicons';
import { scaleTheme } from '../constants/theme';
import { useTheme } from '../store/ThemeContext';
import { Button, Card, Chip, EmptyState } from './common';

const historyKinds = ['expense', 'unclear', 'notices', 'movement', 'credits'];
const noticeKinds = new Set(['receipt', 'paymentStatus', 'billDue', 'tradingNotice', 'vehicleNotice', 'rechargeNotice', 'accountNotice']);
const icons = {
  expense: 'card-outline', unclear: 'help-circle-outline', notices: 'receipt-outline',
  movement: 'swap-horizontal-outline', credits: 'arrow-down-outline',
};

function belongsTo(kind, section) {
  if (section === 'notices') return noticeKinds.has(kind);
  if (section === 'credits') return kind === 'credit' || kind === 'refund';
  return kind === section;
}

export default function OnlineSmsSpending({ overview, loading, onRetry, onRead }) {
  const { t, i18n } = useTranslation();
  const { C, scale } = useTheme();
  const { Typography: T, Spacing: S } = scaleTheme(scale);
  const [section, setSection] = useState('expense');
  const [month, setMonth] = useState('');
  const [account, setAccount] = useState('');
  const [category, setCategory] = useState('');
  const [provider, setProvider] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [underHundred, setUnderHundred] = useState(false);
  const [expanded, setExpanded] = useState(null);
  const locale = i18n.language === 'gu' ? 'gu-IN' : 'en-IN';
  const currency = new Intl.NumberFormat(locale, { style: 'currency', currency: 'INR' });
  const shortDate = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const monthDate = new Intl.DateTimeFormat(locale, { month: 'short', year: 'numeric', timeZone: 'UTC' });
  const data = useMemo(() => {
    const rows = overview?.spending ?? [];
    const months = [...new Set(rows.map(row => row.date.slice(0, 7)))];
    const accounts = new Map(rows.filter(row => row.accountKey).map(row => [row.accountKey, row]));
    const filtered = rows.filter(row => (!month || row.date.startsWith(month))
      && (!account || (row.accountKey || 'unassigned') === account));
    const categories = new Map();
    const providers = new Map();
    const counts = new Map();
    let total = 0;
    const matchesSectionFilters = (row, tab) => (tab !== 'expense' || !category || category === row.category)
      && (tab !== 'expense' || !underHundred || (row.amountPaise > 0 && row.amountPaise < 10000))
      && (tab !== 'notices' || !provider || provider === (row.provider || row.bank || row.sender));
    for (const row of filtered) {
      for (const tab of historyKinds) {
        if (belongsTo(row.kind, tab) && matchesSectionFilters(row, tab)) counts.set(tab, (counts.get(tab) ?? 0) + 1);
      }
      if (row.kind === 'expense' && (!category || category === row.category)
        && (!underHundred || (row.amountPaise > 0 && row.amountPaise < 10000))) total += row.amountPaise;
      if (row.kind === 'expense') categories.set(row.category, (categories.get(row.category) ?? 0) + row.amountPaise);
      if (noticeKinds.has(row.kind)) {
        const name = row.provider || row.bank || row.sender;
        if (name) providers.set(name, (providers.get(name) ?? 0) + 1);
      }
    }
    return { months, accounts, categories, providers, counts, total,
      visible: filtered.filter(row => belongsTo(row.kind, section) && matchesSectionFilters(row, section)) };
  }, [overview, month, account, category, provider, section, underHundred]);
  const small = { color: C.textSecondary, fontSize: T.sizes.sm };
  const title = { color: C.textPrimary, fontSize: T.sizes.base, fontWeight: T.weights.bold };
  const wrap = { flexDirection: 'row', flexWrap: 'wrap', gap: S.xs };
  const money = value => currency.format(value / 100);
  const accountName = row => row.account
    ? [row.bank, t('sms.' + row.account.kind, { lastDigits: row.account.lastDigits })].filter(Boolean).join(' · ')
    : row.bank || t('sms.spending.unassigned');

  if (!overview) {
    return <View style={{ flex: 1, justifyContent: 'center', padding: S.base }}>
      {loading ? <ActivityIndicator color={C.primary} accessibilityLabel={t('sms.spending.analyzing')} />
        : <Button label={t('sms.spending.retry')} variant="secondary" onPress={onRetry} />}
    </View>;
  }

  const header = (
    <View style={{ gap: S.md, marginBottom: S.md }}>
      {section === 'expense' && <Card padding="md" style={{ backgroundColor: C.onlineBg }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: S.sm, alignItems: 'center' }}>
          <View style={{ flexGrow: 1, gap: S.xs }}>
            <Text style={small}>{t('sms.spending.identified')}</Text>
            <Text style={small}>{month ? monthDate.format(new Date(month + '-01')) : t('sms.spending.allDates')}</Text>
          </View>
          <Text style={{ ...title, color: C.online, fontSize: T.sizes.xl }}>{money(data.total)}</Text>
        </View>
      </Card>}
      {!overview.spending.length && <Button label={t('sms.spending.readInbox')} icon="download-outline" onPress={onRead} />}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: S.xs }}>
        {historyKinds.map(tab => <Chip key={tab} size="md" icon={icons[tab]} active={section === tab}
          label={t('sms.spending.tabs.' + tab, { count: data.counts.get(tab) ?? 0 })}
          onPress={() => { setSection(tab); setExpanded(null); }} />)}
      </ScrollView>
      <View style={wrap}>
        {section === 'expense' && <Chip size="md" icon="filter-outline" label={t('sms.spending.underHundred')}
          active={underHundred} onPress={() => setUnderHundred(value => !value)} />}
        <Chip size="md" icon="options-outline" label={t('sms.spending.filters')}
          active={showFilters || !!(month || account || category || provider)} onPress={() => setShowFilters(value => !value)} />
        {!!(month || account || category || provider || underHundred) && <Chip size="md" label={t('sms.spending.clear')}
          onPress={() => { setMonth(''); setAccount(''); setCategory(''); setProvider(''); setUnderHundred(false); }} />}
      </View>
      {showFilters && <Card padding="md" elevation="none" style={{ gap: S.sm }}>
        <Text style={title}>{t('sms.spending.month')}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: S.xs }}>
          <Chip label={t('sms.spending.allDates')} active={!month} onPress={() => setMonth('')} />
          {data.months.map(value => <Chip key={value} label={monthDate.format(new Date(value + '-01'))}
            active={month === value} onPress={() => { setMonth(value); setCategory(''); setProvider(''); }} />)}
        </ScrollView>
        <Text style={title}>{t('sms.accounts')}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: S.xs }}>
          <Chip label={t('sms.spending.allAccounts')} active={!account} onPress={() => { setAccount(''); setCategory(''); setProvider(''); }} />
          {[...data.accounts].map(([key, row]) => <Chip key={key} label={accountName(row)}
            active={account === key} onPress={() => { setAccount(key); setCategory(''); setProvider(''); }} />)}
          <Chip label={t('sms.spending.unassigned')} active={account === 'unassigned'}
            onPress={() => { setAccount('unassigned'); setCategory(''); setProvider(''); }} />
        </ScrollView>
        {section === 'expense' && data.categories.size > 0 && <>
          <Text style={title}>{t('sms.spending.allCategories')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: S.xs }}>
            <Chip label={t('sms.spending.allCategories')} active={!category} onPress={() => setCategory('')} />
            {[...data.categories].sort((a, b) => b[1] - a[1]).map(([key]) => (
              <Chip key={key} label={t('sms.spending.categories.' + key)}
                active={category === key} onPress={() => setCategory(key)} />
            ))}
          </ScrollView>
        </>}
        {section === 'notices' && data.providers.size > 0 && <>
          <Text style={title}>{t('sms.spending.allSenders')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: S.xs }}>
            <Chip label={t('sms.spending.allSenders')} active={!provider} onPress={() => setProvider('')} />
            {[...data.providers].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name]) => (
              <Chip key={name} label={name} active={provider === name} onPress={() => setProvider(name)} />
            ))}
          </ScrollView>
        </>}
      </Card>}
      {section === 'unclear' && <Text style={small}>{t('sms.spending.unclearHint')}</Text>}
    </View>
  );

  function renderItem({ item }) {
    const opened = expanded === item.id;
    const detailNames = {
      electricity: 'Electricity bill',
      gas: 'Gas bill',
      mobileRecharge: 'Mobile recharge',
      fuel: 'Fuel',
      onlinePayment: 'Online payment',
    };
    const label = item.spendingDetail && ['expense', 'receipt', 'billDue'].includes(item.kind)
      ? t('sms.spending.details.' + item.spendingDetail, { defaultValue: detailNames[item.spendingDetail] })
      : item.category ? t('sms.spending.categories.' + item.category) : t('sms.spending.kinds.' + item.kind);
    const issuer = item.account || item.bank ? accountName(item) : item.provider || item.sender || t('sms.unknownSender');
    return (
      <Card padding="md" elevation="none" style={{ marginBottom: S.sm }}>
        <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: opened }}
          onPress={() => setExpanded(opened ? null : item.id)}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: S.sm }}>
            <View style={{ flex: 1, gap: S.xs }}>
              <Text style={title}>{item.party || label}</Text>
              <Text style={small}>{[t('sms.spending.kinds.' + item.kind), item.party && label !== t('sms.spending.kinds.' + item.kind) && label].filter(Boolean).join(' · ')}</Text>
              <Text style={small}>{[shortDate.format(new Date(item.date)), issuer].filter(Boolean).join(' · ')}</Text>
              {!!item.dueDate && <Text style={small}>{t('sms.spending.due', { date: shortDate.format(new Date(item.dueDate)) })}</Text>}
            </View>
            {item.amountPaise != null && <Text style={{ ...title, color: item.kind === 'expense' ? C.expense : ['credit', 'refund'].includes(item.kind) ? C.income : C.textPrimary }}>
              {money(item.amountPaise)}
            </Text>}
            <Ionicons name={opened ? 'chevron-up' : 'chevron-down'} size={16} color={C.textSecondary} />
          </View>
        </TouchableOpacity>
        {opened && <View style={{ gap: S.xs, marginTop: S.md }}>
          {!!(item.displayReference || (!item.fromCloud && item.reference)) && <Text style={small}>
            {t('sms.reference', { reference: item.displayReference || item.reference })}
          </Text>}
          <Text style={small}>{new Date(item.receivedAt).toLocaleString(locale)}</Text>
          {item.fromCloud ? <Text style={small}>{t('sms.cloudRecord')}</Text>
            : <Text selectable style={{ ...small, color: C.textPrimary }}>{item.body}</Text>}
        </View>}
      </Card>
    );
  }

  return <FlatList data={data.visible} keyExtractor={item => item.id} renderItem={renderItem}
    ListHeaderComponent={header} ListEmptyComponent={<EmptyState icon={icons[section]} title={t('sms.spending.empty')} />}
    contentContainerStyle={{ paddingHorizontal: S.base, paddingBottom: S.md }} />;
}
