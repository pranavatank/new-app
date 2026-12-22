import React, { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button, Sheet } from './common';
import { scaleTheme } from '../constants/theme';
import { getActiveLedger } from '../db/schema';
import { useTheme } from '../store/ThemeContext';
import useAppStore, { runLedgerOperation } from '../store/useAppStore';
import { captureCloudBackup, createJSONBackup, restoreCloudBackup, shareJSONBackup } from '../services/backupService';
import {
  cloudBackupConfigured, downloadCloudBackup, getCloudAccount, getCloudBackup, uploadCloudBackup,
} from '../services/cloudBackup';

const errorKeys = new Set([
  'connectionFailed', 'signInFailed', 'sessionExpired', 'backupChanged', 'backupTooLarge', 'wrongLedger',
]);

export default function CloudBackupSheet({ onClose, onRestored }) {
  const { t, i18n } = useTranslation();
  const { C, scale } = useTheme();
  const { Spacing, Typography } = scaleTheme(scale);
  const [ledger] = useState(getActiveLedger);
  const [account, setAccount] = useState(getCloudAccount);
  const [backup, setBackup] = useState(undefined);
  const [busy, setBusy] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const [status, setStatus] = useState(null);
  const [recoveryFile, setRecoveryFile] = useState(null);
  const running = useRef(false);
  const ledgerName = t(`cloudBackup.${ledger}`);
  const date = backup && new Date(backup.updated_at).toLocaleString(i18n.language);
  const textStyle = { color: C.textSecondary, fontSize: Typography.sizes.sm };

  async function perform(action, task) {
    if (running.current) return;
    running.current = true;
    setBusy(action);
    setStatus(null);
    try {
      await task();
    } catch (error) {
      if (error.code === 'sessionExpired') setAccount(null);
      if (error.code === 'sessionExpired' || error.code === 'backupChanged') setBackup(undefined);
      const key = errorKeys.has(error.code) ? error.code : 'requestFailed';
      setStatus({ key, failed: true });
    } finally {
      running.current = false;
      setBusy(null);
    }
  }

  const readBackup = () => perform('read', async () => setBackup(await getCloudBackup(ledger)));

  useEffect(() => {
    if (account) readBackup();
  }, []);

  const commit = () => {
    const action = confirmation;
    setConfirmation(null);
    return perform(action, () => runLedgerOperation(async () => {
      if (getActiveLedger() !== ledger) throw Object.assign(new Error(), { code: 'wrongLedger' });
      if (action === 'upload') {
        const snapshot = await captureCloudBackup();
        setBackup(await uploadCloudBackup(ledger, snapshot, backup?.revision ?? null));
        setStatus({ key: 'saved' });
      } else {
        const snapshot = await downloadCloudBackup(ledger, backup.revision);
        await restoreCloudBackup(snapshot, async () => setRecoveryFile(await createJSONBackup()));
        useAppStore.getState().refreshDayData();
        onRestored();
        setStatus({ key: 'restored' });
      }
    }));
  };

  return (
    <Sheet visible title={t('cloudBackup.title')} onClose={() => { if (!running.current) onClose(); }}>
      <View style={{ gap: Spacing.sm, paddingBottom: Spacing.sm }}>
        <Text style={[textStyle, { color: C.textPrimary, fontWeight: Typography.weights.bold }]}>{ledgerName}</Text>
        <Text style={textStyle}>{t('cloudBackup.photoNotice')}</Text>
        {!cloudBackupConfigured ? (
          <Text style={textStyle}>{t('cloudBackup.notConfigured')}</Text>
        ) : !account ? (
          <Text style={textStyle}>{t('cloudBackup.sessionExpired')}</Text>
        ) : confirmation ? (
          <>
            <Text style={textStyle}>
              {t(`cloudBackup.${confirmation === 'restore' ? 'confirmRestore' : backup ? 'confirmReplace' : 'confirmUpload'}`, { ledger: ledgerName, date })}
            </Text>
            {confirmation === 'restore' && ledger === 'family' &&
              <Text style={[textStyle, { color: C.warning }]}>{t('ui.sharedLedgerWarning')}</Text>}
            <Button label={t(`cloudBackup.${confirmation}`)} onPress={commit}
              variant={confirmation === 'restore' ? 'danger' : 'primary'} />
            <Button label={t('common.cancel')} onPress={() => setConfirmation(null)} variant="ghost" />
          </>
        ) : (
          <>
            <Text style={textStyle}>{account.phone}</Text>
            <Text style={textStyle}>
              {backup ? t('cloudBackup.lastBackup', { date }) : backup === null ? t('cloudBackup.noBackup') : t('cloudBackup.unknownBackup')}
            </Text>
            <Button label={t('cloudBackup.upload')} onPress={() => { setStatus(null); setConfirmation('upload'); }}
              loading={busy === 'upload'} disabled={!!busy || backup === undefined} />
            <Button label={t('cloudBackup.restore')} onPress={() => { setStatus(null); setConfirmation('restore'); }}
              loading={busy === 'restore'} disabled={!!busy || !backup} variant="secondary" />
            {!!recoveryFile && <Button label={t('cloudBackup.shareRecovery')}
              onPress={() => perform('share', () => shareJSONBackup(recoveryFile))} disabled={!!busy} variant="secondary" />}
            <Button label={t('cloudBackup.refresh')} onPress={readBackup} loading={busy === 'read'} disabled={!!busy} variant="ghost" />
          </>
        )}
        {!!status && (
          <Text accessibilityLiveRegion="polite" style={[textStyle, { color: status.failed ? C.expense : C.income }]}>
            {t(`cloudBackup.${status.key}`)}
          </Text>
        )}
      </View>
    </Sheet>
  );
}
