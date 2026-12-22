import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { getActiveLedger, getDB } from '../db/schema';
import { rebuildWalletBalances } from '../db/queries';
import { isTaskSyncBound } from '../db/taskSync';

const TABLES = ['categories','places','days','category_items','day_places','vehicle_records','expenses','notes','tasks','recurring_expenses','ledger_movements','purchases','ledger_settings'];
const ASSET_COLUMNS = ['icon','image_uri'];
const tableExists = (db,name) => !!db.getFirstSync("SELECT name FROM sqlite_master WHERE type='table' AND name=?;",[name]);
const safeRows = (db,table) => tableExists(db,table) ? db.getAllSync(`SELECT * FROM "${table}";`) : [];
const localUri = (value) => typeof value==='string' && /^(file:|content:|ph:)/i.test(value);
const extensionOf = (uri) => {
  const ext=String(uri).split(/[?#]/)[0].split('.').pop();
  return /^[a-zA-Z0-9]{1,8}$/.test(ext||'') ? ext : 'jpg';
};

const ICON_DEFAULTS = { categories: '💰', places: '📍', category_items: '📦' };
const imageIcon = row => ['photo', 'image'].includes(row.icon_type) ||
  (typeof row.icon === 'string' && /^(file:|content:|ph:|data:|https?:|\/)/i.test(row.icon));

// Keep the v2 envelope while excluding all image assets from cloud snapshots.
const withoutCloudPhotos = backup => ({
  ...backup,
  assets: {},
  data: Object.fromEntries(TABLES.map(table => [table, (backup.data[table] || []).map(original => {
    const row = { ...original };
    if (table === 'purchases') row.image_uri = null;
    if (ICON_DEFAULTS[table] && imageIcon(row)) {
      row.icon = ICON_DEFAULTS[table];
      row.icon_type = 'emoji';
    }
    return row;
  })])),
});

export const captureCloudBackup = async () => {
  const ledger = getActiveLedger();
  const db = getDB();
  return withoutCloudPhotos({
    format: 'rojnishi-backup', version: 2, ledger, exportDate: new Date().toISOString(),
    data: Object.fromEntries(TABLES.map(table => [table, safeRows(db, table)])),
  });
};

const preserveMatchingDevicePhotos = (db, backup) => {
  const clean = withoutCloudPhotos(backup);
  const localCategories = new Map(safeRows(db, 'categories').map(row => [row.id, row.name]));
  const cloudCategories = new Map(backup.data.categories.map(row => [row.id, row.name]));
  for (const table of [...Object.keys(ICON_DEFAULTS), 'purchases']) {
    const deviceRows = new Map(safeRows(db, table).map(row => [row.id, row]));
    const originals = backup.data[table] || [];
    clean.data[table] = clean.data[table].map((row, index) => {
      const original = originals[index];
      const local = deviceRows.get(original.id);
      const fields = Object.keys(original).filter(key => !ASSET_COLUMNS.includes(key) && key !== 'icon_type');
      // IDs are local to a database. Require all available non-photo fields to match.
      if (!local || !fields.every(key => local[key] === original[key])) return row;
      if (table === 'category_items' && (!localCategories.has(local.category_id) ||
        localCategories.get(local.category_id) !== cloudCategories.get(original.category_id))) return row;
      if (table === 'purchases') return { ...row, image_uri: local.image_uri || null };
      if (imageIcon(local)) return { ...row, icon: local.icon, icon_type: local.icon_type };
      return row;
    });
  }
  return clean;
};

export const captureJSONBackup = async () => {
  const ledger = getActiveLedger();
  const db=getDB(), data=Object.fromEntries(TABLES.map(t=>[t,safeRows(db,t)])), assets={};
  for (const table of TABLES) for (const row of data[table]||[]) for (const key of ASSET_COLUMNS) {
    const uri=row[key];
    if (!uri || !localUri(uri) || assets[uri]) continue;
    try {
      assets[uri]={base64:await FileSystem.readAsStringAsync(uri,{encoding:FileSystem.EncodingType.Base64}),extension:extensionOf(uri)};
    } catch (error) {
      throw new Error(`Cannot include local image asset in backup (${table}.${key}): ${error?.message||error}`);
    }
  }
  return { format:'rojnishi-backup', version:2, ledger, exportDate:new Date().toISOString(), data, assets };
};

const saveJSONBackup = async (backup) => {
  const stamp=new Date().toISOString().replace(/[:.]/g,'-');
  const fileName=`hisab_${backup.ledger}_backup_${stamp}_${Math.random().toString(16).slice(2,8)}.json`;
  const fileUri=FileSystem.documentDirectory+fileName;
  await FileSystem.writeAsStringAsync(fileUri,JSON.stringify(backup));
  return fileName;
};

export const createJSONBackup = async () => saveJSONBackup(await captureJSONBackup());

export const shareJSONBackup = fileName => Sharing.shareAsync(FileSystem.documentDirectory + fileName,
  { mimeType:'application/json', dialogTitle:'Export Rojnishi Backup' });

export const exportToJSON = async () => {
  const fileName = await createJSONBackup();
  await shareJSONBackup(fileName);
  return fileName;
};

const writeAsset = async (asset) => {
  if (!asset?.base64) throw new Error('Backup image asset is incomplete');
  const dir=FileSystem.documentDirectory+'hisab_assets/';
  await FileSystem.makeDirectoryAsync(dir,{intermediates:true});
  const ext=/^[a-zA-Z0-9]{1,8}$/.test(asset.extension||'')?asset.extension:'jpg';
  const uri=dir+`asset_${Date.now()}_${Math.random().toString(16).slice(2)}.${ext}`;
  await FileSystem.writeAsStringAsync(uri,asset.base64,{encoding:FileSystem.EncodingType.Base64});
  return uri;
};

const validateBackup = (db, backup, ledger, ignoreAssets = false) => {
  if (!backup || !backup.data || typeof backup.data!=='object' || Array.isArray(backup.data)) throw new Error('Invalid backup file format');
  if (backup.format && backup.format!=='rojnishi-backup') throw new Error('Unsupported backup format');
  if (![1,2,'1.0.0'].includes(backup.version)) throw new Error('Unsupported backup version');
  if ((backup.ledger ?? 'family') !== ledger) throw new Error('This backup is for a different ledger');
  const source=backup.data;
  const scopedBackup = backup.ledger !== undefined && backup.ledger !== null;
  if (!Array.isArray(source.categories)||!Array.isArray(source.days)) throw new Error('Backup must include categories and days');
  for (const table of TABLES) {
    if (!tableExists(db,table)) throw new Error(`Database table is unavailable: ${table}`);
    if ((scopedBackup || source[table] !== undefined) && !Array.isArray(source[table])) {
      throw new Error(`Invalid backup table: ${table}`);
    }
    const allowed=new Set(db.getAllSync(`PRAGMA table_info("${table}");`).map(row=>row.name));
    for (const row of source[table]||[]) {
      if (!row || typeof row!=='object' || Array.isArray(row)) throw new Error(`Invalid row in backup table: ${table}`);
      for (const column of Object.keys(row)) if (!allowed.has(column)) throw new Error(`Unsupported column in backup table ${table}: ${column}`);
      if (scopedBackup && !ignoreAssets) {
        for (const key of ASSET_COLUMNS) {
          const uri = row[key];
          if (localUri(uri) && !backup.assets?.[uri]?.base64) throw new Error(`Backup image asset is missing (${table}.${key})`);
        }
      }
    }
  }
  const vehicles = new Map((source.vehicle_records || []).map(row => [row.id, row]));
  const days = new Map(source.days.map(row => [row.id, row]));
  const linked = new Set();
  for (const expense of source.expenses || []) {
    if (expense.vehicle_record_id == null) continue;
    const vehicle = vehicles.get(expense.vehicle_record_id);
    if (!vehicle || linked.has(expense.vehicle_record_id) || expense.origin !== 'vehicle' ||
        expense.amount !== vehicle.amount || expense.payment_type !== vehicle.payment_type ||
        days.get(expense.day_id)?.date !== vehicle.date) throw new Error('Backup contains an invalid linked fill-up');
    linked.add(expense.vehicle_record_id);
  }
};

const restoreAll = async (db, backup, ledger, cloud = false) => {
  validateBackup(db, backup, ledger, cloud);
  const source=backup.data;
  const rows=Object.fromEntries(TABLES.map(t=>[t,(source[t]||[]).map(row=>({...row}))]));
  for (const table of TABLES) for (const row of rows[table]) for (const key of ASSET_COLUMNS) {
    const uri=row[key];
    if (!cloud && uri && backup.assets?.[uri]) row[key]=await writeAsset(backup.assets[uri]);
  }

  if (getActiveLedger() !== ledger) throw new Error('The active ledger changed during restore');

  // A sync-bound task list belongs to its account and must survive whole-ledger restores.
  const preserveTasks = isTaskSyncBound(ledger);
  const currentTasks = preserveTasks ? safeRows(db, 'tasks') : null;
  if (preserveTasks) rows.tasks = currentTasks;

  try {
    db.execSync('PRAGMA foreign_keys=OFF;');
    db.execSync('BEGIN TRANSACTION;');
    for (const table of [...TABLES].reverse()) {
      if (table === 'tasks' && preserveTasks) continue;
      db.runSync(`DELETE FROM "${table}";`);
    }
    for (const table of TABLES) for (const row of rows[table]) {
      if (table === 'tasks' && preserveTasks) continue;
      const columns=Object.keys(row);
      if (!columns.length) continue;
      const quoted=columns.map(c=>`"${c.replaceAll('"','""')}"`).join(',');
      const slots=columns.map(()=>'?').join(',');
      db.runSync(`INSERT INTO "${table}" (${quoted}) VALUES (${slots});`,columns.map(c=>row[c]));
    }
    rebuildWalletBalances();
    const violations=db.getAllSync('PRAGMA foreign_key_check;');
    if (violations.length) throw new Error('Backup contains broken references; restore was rolled back');
    db.execSync('COMMIT;');
    db.execSync('PRAGMA foreign_keys=ON;');
  } catch (error) {
    try { db.execSync('ROLLBACK;'); } catch (_) {}
    try { db.execSync('PRAGMA foreign_keys=ON;'); } catch (_) {}
    throw error;
  }
  return Object.fromEntries(TABLES.map(t=>[t,rows[t].length]));
};

export const importFromJSON = async (beforeRestore) => {
  const ledger = getActiveLedger();
  const db = getDB();
  const result=await DocumentPicker.getDocumentAsync({type:'application/json',copyToCacheDirectory:true});
  if (result.canceled) return null;
  const backup = JSON.parse(await FileSystem.readAsStringAsync(result.assets[0].uri));
  if (getActiveLedger() !== ledger) throw new Error('The active ledger changed during import');
  if (beforeRestore) {
    validateBackup(db, backup, ledger);
    await beforeRestore();
  }
  return restoreAll(db, backup, ledger);
};

export const restoreFromJSONData = async (backup, beforeRestore) => {
  const ledger = getActiveLedger();
  const db = getDB();
  if (beforeRestore) {
    validateBackup(db, backup, ledger);
    await beforeRestore();
  }
  return restoreAll(db, backup, ledger);
};

// Ignore embedded assets in older cloud snapshots. Local JSON imports remain inclusive.
export const restoreCloudBackup = async (backup, beforeRestore) => {
  const ledger = getActiveLedger();
  const db = getDB();
  validateBackup(db, backup, ledger, true);
  if (beforeRestore) await beforeRestore();
  if (getActiveLedger() !== ledger) throw new Error('The active ledger changed during restore');
  return restoreAll(db, preserveMatchingDevicePhotos(db, backup), ledger, true);
};
