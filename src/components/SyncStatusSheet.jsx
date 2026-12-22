import React from 'react';
import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { scaleTheme } from '../constants/theme';
import { useTheme } from '../store/ThemeContext';
import { Button, Card, Sheet } from './common';

export default function SyncStatusSheet({ records, tasks, onRetry, onReview, onClose }) {
  const { t, i18n } = useTranslation();
  const { C, scale, syncFrequency } = useTheme();
  const { Typography, Spacing } = scaleTheme(scale);
  const rows = [[t('ui.syncLedger'), records], [t('ui.syncTasks'), tasks]];
  const working = rows.some(([, state]) => state.status === 'syncing');
  const formatTime = value => new Date(value).toLocaleTimeString(i18n.language, {
    hour: 'numeric', minute: '2-digit',
  });
  const secondary = { color: C.textSecondary, fontSize: Typography.sizes.sm };

  return (
    <Sheet visible title={t('ui.syncTitle')} onClose={onClose}>
      <View style={{ gap: Spacing.md }}>
        <Card padding="sm" elevation="none">
          {rows.map(([label, state], index) => (
            <View key={label} style={{
              flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between',
              gap: Spacing.xs, paddingVertical: Spacing.sm, borderTopColor: C.divider, borderTopWidth: index ? 1 : 0,
            }}>
              <View style={{ flex: 1, minWidth: 100 }}>
                <Text style={{ color: C.textPrimary, fontSize: Typography.sizes.base, fontWeight: Typography.weights.bold }}>{label}</Text>
                <Text accessibilityLiveRegion="polite" style={secondary}>{t('navigation.sync_' + state.status)}</Text>
              </View>
              {!!state.lastSyncedAt && <Text style={secondary}>{t('ui.syncChecked', { time: formatTime(state.lastSyncedAt) })}</Text>}
            </View>
          ))}
        </Card>
        {!!records.blocked && <Text style={secondary}>{t('ui.syncPending')}</Text>}
        {tasks.status === 'conflict' && <Text style={secondary}>{t('ui.syncTaskConflict')}</Text>}
        {!!records.conflicts && <Button label={t('ui.syncReview')} onPress={onReview} variant="secondary" />}
        <Button label={t('ui.syncNow')} icon="sync-outline" disabled={working} onPress={onRetry} />
        <Text style={secondary}>{t('settings.syncFrequency') + ' · ' + t('settings.syncMode_' + syncFrequency)}</Text>
      </View>
    </Sheet>
  );
}
