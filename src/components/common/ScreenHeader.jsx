import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { LinearGradient } from 'expo-linear-gradient';
import { Layout, scaleTheme } from '../../constants/theme';
import { useLedgerAccount } from '../../store/LedgerAccountContext';
import { useTheme } from '../../store/ThemeContext';
import IconButton from './IconButton';

const syncIcons = {
  synced: ['cloud-done-outline', 'success'],
  offline: ['cloud-offline-outline', 'warning'],
  conflict: ['alert-circle-outline', 'danger'],
  blocked: ['time-outline', 'warning'],
  accountMismatch: ['person-circle-outline', 'danger'],
  unavailable: ['cloud-offline-outline', 'textMuted'],
  signedOut: ['cloud-outline', 'textSecondary'],
  syncing: ['sync-outline', 'primary'],
  waiting: ['cloud-outline', 'textSecondary'],
};

export default function ScreenHeader({ title, subtitle, onBack, rightIcon, rightLabel, onRightPress, actions, showSync, style }) {
  const { C, scale } = useTheme();
  const { t } = useTranslation();
  const { Typography, Spacing } = scaleTheme(scale);
  const insets = useSafeAreaInsets();
  const { syncStatus, onSync } = useLedgerAccount() ?? {};
  const [syncIcon, syncColor] = syncIcons[syncStatus] ?? syncIcons.unavailable;

  return (
    <LinearGradient colors={C.gradients.chrome} style={[styles.surface, {
      backgroundColor: C.bg, borderBottomColor: C.border, paddingTop: insets.top,
      paddingLeft: insets.left, paddingRight: insets.right,
    }, style]}>
      <View style={[styles.row, { paddingVertical: Spacing.sm, paddingHorizontal: Spacing.base, gap: Spacing.sm }]}>
        {onBack && <IconButton icon="chevron-back" label={t('common.back')} onPress={onBack} variant="quiet" />}
        <View style={styles.title}>
          <Text accessibilityRole="header" style={{ color: C.textPrimary, fontSize: Typography.sizes.xl, fontWeight: Typography.weights.heavy }}>
            {title}
          </Text>
          {!!subtitle && <Text style={{ color: C.textSecondary, fontSize: Typography.sizes.sm, marginTop: 2 }}>{subtitle}</Text>}
        </View>
        {rightIcon && onRightPress && <IconButton icon={rightIcon} label={rightLabel} onPress={onRightPress} />}
        {(actions || (showSync && onSync)) && <View style={[styles.actions, { gap: Spacing.xs }]}>
          {actions}
          {showSync && onSync && <IconButton icon={syncIcon} color={C[syncColor]} variant="quiet"
            label={t('navigation.sync') + ' · ' + t('navigation.sync_' + syncStatus)} onPress={onSync}
            busy={syncStatus === 'syncing'} />}
        </View>}
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  surface: { borderBottomWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', width: '100%', maxWidth: Layout.contentWidth, minHeight: 60, alignSelf: 'center' },
  title: { flex: 1, minWidth: 0 },
  actions: { flexDirection: 'row', alignItems: 'center', flexShrink: 1, maxWidth: '55%' },
});
