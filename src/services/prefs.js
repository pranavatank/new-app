// Simple key-value preferences persisted to the app's document directory.
// Uses expo-file-system (already a project dependency) — no new packages needed.

import * as FileSystem from 'expo-file-system';
import { Platform } from 'react-native';

const PREFS_FILE = FileSystem.documentDirectory + 'hisab_prefs.json';
const WEB_PREFS = 'rojnishi.preferences';

let _cache = null; // in-memory cache to avoid repeated disk reads
let writes = Promise.resolve();

export const loadPrefs = async () => {
  if (_cache) return _cache;
  try {
    const str = Platform.OS === 'web' ? globalThis.localStorage.getItem(WEB_PREFS) : await FileSystem.readAsStringAsync(PREFS_FILE);
    _cache = str ? JSON.parse(str) : {};
    return _cache;
  } catch {
    _cache = {};
    return _cache;
  }
};

export const savePrefs = (updates) => {
  const write = writes.then(async () => {
    const existing = await loadPrefs();
    const merged   = { ...existing, ...updates };
    if (Platform.OS === 'web') globalThis.localStorage.setItem(WEB_PREFS, JSON.stringify(merged));
    else await FileSystem.writeAsStringAsync(PREFS_FILE, JSON.stringify(merged));
    _cache = merged;
    return true;
  }).catch(e => {
    console.warn('savePrefs failed:', e);
    return false;
  });
  writes = write;
  return write;
};

export const getPref = async (key, defaultVal = null) => {
  const prefs = await loadPrefs();
  return prefs[key] !== undefined ? prefs[key] : defaultVal;
};
