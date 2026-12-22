import ScreenScrollView from '../components/common/ScreenScrollView';
import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  Image,
  Linking,
  Platform,
  Switch,
} from "react-native";
import { useTranslation } from "react-i18next";
import { useFocusEffect, useNavigation, useRoute } from "@react-navigation/native";
import Constants from "expo-constants";
import AntDesign from "@expo/vector-icons/AntDesign";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Layout, scaleTheme } from "../constants/theme";
import { useTheme } from "../store/ThemeContext";
import { runLedgerOperation } from "../store/useAppStore";
import { SUPPORTED_LANGUAGES } from "../i18n";
import { exportToExcel, importFromExcel } from "../services/excelService";
import { createJSONBackup, exportToJSON, importFromJSON } from "../services/backupService";
import { exportToPDF } from "../services/pdfService";
import { getActiveLedger, getDB } from "../db/schema";
import { isTaskSyncBound } from "../db/taskSync";
import { getLockerOpeningBalance } from "../db/queries";
import LedgerEntryForm from "../components/ledger/LedgerEntryForm";
import { money } from "../components/ledger/LedgerEntryRow";
import PrivateSmsScreen from "../components/PrivateSms";
import CloudBackupSheet from "../components/CloudBackupSheet";
import FamilyAccountPanel from "../components/FamilyAccountPanel";
import LedgerSelector from "../components/LedgerSelector";
import { useLedgerAccount } from "../store/LedgerAccountContext";
import { privateSms } from "../services/privateSms";
import { deviceBiometricsEnabled, deviceLocalUnlockEnabled, deviceSmsSyncEnabled, hasDeviceBiometrics,
  updateDeviceBiometrics, updateDeviceLocalUnlock, updateDeviceSmsSync } from "../services/deviceAccount";
import { syncFrequencies } from "../services/syncSchedule";
import {
  Card,
  Button,
  Chip,
  Sheet,
  Row,
  SectionHeader,
  SegmentedControl,
  ScreenHeader,
} from "../components/common";

// ── Main Settings Screen ──────────────────────────────────────────────────────

export default function SettingsScreen() {
  const {
    C,
    isDark,
    themeMode,
    changeThemeMode,
    language,
    changeLanguage,
    scale,
    changeScale,
    showMileage,
    toggleMileage,
    syncFrequency,
    changeSyncFrequency,
  } = useTheme();
  const { Typography, Spacing, Radius } = scaleTheme(scale);
  const { t, i18n } = useTranslation();
  const navigation = useNavigation();
  const route = useRoute();
  const { ledger, changeLedger, family, applyFamily, phone, onSignOut, onSync } = useLedgerAccount();
  const [showFamily, setShowFamily] = useState(false);
  const [showDataOptions, setShowDataOptions] = useState(false);
  const [showSyncFrequency, setShowSyncFrequency] = useState(false);
  const [savingFrequency, setSavingFrequency] = useState(false);
  const accountLabels = language === 'gu'
    ? { account: 'ખાતું અને હિસાબ', family: 'કુટુંબ સાથે શેર કરો', signOut: 'સાઇન આઉટ', confirm: 'આ ફોન પરથી સાઇન આઉટ કરવું છે?' }
    : { account: 'Account and ledger', family: 'Family sharing', signOut: 'Sign out', confirm: 'Sign out on this phone?' };
  const [loading, setLoading] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [showCloudBackup, setShowCloudBackup] = useState(false);
  const [showDeveloperModal, setShowDeveloperModal] = useState(false);
  const [showAboutModal, setShowAboutModal] = useState(false);
  const [showLockerOpening, setShowLockerOpening] = useState(false);
  const [opening, setOpening] = useState(null);
  const [smsEnabled, setSmsEnabled] = useState(false);
  const [smsReady, setSmsReady] = useState(false);
  const [savingSmsSetting, setSavingSmsSetting] = useState(false);
  const [showPrivateSms, setShowPrivateSms] = useState(false);
  const [smsSync, setSmsSync] = useState(deviceSmsSyncEnabled);
  const [savingSmsSync, setSavingSmsSync] = useState(false);
  const [biometricsAvailable, setBiometricsAvailable] = useState(null);
  const [biometricsEnabled, setBiometricsEnabled] = useState(false);
  const [updatingBiometrics, setUpdatingBiometrics] = useState(false);
  const [localUnlock, setLocalUnlock] = useState(deviceLocalUnlockEnabled);
  const ledgerName = t(ledger === 'family' ? 'ui.familyLedger' : 'ui.personalLedger');
  const impact = [
    t('ui.selectedLedgerWarning', { ledger: ledgerName }),
    ledger === 'family' && family?.id ? t('ui.sharedLedgerWarning') : null,
  ].filter(Boolean).join('\n\n');
  const loadOpening = useCallback(() => {
    try { setOpening(getLockerOpeningBalance()); } catch { setOpening(null); }
  }, []);
  useFocusEffect(useCallback(() => { loadOpening(); }, [loadOpening]));
  useFocusEffect(useCallback(() => {
    if (!phone || Platform.OS === 'web') return undefined;
    let active = true;
    setLocalUnlock(deviceLocalUnlockEnabled());
    setBiometricsEnabled(deviceBiometricsEnabled());
    hasDeviceBiometrics().then(available => {
      if (active) setBiometricsAvailable(available);
    }).catch(() => {
      if (active) setBiometricsAvailable(false);
    });
    return () => { active = false; };
  }, [phone]));
  const changeBiometrics = async enabled => {
    setUpdatingBiometrics(true);
    try {
      await updateDeviceBiometrics(enabled, t('settings.biometric'), t('common.cancel'));
      setBiometricsEnabled(deviceBiometricsEnabled());
    } catch {
      Alert.alert(t('settings.biometric'), t('settings.biometricError'));
    } finally {
      setUpdatingBiometrics(false);
    }
  };
  const changeLocalUnlock = async enabled => {
    setUpdatingBiometrics(true);
    try {
      if (!await updateDeviceLocalUnlock(enabled)) throw new Error('Device account changed');
      setLocalUnlock(deviceLocalUnlockEnabled());
      setBiometricsEnabled(deviceBiometricsEnabled());
    } catch {
      Alert.alert(t('settings.localUnlock'), t('settings.preferenceError'));
    } finally {
      setUpdatingBiometrics(false);
    }
  };
  const chooseSyncFrequency = async value => {
    setSavingFrequency(true);
    try {
      if (!await changeSyncFrequency(value)) {
        Alert.alert(t('settings.syncFrequency'), t('settings.preferenceError'));
        return;
      }
      setShowSyncFrequency(false);
    } finally {
      setSavingFrequency(false);
    }
  };
  React.useEffect(() => {
    if (route.params?.openCloudBackup) {
      setShowCloudBackup(true);
      navigation.setParams({ openCloudBackup: false });
    }
  }, [route.params?.openCloudBackup, navigation]);
  React.useEffect(() => {
    if (route.params?.openFamily) {
      if (phone) setShowFamily(true);
      navigation.setParams({ openFamily: false });
    }
    if (route.params?.openPrivateSms && smsReady) {
      if (privateSms && smsEnabled) setShowPrivateSms(true);
      else if (privateSms) Alert.alert(t('ui.smsTools'), t('sms.toggleSub'), [{ text: t('common.ok') }]);
      navigation.setParams({ openPrivateSms: false });
    }
  }, [route.params?.openFamily, route.params?.openPrivateSms, navigation, phone, smsEnabled, smsReady, t]);
  useFocusEffect(useCallback(() => {
    if (!privateSms) return undefined;
    let active = true;
    privateSms.getEnabled().then(enabled => {
      if (active) {
        setSmsEnabled(enabled);
        setSmsReady(true);
      }
    }).catch(() => {
      if (active) {
        setSmsReady(false);
        navigation.setParams({ openPrivateSms: false });
        Alert.alert(t('sms.title'), t('sms.error'));
      }
    });
    return () => { active = false; };
  }, [navigation, t]));

  const changeSmsSetting = async enabled => {
    setSavingSmsSetting(true);
    try {
      await privateSms.setEnabled(enabled);
      setSmsEnabled(enabled);
    } catch {
      Alert.alert(t('sms.title'), t('sms.error'));
    } finally {
      setSavingSmsSetting(false);
    }
  };
  const changeSmsSync = async enabled => {
    setSavingSmsSync(true);
    try {
      if (await updateDeviceSmsSync(enabled)) setSmsSync(enabled);
    } catch {
      Alert.alert(t('sms.title'), t('sms.cloudWaiting'));
    } finally {
      setSavingSmsSync(false);
    }
  };

  const handleExport = async (type) => {
    setShowExportModal(false);
    try {
      setLoading(true);
      await runLedgerOperation(async () => {
        if (type === "json") {
          const fileName = await exportToJSON();
          Alert.alert("✅ Success", `JSON backup exported: ${fileName}`);
        } else if (type === "excel") {
          const fileName = await exportToExcel();
          Alert.alert("✅ Success", `Excel exported: ${fileName}`);
        } else if (type === "pdf") {
          const now = new Date();
          const fileName = await exportToPDF(now.getFullYear(), now.getMonth() + 1);
          Alert.alert("✅ Success", `PDF analytics exported: ${fileName}`);
        }
      });
    } catch (error) {
      Alert.alert("❌ Error", error.message);
    } finally {
      setLoading(false);
    }
  };

  const handleImport = async (type) => {
    setShowImportModal(false);
    Alert.alert(
      t(type === 'json' ? 'book.restoreTitle' : 'book.mergeTitle'),
      impact + '\n\n' + t(type === 'json' ? 'book.restoreWarning' : 'book.mergeWarning'),
      [
        { text: t('common.cancel'), style: "cancel" },
        {
          text: t(type === 'json' ? 'book.restoreAction' : 'book.mergeAction'),
          style: type === 'json' ? 'destructive' : 'default',
          onPress: async () => {
            try {
              setLoading(true);
              const result = await runLedgerOperation(() => {
                if (getActiveLedger() !== ledger) throw new Error(t('ui.ledgerChanged'));
                return type === 'json' ? importFromJSON(createJSONBackup) : importFromExcel(createJSONBackup);
              });
              if (result) {
                loadOpening();
                Alert.alert(
                  t(type === 'json' ? 'book.restoreDone' : 'book.mergeDone'),
                  `Imported:\n• ${result.days} days\n• ${result.expenses} expenses\n• ${result.tasks} tasks\n• ${result.notes} notes\n• ${result.places} places\n• ${result.categories || 0} categories`,
                );
              }
            } catch (error) {
              Alert.alert("❌ Error", error.message);
            } finally {
              setLoading(false);
            }
          },
        },
      ],
    );
  };

  const handleClearAllData = () => {
    const protectTasks = isTaskSyncBound();
    Alert.alert(
      t('ui.clearLedger'),
      impact + '\n\n' + (protectTasks ? t('settings.clearDataBoundConfirm') : t('settings.clearDataConfirm')),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('ui.clearLedger'),
          style: "destructive",
          onPress: async () => {
            try {
              setLoading(true);
              const fileName = await runLedgerOperation(async () => {
                if (getActiveLedger() !== ledger) throw new Error(t('ui.ledgerChanged'));
                const savedFile = await exportToJSON();
                const db = getDB();
                const preserveSyncedTasks = isTaskSyncBound();
                try {
                  db.execSync(`BEGIN TRANSACTION;
                  DELETE FROM expenses;
                  DELETE FROM notes;
                  DELETE FROM day_places;
                  ${preserveSyncedTasks ? "" : "DELETE FROM tasks;"}
                  DELETE FROM ledger_movements;
                  DELETE FROM purchases;
                  DELETE FROM ledger_settings;
                  DELETE FROM recurring_expenses;
                  DELETE FROM vehicle_records;
                  DELETE FROM days;
                  COMMIT;`);
                } catch (error) {
                  try { db.execSync('ROLLBACK;'); } catch (_) {}
                  throw error;
                }
                return savedFile;
              });
              loadOpening();
              Alert.alert(
                "✅ Complete",
                `Backup saved: ${fileName}\n\nAll data cleared.`,
              );
            } catch (error) {
              Alert.alert("❌ Error", error.message);
            } finally {
              setLoading(false);
            }
          },
        },
      ],
    );
  };

  const handleLanguageChange = (code) => {
    if (code === language) return;
    changeLanguage(code);
  };

  const handleScaleChange = (newScale) => {
    if (newScale === scale) return;
    changeScale(newScale);
  };

  const Divider = () => (
    <View style={{ height: 1, backgroundColor: C.divider }} />
  );

  return (
    <View style={[s.root, { backgroundColor: C.bg }]}>

      <ScreenHeader
        title={t("nav.settings")}
        onBack={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('FamilyTools')}
      />
      {showPrivateSms && smsEnabled && (
        <PrivateSmsScreen onClose={() => setShowPrivateSms(false)} />
      )}
      {showCloudBackup && <CloudBackupSheet onClose={() => setShowCloudBackup(false)} onRestored={loadOpening} />}
      {showSyncFrequency && <Sheet visible title={t('settings.syncFrequency')} onClose={() => setShowSyncFrequency(false)}>
        <Text style={{ color: C.textSecondary, fontSize: Typography.sizes.sm, marginBottom: Spacing.md }}>{t('settings.syncFrequencySub')}</Text>
        <View style={{ gap: Spacing.xs }}>
          {syncFrequencies.map(value => <Button key={value} label={t('settings.syncMode_' + value)}
            icon={value === syncFrequency ? 'checkmark' : undefined}
            variant={value === syncFrequency ? 'secondary' : 'ghost'} disabled={savingFrequency}
            accessibilityState={{ selected: value === syncFrequency }} onPress={() => chooseSyncFrequency(value)} />)}
        </View>
      </Sheet>}
      {showFamily && <Sheet visible title={accountLabels.family} onClose={() => setShowFamily(false)}>
        <FamilyAccountPanel family={family} onFamilyChanged={applyFamily} />
      </Sheet>}

      <ScreenScrollView
        style={s.scroll}
        contentContainerStyle={{ width: "100%", maxWidth: Layout.contentWidth, alignSelf: "center", padding: Spacing.base }}
        showsVerticalScrollIndicator={false}
      >
        <SectionHeader title={accountLabels.account} icon="person-circle-outline" color={C.primary} />
        <Card padding="sm" elevation="none" style={{ gap: Spacing.xs }}>
          <Text style={{ marginVertical: Spacing.xs, color: C.textSecondary, fontSize: Typography.sizes.sm }}>
            {t('ui.activeLedger', { ledger: ledgerName })}
          </Text>
          <LedgerSelector ledger={ledger} onSelect={changeLedger} familyAvailable={!phone || !!family?.id} />
          {!!phone && <>
            <Row icon="people-outline" label={accountLabels.family}
              subtitle={!family?.id ? t('ui.familySetupHint') : undefined} onPress={() => setShowFamily(true)} />
            {Platform.OS !== 'web' && <>
              <Row icon="lock-closed-outline" label={t('settings.localUnlock')} subtitle={t('settings.localUnlockSub')}
                right={<Switch accessibilityLabel={t('settings.localUnlock')} value={localUnlock} disabled={updatingBiometrics}
                  trackColor={{ false: C.border, true: C.primarySoft }} thumbColor={localUnlock ? C.primary : C.bgCard}
                  onValueChange={changeLocalUnlock} />} />
              {localUnlock && <Row icon="finger-print-outline" label={t('settings.biometric')}
              subtitle={t(biometricsAvailable === false ? 'settings.biometricUnavailable' : 'settings.biometricSub')}
              right={<Switch accessibilityLabel={t('settings.biometric')} value={biometricsEnabled}
                disabled={updatingBiometrics || biometricsAvailable !== true && !biometricsEnabled}
                trackColor={{ false: C.border, true: C.primarySoft }}
                thumbColor={biometricsEnabled ? C.primary : C.bgCard}
                onValueChange={changeBiometrics} />} />}
            </>}
            <Row icon="log-out-outline" label={accountLabels.signOut} subtitle={phone}
              onPress={() => Alert.alert(accountLabels.signOut, accountLabels.confirm, [
                { text: t('common.cancel'), style: 'cancel' },
                { text: accountLabels.signOut, style: 'destructive', onPress: onSignOut },
              ])} />
          </>}
        </Card>
        {onSync && <>
          <SectionHeader title={t('settings.dataSync')} icon="sync-outline" color={C.primary} style={{ marginTop: Spacing.lg }} />
          <Card padding="sm" elevation="none">
            <Row icon="time-outline" label={t('settings.syncFrequency')} subtitle={t('settings.syncMode_' + syncFrequency)}
              onPress={() => setShowSyncFrequency(true)} />
            <Row icon="cloud-outline" label={t('ui.syncNow')} onPress={onSync} />
          </Card>
        </>}
        <SectionHeader title={t("settings.cashBook")} icon="wallet-outline" color={C.primary} style={{ marginTop: Spacing.lg }} />
        <Card padding="sm" elevation="none" style={{ backgroundColor: C.skyBg, borderWidth: 0 }}>
          <Row icon="lock-closed-outline" iconColor={C.primary} label={t("ledger.add_locker_opening")}
            subtitle={opening == null ? t("settings.openingNotSet") : t("settings.openingAmount", { amount: money(opening, i18n.language) })}
            onPress={() => setShowLockerOpening(true)} />
          <Row icon="repeat-outline" iconColor={C.online} label={t("recurring.title")}
            subtitle={t("recurring.settingsSub")} onPress={() => navigation.navigate("Recurring")} />
        </Card>

        {!!privateSms && (
          <>
            <SectionHeader title={t('sms.title')} icon="chatbox-ellipses-outline" color={C.primary}
              style={{ marginTop: Spacing.lg }} />
            <Card padding="sm" elevation="none">
              <Row icon="lock-closed-outline" label={t('sms.toggle')} subtitle={t('sms.toggleSub')}
                right={<Switch accessibilityLabel={t('sms.toggle')} value={smsEnabled}
                  disabled={!smsReady || savingSmsSetting} onValueChange={changeSmsSetting}
                  trackColor={{ false: C.border, true: C.primarySoft }}
                  thumbColor={smsEnabled ? C.primary : C.bgCard} />} />
              {smsEnabled && <Row icon="chatbox-ellipses-outline" label={t('sms.open')}
                onPress={() => setShowPrivateSms(true)} />}
              {smsEnabled && !!phone && <Row icon="cloud-upload-outline" label={t('sms.cloudToggle')} subtitle={t('sms.cloudToggleSub')}
                right={<Switch accessibilityLabel={t('sms.cloudToggle')} value={smsSync}
                  disabled={savingSmsSync} onValueChange={changeSmsSync}
                  trackColor={{ false: C.border, true: C.primarySoft }}
                  thumbColor={smsSync ? C.primary : C.bgCard} />} />}
            </Card>
          </>
        )}

        {/* ── APPEARANCE ── */}
        <SectionHeader
          title={t("settings.appearance")}
          icon={isDark ? "moon" : "sunny"}
          color={isDark ? C.primarySoft : C.warning}
          style={{ marginTop: Spacing.lg }}
        />
        <Card padding="md" elevation="none" style={{ borderWidth: 0, gap: Spacing.sm }}>
          <SegmentedControl value={themeMode} onChange={changeThemeMode} options={[
            ['system', t('settings.systemMode')], ['light', t('settings.lightMode')], ['dark', t('settings.darkMode')],
          ]} />
          <Text style={{ color: C.textSecondary, fontSize: Typography.sizes.sm }}>
            {t(themeMode === "system" ? "settings.systemModeSub" : isDark ? "settings.darkModeSub" : "settings.lightModeSub")}
          </Text>
        </Card>

        {/* ── TEXT SIZE ── */}
        <SectionHeader
          title={t("settings.textSize")}
          icon="text-outline"
          color={C.iconSettings}
          style={{ marginTop: Spacing.xl }}
        />
        <Card style={{ marginTop: 0 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm }}>
            {[
              { value: 0.9, label: t("settings.textSmall") },
              { value: 1.0, label: t("settings.textMedium") },
              { value: 1.1, label: t("settings.textLarge") },
              { value: 1.25, label: t("settings.textExtraLarge") },
            ].map(({ value, label }) => {
              const active = scale === value;
              return (
                <TouchableOpacity
                  key={value}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={[
                    st.segBtn,
                    {
                      borderColor: active ? C.primary : C.border,
                      backgroundColor: active ? C.primaryDim : C.transparent,
                      paddingVertical: Spacing.sm,
                      borderRadius: Radius.lg,
                      gap: 4,
                      flexBasis: '44%',
                      minHeight: Layout.touchTarget,
                    },
                  ]}
                  onPress={() => handleScaleChange(value)}
                  activeOpacity={0.8}
                >
                  <Text
                    style={{
                      fontSize: Typography.sizes.base,
                      fontWeight: Typography.weights.bold,
                      color: active ? C.primary : C.textPrimary,
                      textAlign: 'center',
                    }}
                  >
                    {label}
                  </Text>
                  {active && (
                    <View
                      style={{
                        width: 6,
                        height: 6,
                        borderRadius: 3,
                        backgroundColor: C.primary,
                      }}
                    />
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        </Card>

        {/* ── LANGUAGE ── */}
        <SectionHeader
          title={t("settings.language")}
          icon="language-outline"
          color={C.iconSettings}
          style={{ marginTop: Spacing.xl }}
        />
        <Card style={{ marginTop: 0 }}>
          <View style={{ flexDirection: "row", gap: Spacing.sm }}>
            {Object.entries(SUPPORTED_LANGUAGES).map(([code, meta]) => {
              const active = language === code;
              return (
                <TouchableOpacity
                  key={code}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={[
                    st.segBtn,
                    {
                      borderColor: active ? C.primary : C.border,
                      backgroundColor: active ? C.primaryDim : C.transparent,
                      paddingVertical: Spacing.sm,
                      borderRadius: Radius.lg,
                      gap: 4,
                    },
                  ]}
                  onPress={() => handleLanguageChange(code)}
                  activeOpacity={0.8}
                >
                  <Text
                    style={{
                      fontSize: Typography.sizes.sm,
                      fontWeight: Typography.weights.semibold,
                      color: active ? C.primary : C.textPrimary,
                    }}
                  >
                    {meta.nativeLabel}
                  </Text>
                  {active && (
                    <View
                      style={{
                        width: 6,
                        height: 6,
                        borderRadius: 3,
                        backgroundColor: C.primary,
                      }}
                    />
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        </Card>

        {/* ── DATA ── */}
        <SectionHeader
          title={t('ui.backupsAndData')}
          icon="server-outline"
          color={C.iconSettings}
          style={{ marginTop: Spacing.xl }}
        />
        <Card padding="none" style={{ paddingHorizontal: Spacing.base }}>
          <Row icon="folder-open-outline"
            label={t(showDataOptions ? 'ui.hideDataOptions' : 'ui.showDataOptions')}
            accessibilityState={{ expanded: showDataOptions }}
            onPress={() => setShowDataOptions(value => !value)}
            right={<Ionicons name={showDataOptions ? 'chevron-up' : 'chevron-down'} color={C.textSecondary} size={18} />} />
          {showDataOptions && <>
          <Divider />
          {Platform.OS !== "web" && <>
            <Row
              icon="cloud-outline"
              iconColor={C.online}
              label={t("cloudBackup.title")}
              onPress={loading ? undefined : () => setShowCloudBackup(true)}
            />
            <Divider />
          </>}
          <Row
            icon="cloud-upload-outline"
            iconColor={C.income}
            label={t("settings.export")}
            subtitle={t("settings.exportSub")}
            onPress={loading ? undefined : () => setShowExportModal(true)}
            right={
              loading ? <ActivityIndicator color={C.primary} /> : undefined
            }
          />
          <Divider />
          <Row
            icon="cloud-download-outline"
            iconColor={C.online}
            label={t("settings.import")}
            subtitle={t("settings.importSub")}
            onPress={loading ? undefined : () => setShowImportModal(true)}
            right={
              loading ? <ActivityIndicator color={C.primary} /> : undefined
            }
          />
          <Divider />
          <Row
            icon="trash-outline"
            danger
            label={t('ui.clearLedger')}
            subtitle={isTaskSyncBound() ? t("settings.clearDataBoundSub") : t("settings.clearDataSub")}
            onPress={loading ? undefined : handleClearAllData}
            right={
              loading ? <ActivityIndicator color={C.primary} /> : undefined
            }
          />
          </>}
        </Card>

        {/* ── FEATURES ── */}
        <SectionHeader
          title={t("settings.features")}
          icon="options-outline"
          color={C.iconSettings}
          style={{ marginTop: Spacing.xl }}
        />
        <Card padding="none" style={{ paddingHorizontal: Spacing.base }}>
          <Row
            mciIcon="motorbike"
            iconColor={C.iconExpense}
            label={t("settings.mileage")}
            subtitle={t("settings.mileageSub")}
            onPress={toggleMileage}
            switchValue={showMileage}
            onSwitchChange={toggleMileage}
          />
        </Card>

        {/* ── ABOUT ── */}
        <SectionHeader
          title={t("settings.about")}
          icon="information-circle-outline"
          color={C.iconSettings}
          style={{ marginTop: Spacing.xl }}
        />
        <Card padding="none" style={{ paddingHorizontal: Spacing.base }}>
          <Row
            icon="document-text-outline"
            iconColor={C.primary}
            label={t("settings.appName")}
            subtitle={t("settings.version", { version: Constants.expoConfig?.version })}
            onPress={() => setShowAboutModal(true)}
          />
          <Divider />
          <Row
            icon="person-circle-outline"
            iconColor={C.online}
            label={t("settings.developer")}
            subtitle="Pranav Tank"
            onPress={() => setShowDeveloperModal(true)}
          />
        </Card>

      </ScreenScrollView>

      <LedgerEntryForm visible={showLockerOpening} mode="locker_opening" openingAmount={opening}
        onSaved={loadOpening} onClose={() => setShowLockerOpening(false)} />

      {/* Export Sheet */}
      <Sheet
        visible={showExportModal}
        onClose={() => setShowExportModal(false)}
        title={t("settings.exportOptions")}
      >
        <Row
          icon="save-outline"
          iconColor={C.primary}
          label="JSON"
          subtitle={t("settings.jsonBackupSub")}
          onPress={() => handleExport("json")}
          chevron={false}
        />
        <Divider />
        <Row
          mciIcon="file-excel"
          iconColor={C.income}
          label="Excel"
          subtitle={t("settings.excelSub")}
          onPress={() => handleExport("excel")}
          chevron={false}
        />
        <Divider />
        <Row
          icon="document-text-outline"
          iconColor={C.expense}
          label="PDF"
          subtitle={t("settings.exportPDFSub")}
          onPress={() => handleExport("pdf")}
          chevron={false}
        />
        <Button
          variant="ghost"
          label={t("common.cancel")}
          onPress={() => setShowExportModal(false)}
          fullWidth
          style={{ marginTop: Spacing.base }}
        />
      </Sheet>

      {/* Import Sheet */}
      <Sheet
        visible={showImportModal}
        onClose={() => setShowImportModal(false)}
        title={t("settings.importOptions")}
      >
        <Row
          icon="save-outline"
          iconColor={C.primary}
          label="JSON"
          subtitle={t("settings.importJSONSub")}
          onPress={() => handleImport("json")}
          chevron={false}
        />
        <Divider />
        <Row
          mciIcon="file-excel"
          iconColor={C.income}
          label="Excel"
          subtitle={t("settings.excelImportSub")}
          onPress={() => handleImport("excel")}
          chevron={false}
        />
        <Button
          variant="ghost"
          label={t("common.cancel")}
          onPress={() => setShowImportModal(false)}
          fullWidth
          style={{ marginTop: Spacing.base }}
        />
      </Sheet>

      {/* Developer Sheet */}
      <Sheet
        visible={showDeveloperModal}
        onClose={() => setShowDeveloperModal(false)}
        title="Developer"
      >
        <View style={{ alignItems: "center", gap: Spacing.sm }}>
          <Image
            source={require("../../assets/developer.jpg")}
            style={{
              width: 100,
              height: 100,
              borderRadius: 50,
              marginBottom: Spacing.sm,
            }}
          />
          <Text
            style={{
              fontSize: Typography.sizes.xl,
              fontWeight: Typography.weights.bold,
              color: C.textPrimary,
            }}
          >
            Pranav Tank
          </Text>
          <Text
            style={{
              fontSize: Typography.sizes.sm,
              color: C.textSecondary,
              marginBottom: Spacing.base,
            }}
          >
            Developer
          </Text>

          <View
            style={{
              flexDirection: "row",
              gap: Spacing.sm,
              marginVertical: Spacing.base,
            }}
          >
            <TouchableOpacity
              style={st.linkBtn}
              onPress={() =>
                Linking.openURL(
                  "https://www.linkedin.com/in/pranav-tank-1763b6242",
                )
              }
            >
              <AntDesign name="linkedin-square" size={20} color={C.brandLinkedIn} />
              <Text
                style={{
                  fontSize: Typography.sizes.xs,
                  fontWeight: Typography.weights.semibold,
                  color: C.textPrimary,
                }}
              >
                LinkedIn
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={st.linkBtn}
              onPress={() => Linking.openURL("https://github.com/Pranav-Tank")}
            >
              <AntDesign name="github" size={20} color={C.textPrimary} />
              <Text
                style={{
                  fontSize: Typography.sizes.xs,
                  fontWeight: Typography.weights.semibold,
                  color: C.textPrimary,
                }}
              >
                GitHub
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={st.linkBtn}
              onPress={() => Linking.openURL("mailto:pranavatank@gmail.com")}
            >
              <MaterialCommunityIcons name="gmail" size={20} color={C.brandGmail} />
              <Text
                style={{
                  fontSize: Typography.sizes.xs,
                  fontWeight: Typography.weights.semibold,
                  color: C.textPrimary,
                }}
              >
                Mail
              </Text>
            </TouchableOpacity>
          </View>

          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              marginTop: Spacing.sm,
            }}
          >
            <Ionicons name="heart" size={16} color={C.expense} />
            <Text
              style={{
                fontSize: Typography.sizes.sm,
                color: C.textMuted,
                textAlign: "center",
              }}
            >
              Thank you for using this app!
            </Text>
          </View>

          <Button
            variant="primary"
            label="Close"
            onPress={() => setShowDeveloperModal(false)}
            style={{ marginTop: Spacing.base }}
          />
        </View>
      </Sheet>

      {/* About Sheet */}
      <Sheet visible={showAboutModal} onClose={() => setShowAboutModal(false)} title={t("settings.about")}>
        <View style={{ alignItems: "center", paddingVertical: Spacing.md }}>
          {/* The notebook sits at the center of a wide transparent canvas. */}
          <View style={{ width: 174, height: 190, alignItems: "center", justifyContent: "center", overflow: "hidden", marginBottom: Spacing.sm }}>
            <Image
              source={require("../../assets/logo.png")}
              style={{ width: 450, height: 245, flexShrink: 0 }}
              resizeMode="contain"
            />
          </View>
          <Text
            style={{
              fontSize: Typography.sizes.xxl,
              fontWeight: Typography.weights.black,
              color: C.textPrimary,
            }}
          >
            Rojnishi
          </Text>
          <Text
            style={{
              fontSize: Typography.sizes.base,
              color: C.textSecondary,
              marginBottom: Spacing.xs,
            }}
          >
            {t("auth.familyLedger")}
          </Text>
          <Text
            style={{
              fontSize: Typography.sizes.xs,
              color: C.textMuted,
              marginBottom: Spacing.lg,
            }}
          >
            {t("settings.version", { version: Constants.expoConfig?.version })}
          </Text>

          <Text
            style={{
              fontSize: Typography.sizes.sm,
              color: C.textSecondary,
              textAlign: "center",
              lineHeight: 20,
              marginBottom: Spacing.lg,
            }}
          >
            {t("settings.aboutDescription")}
          </Text>

          <Button
            variant="primary"
            label={t("common.close")}
            onPress={() => setShowAboutModal(false)}
          />
        </View>
      </Sheet>
    </View>
  );
}

const s = StyleSheet.create({
  root: {
    flex: 1,
    maxWidth: Platform.OS === "web" ? 1200 : "100%",
    width: "100%",
    alignSelf: "center",
  },
  scroll: { flex: 1 },
});

const st = StyleSheet.create({
  segBtn: { flex: 1, alignItems: "center", borderWidth: 1.5 },
  linkBtn: { flexDirection: "row", alignItems: "center", padding: 4, gap: 6 },
});
