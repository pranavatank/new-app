import "react-native-gesture-handler";
import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { View, StyleSheet, StatusBar, ActivityIndicator, Alert, BackHandler, KeyboardAvoidingView, Platform } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { DarkTheme, DefaultTheme, NavigationContainer } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import * as SplashScreen from "expo-splash-screen";
import "./src/i18n";
import AccountGate from "./src/components/AccountGate";
import AppTabBar from "./src/components/AppTabBar";
import LedgerEntryForm from "./src/components/ledger/LedgerEntryForm";
import SyncConflictSheet from "./src/components/SyncConflictSheet";
import SyncStatusSheet from "./src/components/SyncStatusSheet";
import { ThemeProvider, useTheme } from "./src/store/ThemeContext";
import { LedgerAccountContext } from "./src/store/LedgerAccountContext";
import { getActiveLedger, getLedgerNamespace, selectLedger, setLedgerAccount } from "./src/db/schema";
import { getDayLedger } from "./src/db/ledger";
import { processRecurringExpenses } from "./src/db/queries";
import useAppStore, { runLedgerOperation } from "./src/store/useAppStore";
import { getCloudAccount, subscribeCloudAccount } from "./src/services/cloudBackup";
import { forgetDeviceAccount, storeDeviceFamily } from "./src/services/deviceAccount";
import { getFamilyContext } from "./src/services/family";
import { startTaskSync, scheduleTaskSync, useTaskSync } from "./src/services/taskSync";
import { startLedgerSync, scheduleLedgerSync, useLedgerSync } from "./src/services/ledgerSync";

import ExpenseScreen from "./src/screens/Expense";
import ExpenseItemsScreen from "./src/screens/ExpenseItems";
import TasksScreen from "./src/screens/Tasks";
import PlacesScreen from "./src/screens/Places";
import NotesScreen from "./src/screens/Notes";
import SettingsScreen from "./src/screens/Settings";
import VehicleScreen from "./src/screens/Vehicle";
import SearchScreen from "./src/screens/Search";
import RecurringScreen from "./src/screens/Recurring";
import DailyBookScreen from "./src/screens/DailyBook";
import MonthlyLedgerScreen from "./src/screens/MonthlyLedger";
import FamilyToolsScreen from "./src/screens/FamilyTools";
import PurchasesScreen from "./src/screens/Purchases";

void SplashScreen.preventAutoHideAsync().catch(() => {});
const Tab = createBottomTabNavigator();
const isWeb = Platform.OS === 'web';

function LedgerApp({ record, onSignOut }) {
  const { C, syncFrequency } = useTheme();
  const [ready, setReady] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [ledger, setLedger] = useState(record?.familyId || isWeb ? 'family' : 'personal');
  const [family, setFamily] = useState(record?.familyId ? { id: record.familyId, members: [] } : null);
  const [showConflicts, setShowConflicts] = useState(false);
  const [showSync, setShowSync] = useState(false);
  const [quickExpense, setQuickExpense] = useState(null);
  const recurringSyncTime = useRef(null);
  const locked = useAppStore(state => state.ledgerOperationLocked);
  const phone = record?.account.phone;
  const accountId = record?.account.id;
  const familyId = family?.id ?? null;
  const recordSync = useLedgerSync();
  const taskSync = useTaskSync();
  const taskStatus = taskSync.status;
  const syncStatus = recordSync.status === 'conflict' || taskStatus === 'conflict' ? 'conflict'
    : recordSync.status === 'synced' && taskStatus !== 'synced' ? taskStatus : recordSync.status;

  const navigationTheme = useMemo(() => ({
    ...(C.isDark ? DarkTheme : DefaultTheme),
    colors: {
      primary: C.primary, background: C.bg, card: C.bgChrome,
      text: C.textPrimary, border: C.border, notification: C.expense,
    },
  }), [C]);

  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      await setLedgerAccount(accountId ?? null, record?.familyId ?? null);
      await selectLedger(record?.familyId || isWeb ? 'family' : 'personal');
      if (!accountId) processRecurringExpenses();
      useAppStore.getState().refreshDayData();
      useAppStore.getState().setDbReady(true);
      setReady(true);
    } catch (err) {
      setLoadFailed(true);
      Alert.alert('Could not open the ledger', err.message, [
        { text: 'Retry', onPress: load },
        ...(isWeb ? [] : [{ text: 'Sign out', onPress: onSignOut }]),
      ]);
    }
  }, [accountId, onSignOut, record?.familyId]);

  useEffect(() => { void load(); }, [load]);

  const applyFamily = useCallback(async next => {
    if (!accountId || getCloudAccount()?.id !== accountId) return;
    const nextId = next?.id ?? null;
    if (getLedgerNamespace('family') === nextId) {
      setFamily(next);
      return;
    }
    await runLedgerOperation(async () => {
      setQuickExpense(null);
      await setLedgerAccount(accountId, nextId);
      await selectLedger(nextId ? 'family' : 'personal');
      useAppStore.getState().refreshDayData();
      setLedger(getActiveLedger());
      setFamily(next);
      await storeDeviceFamily(accountId, nextId);
    });
  }, [accountId]);

  useEffect(() => {
    if (!ready || !accountId) return undefined;
    let cancelled = false;
    getFamilyContext().then(next => !cancelled && applyFamily(next)).catch(() => {});
    return () => { cancelled = true; };
  }, [ready, accountId, applyFamily]);

  useEffect(() => {
    if (!ready || !accountId) return undefined;
    const stopTasks = startTaskSync(familyId, syncFrequency);
    const stopRecords = startLedgerSync(familyId, syncFrequency);
    return () => {
      stopTasks?.();
      stopRecords?.();
    };
  }, [ready, accountId, familyId, syncFrequency]);

  useEffect(() => {
    if (!accountId || !ready || locked || recordSync.status !== 'synced') return;
    try {
      const { posted } = processRecurringExpenses({ synced: true });
      const justSynced = recurringSyncTime.current !== recordSync.lastSyncedAt;
      recurringSyncTime.current = recordSync.lastSyncedAt;
      if (posted) {
        useAppStore.setState(current => ({ ledgerRevision: current.ledgerRevision + 1 }));
        useAppStore.getState().refreshDayData();
        if (syncFrequency === 'manual' && justSynced) scheduleLedgerSync(true);
      }
    } catch (err) {
      console.warn('Recurring processing failed:', err.message);
    }
  }, [accountId, ready, ledger, locked, recordSync.status, recordSync.lastSyncedAt, syncFrequency]);

  const changeLedger = useCallback(async next => {
    if (next === 'family' && accountId && !familyId) return;
    try {
      await runLedgerOperation(async () => {
        setQuickExpense(null);
        await selectLedger(next);
        if (!accountId) processRecurringExpenses();
        useAppStore.getState().refreshDayData();
        setLedger(next);
      });
    } catch (err) {
      Alert.alert('Could not open the ledger', err.message);
    }
  }, [accountId, familyId]);

  const sync = () => {
    scheduleTaskSync(true);
    scheduleLedgerSync(true);
  };
  const openSync = () => {
    sync();
    setShowSync(true);
  };
  const openExpense = () => {
    if (!locked) setQuickExpense({ mode: 'expense', date: useAppStore.getState().selectedDate });
  };
  const openForgottenExpense = draft => {
    let walletBalance;
    try { walletBalance = getDayLedger(quickExpense.date).day?.closing_balance; }
    catch { /* The forgotten expense can still be entered manually. */ }
    setQuickExpense(current => ({ ...current, mode: 'forgotten', draft, walletBalance }));
  };
  const refreshAfterExpense = () => {
    useAppStore.setState(state => ({ ledgerRevision: state.ledgerRevision + 1 }));
    useAppStore.getState().refreshDayData();
  };

  useEffect(() => {
    if (!locked || Platform.OS !== 'android') return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => subscription.remove();
  }, [locked]);

  if (!ready) return !loadFailed && <View style={styles.center}><ActivityIndicator color={C.primary} /></View>;

  return (
    <LedgerAccountContext.Provider value={{ ledger, changeLedger, family, applyFamily, phone, onSignOut,
      syncStatus, onSync: accountId ? openSync : undefined }}>
      <View style={{ flex: 1 }} pointerEvents={locked ? 'none' : 'auto'}>
        <NavigationContainer key={ledger} theme={navigationTheme}>
          <Tab.Navigator initialRouteName="DailyBook" backBehavior="history"
            tabBar={props => <AppTabBar {...props} onAddExpense={openExpense} />}
            screenOptions={{ headerShown: false }}>
            <Tab.Screen name="DailyBook" component={DailyBookScreen} />
            <Tab.Screen name="MonthlyLedger" component={MonthlyLedgerScreen} />
            <Tab.Screen name="FamilyTools" component={FamilyToolsScreen} />
            <Tab.Screen name="Purchases" component={PurchasesScreen} />
            <Tab.Screen name="Expense" component={ExpenseScreen} />
            <Tab.Screen name="Tasks" component={TasksScreen} />
            <Tab.Screen name="Places" component={PlacesScreen} />
            <Tab.Screen name="Settings" component={SettingsScreen} />
            <Tab.Screen name="Notes" component={NotesScreen} />
            <Tab.Screen name="ExpenseItems" component={ExpenseItemsScreen} />
            <Tab.Screen name="Vehicle" component={VehicleScreen} />
            <Tab.Screen name="Search" component={SearchScreen} />
            <Tab.Screen name="Recurring" component={RecurringScreen} />
          </Tab.Navigator>
        </NavigationContainer>
        {quickExpense && <LedgerEntryForm visible mode={quickExpense.mode} date={quickExpense.date}
          initialDraft={quickExpense.draft} walletBalance={quickExpense.walletBalance} onForgotten={openForgottenExpense}
          onSaved={refreshAfterExpense} onClose={() => setQuickExpense(null)} />}
        {showConflicts && <SyncConflictSheet ledgers={familyId ? ['family', 'personal'] : ['personal']}
          onClose={() => setShowConflicts(false)} />}
        {showSync && !showConflicts && <SyncStatusSheet records={recordSync} tasks={taskSync}
          onClose={() => setShowSync(false)} onRetry={sync} onReview={() => setShowConflicts(true)} />}
      </View>
    </LedgerAccountContext.Provider>
  );
}

function AppInner() {
  const { C, ready } = useTheme();
  const [record, setRecord] = useState(null);
  const [gateKey, setGateKey] = useState(0);
  const signingOut = useRef(false);

  const signOut = useCallback(async () => {
    if (signingOut.current) return;
    signingOut.current = true;
    setRecord(null);
    useAppStore.setState({ dbReady: false, dayData: null });
    try { await forgetDeviceAccount(); }
    catch (err) { Alert.alert('Could not clear device sign-in', err.message); }
    finally {
      signingOut.current = false;
      setGateKey(key => key + 1);
    }
  }, []);

  useEffect(() => subscribeCloudAccount(() => {
    if (record && !getCloudAccount()) void signOut();
  }), [record, signOut]);

  const onLayout = useCallback(() => { void SplashScreen.hideAsync().catch(() => {}); }, []);

  if (!ready) return null;
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }} onLayout={onLayout}>
      <StatusBar barStyle={C.isDark ? 'light-content' : 'dark-content'} translucent backgroundColor={C.transparent} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" enabled={!isWeb}>
        {isWeb || record
          ? <LedgerApp record={record} onSignOut={signOut} />
          : <AccountGate key={gateKey} onUnlocked={setRecord} />}
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AppInner />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
