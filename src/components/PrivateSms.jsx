import React, { useEffect, useRef, useState } from 'react';
import { Alert, AppState, FlatList, Linking, Modal, PermissionsAndroid, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, Chip, EmptyState, ScreenHeader, SegmentedControl } from './common';
import SmsMoneyOverview from './SmsMoneyOverview';
import OnlineSmsSpending from './OnlineSmsSpending';
import { Layout, scaleTheme } from '../constants/theme';
import { privateSms, readSmsArchive } from '../services/privateSms';
import { getSyncedSmsOverview } from '../services/smsCloud';
import { deviceSmsSyncEnabled } from '../services/deviceAccount';
import { syncIntervalFor } from '../services/syncSchedule';
import { parseSmsActivity } from '../services/smsActivity';
import { useTheme } from '../store/ThemeContext';
import { formatLedgerDate } from '../utils/dateUtils';

const readSms = PermissionsAndroid?.PERMISSIONS?.READ_SMS;

export default function PrivateSmsScreen({ onClose, initialView = 'onlineSpending' }) {
  const { t, i18n } = useTranslation();
  const { C, scale, syncFrequency } = useTheme();
  const { Spacing, Typography } = scaleTheme(scale);
  const insets = useSafeAreaInsets();
  const [permission, setPermission] = useState(null);
  const [messages, setMessages] = useState([]);
  const [total, setTotal] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [expanded, setExpanded] = useState(null);
  const [view, setView] = useState(initialView);
  const [overview, setOverview] = useState(null);
  const [status, setStatus] = useState(null);
  const [working, setWorking] = useState(null);
  const operation = useRef(false);
  const resumeImport = useRef(null);
  const scheduledSync = useRef(null);
  const locale = i18n.language === 'gu' ? 'gu-IN' : 'en-IN';
  const currency = new Intl.NumberFormat(locale, { style: 'currency', currency: 'INR' });
  const secondary = { color: C.textSecondary, fontSize: Typography.sizes.sm };

  const load = async (append = false) => {
    const last = append ? messages[messages.length - 1] : null;
    const { messages: rows, total: count } = await privateSms.listMessages(last?.receivedAt ?? 0, last?.id ?? null, 40);
    setMessages(current => append ? [...current, ...rows] : rows);
    setTotal(count);
    setHasMore((append ? messages.length : 0) + rows.length < count);
  };

  const run = async (name, action) => {
    if (operation.current) return;
    operation.current = true;
    setWorking(name);
    setStatus(null);
    try {
      await action();
    } catch (error) {
      if (name === 'export') {
        setStatus(t('sms.exportError'));
      } else {
        if (error.code === 'SMS_PERMISSION') setPermission('denied');
        setStatus(t(error.code === 'SMS_PERMISSION' ? 'sms.denied' : 'sms.error'));
      }
    } finally {
      operation.current = false;
      setWorking(null);
    }
  };

  useEffect(() => {
    const updatePermission = () => PermissionsAndroid.check(readSms)
      .then(granted => setPermission(current => granted ? 'granted' : current === 'blocked' ? current : 'denied'))
      .catch(() => setPermission('denied'));
    run(initialView === 'messages' ? 'load' : 'overview', async () => {
      const granted = await PermissionsAndroid.check(readSms);
      setPermission(granted ? 'granted' : 'denied');
      if (granted) await privateSms.importInbox();
      await load();
      if (initialView !== 'messages' || deviceSmsSyncEnabled()) await analyze();
    });
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') {
        updatePermission();
        resumeImport.current?.();
      }
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (syncFrequency === 'change' || syncFrequency === 'manual') return undefined;
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') scheduledSync.current?.();
    }, syncIntervalFor(syncFrequency));
    return () => clearInterval(timer);
  }, [syncFrequency]);

  const readInbox = (ask, announce) => run(announce ? 'import' : 'overview', async () => {
    const granted = await PermissionsAndroid.check(readSms);
    if (!granted) {
      if (!ask) return;
      const response = await PermissionsAndroid.request(readSms);
      if (response !== PermissionsAndroid.RESULTS.GRANTED) {
        const blocked = response === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN;
        setPermission(blocked ? 'blocked' : 'denied');
        setStatus(t(blocked ? 'sms.blocked' : 'sms.denied'));
        return;
      }
    }

    setPermission('granted');
    const count = await privateSms.importInbox();
    if (count || total === null) await load();
    const synced = await analyze(announce);
    if (announce && synced) setStatus(count ? t('sms.imported', { count }) : t('sms.noNew'));
  });
  const importMessages = () => readInbox(true, true);
  resumeImport.current = () => readInbox(false, false);

  const exportMessages = () => run('export', async () => {
    const count = await privateSms.exportArchive();
    if (count != null) setStatus(t('sms.exported', { count }));
  });

  const analyze = async (syncNow = false) => {
    const contactCloud = syncNow || syncFrequency === 'change';
    const { overview: next, waiting } = await getSyncedSmsOverview(await readSmsArchive(), deviceSmsSyncEnabled(), setOverview, contactCloud);
    setOverview(next);
    if (waiting) setStatus(t('sms.cloudWaiting'));
    return !waiting;
  };
  const loadOverview = (syncNow = false) => run('overview', () => analyze(syncNow));
  scheduledSync.current = () => loadOverview(true);

  const switchView = next => {
    if (operation.current && working !== 'overview') return;
    setView(next);
    if (next !== 'messages' && !overview) loadOverview();
  };

  const remove = item => run('remove', async () => {
    await privateSms.removeMessage(item.id);
    setOverview(null);
    setMessages(current => current.filter(message => message.id !== item.id));
    setTotal(count => count === null ? null : Math.max(0, count - 1));
    setStatus(t('sms.removed'));
    // Refill a deleted last item so pagination still has an anchor.
    if (messages.length === 1 && hasMore) await load();
  });

  const ignore = sender => Alert.alert(
    t('sms.ignore'),
    t('sms.ignoreConfirm', { sender }),
    [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('sms.ignore'),
        onPress: () => run('ignore', async () => {
          await privateSms.ignoreSender(sender);
          setStatus(t('sms.ignored', { sender }));
        }),
      },
    ],
  );

  const renderMessage = ({ item }) => {
    const isExpanded = item.id === expanded;
    const activity = parseSmsActivity(item);
    const guess = activity?.transaction;
    const amount = activity?.amountPaise != null ? currency.format(activity.amountPaise / 100) : null;
    const service = activity?.spendingDetail && t('sms.spending.details.' + activity.spendingDetail);
    const due = activity?.dueDate && t('sms.spending.due', { date: formatLedgerDate(activity.dueDate, i18n.language) });
    const details = activity;
    const accountLine = details && [
      details.bank,
      details.account && t('sms.' + details.account.kind, { lastDigits: details.account.lastDigits }),
    ].filter(Boolean).join(' · ');

    return (
      <Card padding="md" elevation="none" style={{ marginBottom: Spacing.sm }}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityState={{ expanded: isExpanded }}
          onPress={() => setExpanded(isExpanded ? null : item.id)}
          style={{ gap: Spacing.xs }}
        >
          <Text style={{ color: C.textPrimary, fontSize: Typography.sizes.base, fontWeight: Typography.weights.bold }}>
            {item.sender || t('sms.unknownSender')}
          </Text>
          <Text style={secondary}>
            {new Date(item.receivedAt).toLocaleString(locale)}
          </Text>
          <Text selectable={isExpanded} numberOfLines={isExpanded ? undefined : 2} style={{ color: C.textPrimary, fontSize: Typography.sizes.sm }}>
            {item.body || t('sms.noBody')}
          </Text>
        </TouchableOpacity>
        {activity && activity.kind !== 'balance' && (
          <View style={{ alignItems: 'flex-start', marginTop: Spacing.sm, gap: Spacing.xs }}>
            <Chip label={[service || t('sms.spending.kinds.' + activity.kind), amount].filter(Boolean).join(' · ')}
              icon={activity.kind === 'receipt' ? 'receipt-outline' : 'wallet-outline'} color={C.primary} />
            {service && <Text style={secondary}>{t('sms.spending.kinds.' + activity.kind)}{due ? ' · ' + due : ''}</Text>}
            {!service && due && <Text style={secondary}>{due}</Text>}
            {!!accountLine && <Text style={secondary}>{accountLine}</Text>}
            {details.balances.map(balance => (
              <Text key={balance.kind + ':' + balance.amountPaise} style={secondary}>
                {t('sms.balance.' + balance.kind, { amount: currency.format(balance.amountPaise / 100) })}
              </Text>
            ))}
            {!!guess?.counterparty && isExpanded && (
              <Text style={secondary}>
                {t(guess.direction === 'expense' ? 'sms.paidTo' : 'sms.receivedFrom', { name: guess.counterparty })}
              </Text>
            )}
            {!!guess?.reference && isExpanded && <Text style={secondary}>{t('sms.reference', { reference: guess.reference })}</Text>}
          </View>
        )}
        {isExpanded && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs, marginTop: Spacing.sm }}>
            <Button size="sm" variant="ghost" label={t('sms.remove')} icon="trash-outline" onPress={() => remove(item)} disabled={!!working} />
            {!!item.sender && <Button size="sm" variant="ghost" label={t('sms.ignore')} icon="ban-outline" onPress={() => ignore(item.sender)} disabled={!!working} />}
          </View>
        )}
      </Card>
    );
  };

  const close = () => {
    if (working !== 'export') onClose();
  };

  return (
    <Modal visible statusBarTranslucent onRequestClose={close} animationType="slide">
      <View style={{ flex: 1, backgroundColor: C.bg, paddingBottom: insets.bottom }}>
        <ScreenHeader title={t('sms.title')} subtitle={total === null ? t('sms.localOnly') : t('sms.archiveCount', { count: total })} onBack={close}
          rightIcon={view === 'messages' ? undefined : 'refresh-outline'} rightLabel={t('sms.read')}
          onRightPress={view === 'messages' ? undefined : importMessages} />
        <View style={{ width: '100%', maxWidth: Layout.contentWidth, alignSelf: 'center', flex: 1 }}>
          <SegmentedControl wrap value={view} onChange={switchView}
            style={{ marginHorizontal: Spacing.base, marginVertical: Spacing.sm }}
            options={['onlineSpending','messages','banks','accounts'].map(name => [name, t('sms.' + name)])} />
          {!!status && view !== 'messages' && <Text accessibilityLiveRegion="polite"
            style={{ ...secondary, marginHorizontal: Spacing.base, marginBottom: Spacing.sm }}>{status}</Text>}
          {view === 'messages' ? <>
          <View style={{ paddingHorizontal: Spacing.base, paddingBottom: Spacing.base, gap: Spacing.sm }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
              <Button label={t('sms.read')} icon="download-outline" onPress={importMessages}
                loading={working === 'import'} disabled={!!working} style={{ flexGrow: 1, flexBasis: 140 }} />
              <Button label={t('sms.export')} icon="save-outline" variant="secondary" onPress={exportMessages}
                loading={working === 'export'} disabled={!!working || total === null} style={{ flexGrow: 1, flexBasis: 140 }} />
            </View>
            {permission !== null && permission !== 'granted' && (
              <Text style={secondary}>{t('sms.permissionPrompt')}</Text>
            )}
            {permission === 'blocked' && (
              <Button label={t('sms.openSettings')} size="sm" variant="ghost"
                onPress={() => run('settings', () => Linking.openSettings())} disabled={!!working} />
            )}
            {!!status && <Text accessibilityLiveRegion="polite" style={secondary}>{status}</Text>}
          </View>
          <FlatList
            data={messages}
            renderItem={renderMessage}
            keyExtractor={item => item.id}
            contentContainerStyle={{ paddingHorizontal: Spacing.base, paddingBottom: Spacing.sm }}
            ListEmptyComponent={working !== 'load' ? <EmptyState icon="chatbox-ellipses-outline" title={t('sms.empty')} /> : null}
            ListFooterComponent={hasMore ? (
              <Button label={t('sms.loadMore')} variant="secondary" onPress={() => run('more', () => load(true))} loading={working === 'more'} disabled={!!working} />
            ) : null}
          />
          </> : view === 'onlineSpending' ? (
            <OnlineSmsSpending overview={overview} loading={working === 'overview' || working === 'import'} onRetry={() => loadOverview(true)}
              onRead={importMessages} />
          ) : (
            <SmsMoneyOverview key={view} view={view} overview={overview} loading={working === 'overview' || working === 'import'} onRetry={() => loadOverview(true)} />
          )}
        </View>
      </View>
    </Modal>
  );
}
