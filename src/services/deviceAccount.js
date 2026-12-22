import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import * as LocalAuthentication from 'expo-local-authentication';
import { pbkdf2Async } from '@noble/hashes/pbkdf2';
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex, hexToBytes, utf8ToBytes } from '@noble/hashes/utils';
import { signOutOfCloud, unlockCloudSession } from './cloudBackup';

const storageKey = 'rojnishi.phone-account.1';
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
let storageQueue = Promise.resolve();
let trustedAccount = null;

function updateStorage(update) {
  const done = storageQueue.then(async () => {
    const next = update(trustedAccount);
    if (next === trustedAccount) return next;
    if (next) await SecureStore.setItemAsync(storageKey, JSON.stringify(next), options);
    else await SecureStore.deleteItemAsync(storageKey, options);
    trustedAccount = next;
    return next;
  });
  storageQueue = done.catch(() => {});
  return done;
}

export async function loadDeviceAccount() {
  await storageQueue;
  const record = await SecureStore.getItemAsync(storageKey, options);
  trustedAccount = record ? JSON.parse(record) : null;
  return trustedAccount;
}

export function normalizePhone(value) {
  const phone = value.trim().replace(/[\s()-]/g, '');
  const e164 = /^\d{10}$/.test(phone) ? '+91' + phone : phone;
  return /^\+[1-9]\d{7,14}$/.test(e164) ? e164 : null;
}

const hashPin = (pin, salt) => pbkdf2Async(sha256, utf8ToBytes(pin), hexToBytes(salt), {
  c: 310000,
  dkLen: 32,
  asyncTick: 12,
});

const asTrustedSession = record => ({
  account: record.account, refreshToken: record.refreshToken, endTime: 0,
});

function activate(record, session = asTrustedSession(record)) {
  unlockCloudSession(session, refreshed => updateStorage(current =>
    current?.account.id === record.account.id && current.salt === record.salt
      ? { ...current, refreshToken: refreshed.refreshToken } : current));
  return record;
}

export async function trustPhoneSession(session, pin, biometricEnabled) {
  const salt = bytesToHex(await Crypto.getRandomBytesAsync(16));
  const pinHash = bytesToHex(await hashPin(pin, salt));
  const record = await updateStorage(current => ({
    account: session.account, refreshToken: session.refreshToken,
    familyId: current?.account.id === session.account.id ? current.familyId ?? null : null,
    smsSyncEnabled: current?.account.id === session.account.id && current.smsSyncEnabled === true,
    localUnlockEnabled: biometricEnabled || (current?.account.id === session.account.id && current.localUnlockEnabled !== false),
    salt, pinHash, biometricEnabled: biometricEnabled || (
      current?.account.id === session.account.id && current.localUnlockEnabled !== false && current.biometricEnabled === true
    ), failures: 0, retryAt: 0,
  }));
  return activate(record, session);
}

export async function unlockWithPin(pin) {
  const record = trustedAccount;
  if (!record || record.localUnlockEnabled === false) return { record: null };
  if (record.retryAt > Date.now()) return { record: null, retryAt: record.retryAt };
  const supplied = await hashPin(pin, record.salt);
  const expected = hexToBytes(record.pinHash);
  const difference = supplied.reduce((result, byte, index) => result | (byte ^ expected[index]), 0);
  if (record !== trustedAccount) return { record: null };
  const failures = difference ? record.failures + 1 : 0;
  const wait = failures >= 5 ? Math.min(900, 15 * 2 ** (failures - 5)) : 0;
  const retryAt = wait ? Date.now() + wait * 1000 : 0;
  const updated = await updateStorage(current => current === record ? { ...current, failures, retryAt } : current);
  if (!updated || updated.salt !== record.salt || difference) return { record: null, retryAt };
  return { record: activate(updated) };
}

export const deviceLocalUnlockEnabled = () => !!trustedAccount && trustedAccount.localUnlockEnabled !== false;
export const deviceBiometricsEnabled = () => deviceLocalUnlockEnabled() && trustedAccount.biometricEnabled === true;
export const deviceSmsSyncEnabled = () => trustedAccount?.smsSyncEnabled === true;

export async function updateDeviceLocalUnlock(enabled) {
  const record = trustedAccount;
  if (!record) return false;
  const updated = await updateStorage(current =>
    current?.salt === record.salt
      ? { ...current, localUnlockEnabled: enabled, biometricEnabled: enabled && current.biometricEnabled === true } : current);
  return updated?.salt === record.salt && updated.localUnlockEnabled === enabled;
}

export async function updateDeviceSmsSync(enabled) {
  const record = trustedAccount;
  if (!record) return false;
  const updated = await updateStorage(current =>
    current?.account.id === record.account.id && current.salt === record.salt
      ? { ...current, smsSyncEnabled: enabled } : current);
  return updated?.account.id === record.account.id && updated.salt === record.salt && updated.smsSyncEnabled === enabled;
}

export async function hasDeviceBiometrics() {
  return await LocalAuthentication.getEnrolledLevelAsync() === LocalAuthentication.SecurityLevel.BIOMETRIC_STRONG;
}

export async function confirmDeviceBiometrics(promptMessage, cancelLabel) {
  const result = await LocalAuthentication.authenticateAsync({
    promptMessage, cancelLabel, disableDeviceFallback: true, biometricsSecurityLevel: 'strong',
  });
  return result.success;
}

export async function updateDeviceBiometrics(enabled, promptMessage, cancelLabel) {
  const record = trustedAccount;
  if (!record || (enabled && record.localUnlockEnabled === false)) return false;
  if (enabled && !await confirmDeviceBiometrics(promptMessage, cancelLabel)) return false;
  const updated = await updateStorage(current =>
    current?.account.id === record.account.id && current.salt === record.salt && (!enabled || current.localUnlockEnabled !== false)
      ? { ...current, biometricEnabled: enabled } : current);
  return updated?.account.id === record.account.id && updated.salt === record.salt
    && updated.biometricEnabled === enabled;
}

export async function unlockWithDeviceBiometrics(promptMessage, cancelLabel) {
  const record = trustedAccount;
  if (!record?.biometricEnabled || record.localUnlockEnabled === false) return null;
  if (!await confirmDeviceBiometrics(promptMessage, cancelLabel)) return null;
  const updated = await updateStorage(current =>
    current?.account.id === record.account.id && current.salt === record.salt && current.biometricEnabled && current.localUnlockEnabled !== false
      ? { ...current, failures: 0, retryAt: 0 } : current);
  return updated?.salt === record.salt && updated.biometricEnabled && updated.localUnlockEnabled !== false ? activate(updated) : null;
}

export async function storeDeviceFamily(accountId, familyId) {
  await updateStorage(current => current?.account.id === accountId ? { ...current, familyId } : current);
}

export async function forgetDeviceAccount() {
  await updateStorage(() => null);
  // The local token is cleared synchronously by signOutOfCloud, even offline.
  void signOutOfCloud();
}
