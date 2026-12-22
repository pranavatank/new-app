import { useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import * as SQLite from 'expo-sqlite';
import { getActiveLedger, getLedgerNamespace } from '../db/schema';
import { applyLedgerSyncBatch, listLedgerConflicts, readLedgerSyncBatch, resolveLedgerConflict } from '../db/ledgerSync';
import useAppStore from '../store/useAppStore';
import { cloudBackupConfigured, cloudRpc, getCloudAccount, getCloudSessionVersion, subscribeCloudAccount } from './cloudBackup';
import { createSyncSchedule } from './syncSchedule';

const interval = 8000;
const listeners = new Set();
let state = { status: cloudBackupConfigured ? 'signedOut' : 'unavailable', ledgerRevision: 0, conflicts: 0, blocked: 0, lastSyncedAt: null };
let enabled = false;
let active = false;
let familyId = null;
let generation = 0;
let retry = interval;
const scheduler = createSyncSchedule(() => enabled && active && !!getCloudAccount(), syncLedgers);

const subscribe = callback => {
  listeners.add(callback);
  return () => listeners.delete(callback);
};
const snapshot = () => state;
export const useLedgerSync = () => useSyncExternalStore(subscribe, snapshot, snapshot);

function update(patch) {
  if (Object.keys(patch).every(key => state[key] === patch[key])) return;
  state = { ...state, ...patch };
  for (const callback of listeners) callback();
}

export function scheduleLedgerSync(manual = false) {
  if (enabled && active && getCloudAccount()) scheduler.request(manual);
}

function namespaceFor(ledger) {
  return getLedgerNamespace(ledger);
}

export function getLedgerSyncConflicts(ledger) {
  if (!namespaceFor(ledger)) return [];
  return listLedgerConflicts(ledger);
}

export function chooseLedgerSyncConflict(ledger, syncId, choice) {
  const namespace = namespaceFor(ledger);
  if (!namespace) return false;
  const resolved = resolveLedgerConflict(ledger, syncId, choice);
  if (resolved) {
    if (choice === 'remote') {
      const applied = applyLedgerSyncBatch(ledger, namespace, {});
      if (applied.changed) notifyLedgerChanged(ledger);
    }
    scheduleLedgerSync();
  }
  return resolved;
}

function notifyLedgerChanged(ledger) {
  useAppStore.setState(current => ({ ledgerRevision: (current.ledgerRevision || 0) + 1 }));
  if (getActiveLedger() === ledger) useAppStore.getState().refreshDayData();
  update({ ledgerRevision: state.ledgerRevision + 1 });
}

async function syncLedgers() {
  const account = getCloudAccount();
  if (!enabled || !active || !account) return;
  if (useAppStore.getState().ledgerOperationLocked) return { more: true, continueAfter: interval };
  const version = getCloudSessionVersion();
  const currentGeneration = generation;
  const sameContext = () => enabled && generation === currentGeneration && version === getCloudSessionVersion();
  let more = false;
  let conflicts = 0;
  let blocked = 0;
  if (state.status !== 'conflict') update({ status: 'syncing' });
  try {
    for (const ledger of familyId ? ['personal', 'family'] : ['personal']) {
      const namespace = namespaceFor(ledger);
      if (!namespace) continue;
      const { cursor, changes } = readLedgerSyncBatch(ledger, namespace);
      if (changes.length) update({ status: 'syncing' });
      const result = await cloudRpc('sync_ledger_records', {
        p_namespace: namespace, p_ledger: ledger, p_cursor: cursor, p_changes: changes,
      });
      if (!sameContext()) return;
      if (useAppStore.getState().ledgerOperationLocked) return { more: true, continueAfter: interval };
      const applied = applyLedgerSyncBatch(ledger, namespace, result);
      conflicts += applied.conflicts;
      blocked += applied.blocked;
      if (applied.changed) notifyLedgerChanged(ledger);
      if (result.changes.length >= 200 || changes.length >= 100 || applied.needsPush) more = true;
    }
    update({ status: conflicts ? 'conflict' : blocked ? 'blocked' : 'synced', conflicts, blocked, lastSyncedAt: Date.now() });
    retry = interval;
  } catch (error) {
    more = false;
    if (sameContext()) {
      update({ status: error.code === 'accountMismatch' ? 'accountMismatch'
        : error.status === 403 || error.status === 404 ? 'unavailable' : 'offline' });
      retry = Math.min(retry * 2, 60000);
    }
  }
  return { more, retryAfter: retry };
}

export function startLedgerSync(joinedFamilyId = null, frequency = 'change') {
  if (Platform.OS === 'web' || !cloudBackupConfigured) return undefined;
  generation++;
  familyId = joinedFamilyId;
  enabled = true;
  active = AppState.currentState !== 'background' && AppState.currentState !== 'inactive';
  const appSubscription = AppState.addEventListener('change', value => {
    active = value === 'active';
    if (active) scheduleLedgerSync();
    else scheduler.pause();
  });
  const unsubscribeAccount = subscribeCloudAccount(() => {
    generation++;
    retry = interval;
    update({ status: getCloudAccount() ? 'waiting' : 'signedOut', conflicts: 0, blocked: 0, lastSyncedAt: null });
    if (getCloudAccount()) scheduler.start(frequency);
    else scheduler.stop();
  });
  // Ordinary edits refresh day data through the store. The periodic pass also
  // catches writes performed directly by screens.
  const unsubscribeStore = useAppStore.subscribe((next, previous) => {
    if (next.dayData !== previous.dayData) scheduleLedgerSync();
  });
  const databaseSubscription = SQLite.addDatabaseChangeListener(event => {
    // The state table is written by the durable local-change triggers.
    // Remote acknowledgements can emit the same event, so debounce them too.
    if (event.tableName === 'ledger_record_state' || event.tableName === 'ledger_record_conflicts') scheduleLedgerSync();
  });
  if (getCloudAccount() && ['signedOut', 'syncing'].includes(state.status)) update({ status: 'waiting' });
  scheduler.start(frequency);
  return () => {
    generation++;
    enabled = false;
    scheduler.stop();
    appSubscription.remove();
    databaseSubscription.remove();
    unsubscribeAccount();
    unsubscribeStore();
  };
}
