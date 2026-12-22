import { useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import { getActiveLedger } from '../db/schema';
import { applyTaskSyncBatch, readTaskSyncBatch } from '../db/taskSync';
import useAppStore from '../store/useAppStore';
import {
  cloudBackupConfigured, cloudRpc, exchangeTaskChanges, getCloudAccount, getCloudSessionVersion, subscribeCloudAccount,
} from './cloudBackup';
import { createSyncSchedule } from './syncSchedule';

const pollInterval = 8000;
const maxRetryInterval = 60000;
const listeners = new Set();
let state = { status: cloudBackupConfigured ? 'signedOut' : 'unavailable', taskRevision: 0, lastSyncedAt: null };
let generation = 0;
let active = false;
let enabled = false;
let retryInterval = pollInterval;
let lastContext = '';
let currentFamilyId = null;
const scheduler = createSyncSchedule(() => enabled && active && !!getCloudAccount(), syncTasks);

const subscribe = callback => {
  listeners.add(callback);
  return () => listeners.delete(callback);
};
const getState = () => state;
export const useTaskSync = () => useSyncExternalStore(subscribe, getState, getState);

function updateState(patch) {
  if (Object.keys(patch).every(key => state[key] === patch[key])) return;
  state = { ...state, ...patch };
  for (const callback of listeners) callback();
}

export function scheduleTaskSync(manual = false) {
  if (enabled && active && getCloudAccount()) scheduler.request(manual);
}

async function syncTasks() {
  const account = getCloudAccount();
  if (!enabled || !active || !account) return;
  if (useAppStore.getState().ledgerOperationLocked) {
    return { more: true, continueAfter: pollInterval };
  }
  const version = getCloudSessionVersion();
  const currentGeneration = generation;
  const familyId = currentFamilyId;
  const context = `${version}:${familyId}`;
  const sameContext = () => enabled && generation === currentGeneration && version === getCloudSessionVersion()
    && familyId === currentFamilyId;
  if (context !== lastContext) {
    lastContext = context;
    updateState({ status: 'syncing', lastSyncedAt: null });
  }
  let more = false;
  const priorConflict = state.status === 'conflict';
  let foundConflict = false;
  let hadOutgoing = false;
  let changed = false;
  if (!priorConflict) updateState({ status: 'syncing' });
  try {
    for (const ledger of familyId ? ['personal', 'family'] : ['personal']) {
      const owner = ledger === 'family' ? familyId : account.id;
      const { cursor, changes } = readTaskSyncBatch(ledger, owner, account.id);
      hadOutgoing ||= changes.length > 0;
      const result = ledger === 'family'
        ? await cloudRpc('sync_family_tasks', { p_family_id: familyId, p_cursor: cursor, p_changes: changes })
        : await exchangeTaskChanges(ledger, account.id, cursor, changes);
      if (!sameContext()) return;
      if (useAppStore.getState().ledgerOperationLocked) return { more: true, continueAfter: pollInterval };
      const applied = applyTaskSyncBatch(ledger, owner, result);
      foundConflict ||= Boolean(applied.conflicts);
      changed ||= applied.changed;
      more ||= result.changes.length >= 200 || changes.length >= 100;
    }
    updateState({
      status: foundConflict || (priorConflict && !hadOutgoing) ? 'conflict' : 'synced',
      taskRevision: state.taskRevision + (changed ? 1 : 0),
      lastSyncedAt: state.lastSyncedAt && !changed && !hadOutgoing ? state.lastSyncedAt : Date.now(),
    });
    retryInterval = pollInterval;
  } catch (error) {
    more = false;
    if (sameContext()) {
      const accountMismatch = error.code === 'accountMismatch';
      const requestUnavailable = error.status === 404 || error.status === 403;
      updateState({ status: accountMismatch ? 'accountMismatch' : requestUnavailable ? 'unavailable' : 'offline' });
      retryInterval = Math.min(retryInterval * 2, maxRetryInterval);
    }
  }
  return { more, retryAfter: retryInterval };
}

export function startTaskSync(familyId = null, frequency = 'change') {
  if (Platform.OS === 'web' || !cloudBackupConfigured) return undefined;
  generation += 1;
  currentFamilyId = familyId;
  enabled = true;
  active = AppState.currentState !== 'background' && AppState.currentState !== 'inactive';
  const subscription = AppState.addEventListener('change', value => {
    active = value === 'active';
    if (active) scheduleTaskSync();
    else scheduler.pause();
  });
  const unsubscribe = subscribeCloudAccount(() => {
    lastContext = '';
    retryInterval = pollInterval;
    updateState({ status: getCloudAccount() ? 'waiting' : 'signedOut', lastSyncedAt: null });
    if (getCloudAccount()) scheduler.start(frequency);
    else scheduler.stop();
  });
  if (getCloudAccount() && ['signedOut', 'syncing'].includes(state.status)) updateState({ status: 'waiting' });
  scheduler.start(frequency);
  return () => {
    generation += 1;
    enabled = false;
    scheduler.stop();
    subscription.remove();
    unsubscribe();
  };
}
