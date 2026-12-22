import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Keyboard, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, Input } from './common';
import KeyboardScrollView from './common/KeyboardScrollView';
import { scaleTheme } from '../constants/theme';
import { useTheme } from '../store/ThemeContext';
import { signInWithPhonePin } from '../services/cloudBackup';
import {
  confirmDeviceBiometrics, hasDeviceBiometrics, loadDeviceAccount, normalizePhone, trustPhoneSession,
  unlockWithDeviceBiometrics, unlockWithPin,
} from '../services/deviceAccount';

const copy = {
  en: {
    signIn: 'Sign in', register: 'Create account', unlock: 'Unlock', pin: 'PIN',
    phone: 'Mobile number', phoneHint: '+91 or 10-digit mobile number', confirm: 'Confirm PIN',
    pinHint: 'Choose 8 to 12 digits. Keep your PIN for signing in on another phone.',
    biometric: 'Unlock with fingerprint or face', biometricEnable: 'Enable quick unlock',
    back: 'Back', cancel: 'Cancel', other: 'Sign in with a mobile number', invalidPhone: 'Enter a valid mobile number.',
    invalidPin: 'Enter an 8 to 12 digit PIN.', mismatch: 'The PINs must match.',
    wrongPin: 'Incorrect PIN.', retry: 'Too many attempts. Try again after',
    biometricFailed: 'Use your PIN to unlock.', unavailable: 'Phone sign-in is unavailable. Try again later.',
    connection: 'Could not connect. Check your internet connection and try again.',
    credentials: 'The mobile number or PIN did not match. Create an account if this is your first time.',
    existing: 'This mobile number already has an account. Sign in with its PIN.',
    storage: 'Could not access secure storage on this device.', tryAgain: 'Try again',
  },
  gu: {
    signIn: 'સાઇન ઇન કરો', register: 'ખાતું બનાવો', unlock: 'અનલૉક કરો', pin: 'પિન',
    phone: 'મોબાઇલ નંબર', phoneHint: '+91 અથવા 10 અંકનો મોબાઇલ નંબર', confirm: 'પિન ફરી લખો',
    pinHint: '8 થી 12 અંક પસંદ કરો. બીજા ફોનમાં સાઇન ઇન કરવા માટે પિન સાચવી રાખો.',
    biometric: 'ફિંગરપ્રિન્ટ અથવા ચહેરાથી અનલૉક કરો', biometricEnable: 'ઝડપી અનલૉક ચાલુ કરો',
    back: 'પાછા', cancel: 'રદ કરો', other: 'મોબાઇલ નંબરથી સાઇન ઇન કરો', invalidPhone: 'માન્ય મોબાઇલ નંબર લખો.',
    invalidPin: '8 થી 12 અંકનો પિન લખો.', mismatch: 'બંને પિન સરખા હોવા જોઈએ.',
    wrongPin: 'પિન ખોટો છે.', retry: 'ઘણા પ્રયાસ થયા છે. આ સમય પછી ફરી પ્રયાસ કરો',
    biometricFailed: 'અનલૉક કરવા માટે પિન વાપરો.', unavailable: 'મોબાઇલ સાઇન ઇન ઉપલબ્ધ નથી. પછી ફરી પ્રયાસ કરો.',
    connection: 'કનેક્શન મળ્યું નથી. ઇન્ટરનેટ તપાસીને ફરી પ્રયાસ કરો.',
    credentials: 'મોબાઇલ નંબર અથવા પિન મેળ ખાતા નથી. પહેલી વાર હોય તો ખાતું બનાવો.',
    existing: 'આ મોબાઇલ નંબરનું ખાતું છે. તેના પિનથી સાઇન ઇન કરો.',
    storage: 'આ ફોનનું સુરક્ષિત સ્ટોરેજ ખોલી શકાયું નથી.', tryAgain: 'ફરી પ્રયાસ કરો',
  },
};
const logo = require('../../assets/logo.png');

function accountError(error, L) {
  if (error.code === 'connectionFailed') return L.connection;
  if (['phone_provider_disabled', 'phoneConfirmationRequired', 'signup_disabled', 'notConfigured'].includes(error.code)) {
    return L.unavailable;
  }
  if (['user_already_exists', 'phone_exists'].includes(error.code)) return L.existing;
  if ([400, 401, 422].includes(error.status)) return L.credentials;
  return error.status ? L.unavailable : L.storage;
}

export default function AccountGate({ onUnlocked }) {
  const { C, scale, language } = useTheme();
  const { Typography, Spacing, Radius } = scaleTheme(scale);
  const insets = useSafeAreaInsets();
  const L = copy[language] ?? copy.en;
  const [trusted, setTrusted] = useState(undefined);
  const [stage, setStage] = useState('loading');
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [biometricsAvailable, setBiometricsAvailable] = useState(false);
  const [offerBiometricUnlock, setOfferBiometricUnlock] = useState(false);
  const running = useRef(false);
  const prompted = useRef(false);
  const pinField = useRef(null);
  const confirmField = useRef(null);
  const pinValid = /^\d{8,12}$/.test(pin);

  async function load() {
    setStage('loading');
    try {
      const record = await loadDeviceAccount();
      setTrusted(record);
      setStage(record && record.localUnlockEnabled !== false ? 'unlock' : 'signIn');
    } catch {
      setStage('storageError');
    }
  }
  useEffect(() => {
    void load();
    hasDeviceBiometrics().then(setBiometricsAvailable).catch(() => {});
  }, []);

  function changeStage(next) {
    setError('');
    setPin('');
    setConfirm('');
    setStage(next);
  }

  async function perform(work) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    try { await work(); }
    catch (err) { setError(accountError(err, L)); }
    finally {
      running.current = false;
      setBusy(false);
    }
  }

  const submit = () => perform(async () => {
    Keyboard.dismiss();
    if (!pinValid) return setError(L.invalidPin);
    if (stage === 'unlock') {
      const result = await unlockWithPin(pin);
      if (result.record) return onUnlocked(result.record);
      setPin('');
      setError(result.retryAt > Date.now()
        ? L.retry + ' ' + new Date(result.retryAt).toLocaleTimeString(language)
        : L.wrongPin);
      return;
    }
    const normalized = normalizePhone(phone);
    if (!normalized) return setError(L.invalidPhone);
    if (stage === 'register' && confirm !== pin) return setError(L.mismatch);
    const session = await signInWithPhonePin(normalized, pin, stage === 'register');
    const biometricEnabled = offerBiometricUnlock
      && await confirmDeviceBiometrics(L.biometricEnable, L.cancel).catch(() => false);
    onUnlocked(await trustPhoneSession(session, pin, biometricEnabled));
  });

  const biometric = () => perform(async () => {
    const record = await unlockWithDeviceBiometrics(L.biometric, L.cancel).catch(() => null);
    if (record) onUnlocked(record);
    else setError(L.biometricFailed);
  });
  useEffect(() => {
    if (stage !== 'unlock' || !trusted?.biometricEnabled || !biometricsAvailable || prompted.current) return;
    prompted.current = true;
    void biometric();
  }, [stage, trusted?.biometricEnabled, biometricsAvailable]);

  const form = ['unlock', 'signIn', 'register'].includes(stage);
  const title = L[stage];
  return (
    <KeyboardScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{
      flexGrow: 1, justifyContent: 'center', paddingHorizontal: Spacing.lg,
      paddingTop: insets.top + Spacing.lg, paddingBottom: insets.bottom + Spacing.lg,
    }}>
      <View style={{ alignSelf: 'center', width: '100%', maxWidth: 420, gap: Spacing.xl }}>
        <View style={{ gap: Spacing.sm, alignItems: 'center' }}>
          <Card gradient padding="none" elevation="sm" style={{
            width: 106, height: 106, borderRadius: Radius.xxl, alignItems: 'center', justifyContent: 'center',
          }}>
            <Image source={logo} resizeMode="contain" accessible={false} style={{ width: 222, height: 121 }} />
          </Card>
          <Text style={{ color: C.textPrimary, fontSize: Typography.sizes.xxl, fontWeight: Typography.weights.black }}>
            Rojnishi
          </Text>
        </View>
        {stage === 'loading' && <ActivityIndicator color={C.primary} />}
        {stage === 'storageError' && <Card>
          <Text style={{ color: C.expense }}>{L.storage}</Text>
          <Button label={L.tryAgain} onPress={load} />
        </Card>}
        {form && <Card padding="lg" elevation="md" style={{ gap: Spacing.md, borderRadius: Radius.xxl }}>
          <Text accessibilityRole="header" style={{ color: C.textPrimary, textAlign: 'center',
            fontSize: Typography.sizes.xl, fontWeight: Typography.weights.heavy }}>{title}</Text>
          {stage !== 'unlock' && <Input label={L.phone} value={phone} onChangeText={setPhone}
            keyboardType="phone-pad" autoComplete="tel" placeholder={L.phoneHint} maxLength={25} editable={!busy}
            returnKeyType="next" onSubmitEditing={() => pinField.current?.focus()} />}
          <Input label={L.pin} inputRef={pinField} value={pin} onChangeText={value => { setPin(value.replace(/\D/g, '')); setError(''); }}
            secureTextEntry keyboardType="number-pad" maxLength={12} editable={!busy} autoComplete="off"
            returnKeyType={stage === 'register' ? 'next' : 'done'}
            onSubmitEditing={stage === 'register' ? () => confirmField.current?.focus() : submit} />
          {stage === 'register' && <>
            <Input label={L.confirm} inputRef={confirmField} value={confirm} onChangeText={value => setConfirm(value.replace(/\D/g, ''))}
              secureTextEntry keyboardType="number-pad" maxLength={12} editable={!busy} autoComplete="off"
              returnKeyType="done" onSubmitEditing={submit} />
            <Text style={{ color: C.textSecondary, fontSize: Typography.sizes.sm }}>{L.pinHint}</Text>
          </>}
          {stage !== 'unlock' && biometricsAvailable && <View style={{
            flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.md,
          }}>
            <Text style={{ color: C.textSecondary, fontSize: Typography.sizes.sm, flex: 1 }}>{L.biometricEnable}</Text>
            <Switch accessibilityLabel={L.biometricEnable} value={offerBiometricUnlock} disabled={busy}
              onValueChange={setOfferBiometricUnlock} trackColor={{ false: C.border, true: C.primary }} />
          </View>}
          {!!error && <Text accessibilityLiveRegion="polite" style={{ color: C.expense, fontSize: Typography.sizes.sm }}>{error}</Text>}
          <Button label={title} onPress={submit} loading={busy} disabled={busy} />
          {stage === 'unlock' && trusted?.biometricEnabled && biometricsAvailable && <Button label={L.biometric} onPress={biometric}
            disabled={busy} variant="secondary" />}
          <Button label={stage === 'signIn' ? L.register : stage === 'register' ? L.signIn : L.other}
            onPress={() => changeStage(stage === 'signIn' ? 'register' : 'signIn')} disabled={busy} variant="ghost" />
          {stage === 'signIn' && trusted && trusted.localUnlockEnabled !== false
            && <Button label={L.back} onPress={() => changeStage('unlock')} disabled={busy} variant="ghost" />}
        </Card>}
      </View>
    </KeyboardScrollView>
  );
}
