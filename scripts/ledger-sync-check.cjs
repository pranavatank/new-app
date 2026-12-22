const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { DatabaseSync } = require('node:sqlite');

function createDevice() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(`
    CREATE TABLE categories(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT,icon TEXT,icon_type TEXT,sort_order INTEGER,is_active INTEGER);
    CREATE TABLE places(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT,icon TEXT,icon_type TEXT,is_favorite INTEGER);
    CREATE TABLE days(id INTEGER PRIMARY KEY AUTOINCREMENT,date TEXT UNIQUE,deposit_today REAL,closing_balance REAL DEFAULT 0);
    CREATE TABLE category_items(id INTEGER PRIMARY KEY AUTOINCREMENT,category_id INTEGER,name TEXT,icon TEXT,icon_type TEXT,is_active INTEGER);
    CREATE TABLE day_places(id INTEGER PRIMARY KEY AUTOINCREMENT,day_id INTEGER,place_id INTEGER,UNIQUE(day_id,place_id));
    CREATE TABLE expenses(id INTEGER PRIMARY KEY AUTOINCREMENT,day_id INTEGER,category_id INTEGER,item_id INTEGER,amount REAL,payment_type TEXT,place_id INTEGER,note TEXT,created_at TEXT,origin TEXT,recurrence_key TEXT,vehicle_record_id INTEGER UNIQUE REFERENCES vehicle_records(id));
    CREATE TABLE notes(id INTEGER PRIMARY KEY AUTOINCREMENT,day_id INTEGER,text TEXT,mood TEXT,created_at TEXT);
    CREATE TABLE vehicle_records(id INTEGER PRIMARY KEY AUTOINCREMENT,date TEXT,reading INTEGER,liters REAL,price_per_liter REAL,amount REAL,payment_type TEXT,created_at TEXT);
    CREATE TABLE recurring_expenses(id INTEGER PRIMARY KEY AUTOINCREMENT,category_id INTEGER,item_id INTEGER,amount REAL,payment_type TEXT,note TEXT,frequency TEXT,day_of_month INTEGER,day_of_week INTEGER,next_due_date TEXT,is_active INTEGER,created_at TEXT);
    CREATE TABLE ledger_movements(id INTEGER PRIMARY KEY AUTOINCREMENT,day_id INTEGER,kind TEXT,amount REAL,direction TEXT,note TEXT,created_at TEXT,account TEXT);
    CREATE TABLE purchases(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT,date TEXT,amount REAL,shop TEXT,details TEXT,category TEXT,image_uri TEXT);
    CREATE TABLE ledger_settings(key TEXT PRIMARY KEY,value TEXT);
  `);
  return {
    execSync: sql => sqlite.exec(sql),
    runSync: (sql, params = []) => sqlite.prepare(sql).run(...params),
    getFirstSync: (sql, params = []) => sqlite.prepare(sql).get(...params),
    getAllSync: (sql, params = []) => sqlite.prepare(sql).all(...params),
  };
}

function syncApi(db) {
  const source = fs.readFileSync(require.resolve('../src/db/ledgerSync.js'), 'utf8')
    .replace(/^import .*;$/gm, '').replace(/export function /g, 'function ');
  const context = { getLedgerDB: () => db, DEFAULT_CATEGORIES: require('../src/constants/defaultCategories.js').DEFAULT_CATEGORIES };
  vm.runInNewContext(source + '\nthis.api = {readLedgerSyncBatch,applyLedgerSyncBatch,listLedgerConflicts,resolveLedgerConflict};', context);
  return context.api;
}

const first = createDevice();
const second = createDevice();
first.runSync("INSERT INTO categories(name,icon,icon_type,sort_order,is_active) VALUES('Food','🍚','emoji',1,1)");
second.runSync("INSERT INTO categories(name,icon,icon_type,sort_order,is_active) VALUES('Food','🍚','emoji',1,1)");
const a = syncApi(first);
const b = syncApi(second);
const initial = a.readLedgerSyncBatch('family', 'family-id');
b.readLedgerSyncBatch('family', 'family-id');
assert.equal(initial.changes.length, 1);
assert.equal(initial.changes[0].sync_id, b.readLedgerSyncBatch('family', 'family-id').changes[0].sync_id);
const category = { ...initial.changes[0], revision: 1 };
const ack = { sync_id: category.sync_id, change_id: category.change_id, applied: true, record: category };
a.applyLedgerSyncBatch('family', 'family-id', { acks: [ack], changes: [category], cursor: 1 });
b.applyLedgerSyncBatch('family', 'family-id', { acks: [{ ...ack, change_id: b.readLedgerSyncBatch('family', 'family-id').changes[0].change_id }], changes: [category], cursor: 1 });
first.runSync("INSERT INTO days(date,deposit_today) VALUES('2026-12-18',100)");
first.runSync("INSERT INTO expenses(day_id,category_id,amount,payment_type,origin) VALUES(1,1,25,'cash','manual')");
const pending = a.readLedgerSyncBatch('family', 'family-id').changes;
assert.deepEqual(Array.from(pending, row => row.table_name), ['days', 'expenses']);
const records = pending.map((row, index) => ({ ...row, revision: index + 2 }));
a.applyLedgerSyncBatch('family', 'family-id', { acks: records.map(record => ({
  sync_id: record.sync_id, change_id: record.change_id, applied: true, record,
})), changes: records, cursor: 3 });
b.applyLedgerSyncBatch('family', 'family-id', { acks: [], changes: records, cursor: 3 });
assert.equal(second.getFirstSync('SELECT amount FROM expenses').amount, 25);
assert.equal(second.getFirstSync('SELECT closing_balance FROM days').closing_balance, 75);
second.runSync('UPDATE expenses SET amount=30');
const local = b.readLedgerSyncBatch('family', 'family-id').changes[0];
const remote = { ...records[1], revision: 4, data: { ...records[1].data, amount: 40 } };
b.applyLedgerSyncBatch('family', 'family-id', { acks: [{
  sync_id: local.sync_id, change_id: local.change_id, applied: false, record: remote,
}], changes: [remote], cursor: 4 });
assert.equal(b.listLedgerConflicts('family').length, 1);
assert.equal(second.getFirstSync('SELECT amount FROM expenses').amount, 30);
b.resolveLedgerConflict('family', local.sync_id, 'remote');
b.applyLedgerSyncBatch('family', 'family-id', { acks: [], changes: [], cursor: 4 });
assert.equal(second.getFirstSync('SELECT amount FROM expenses').amount, 40);
assert.equal(second.getFirstSync('SELECT closing_balance FROM days').closing_balance, 60);
second.runSync("INSERT INTO purchases(name,date,amount,shop,details,category,image_uri) VALUES('Phone','2026-12-18',500,'Shop','','','file:///private.jpg')");
const purchase = b.readLedgerSyncBatch('family', 'family-id').changes[0];
assert.equal(purchase.data.image_uri, undefined);
const purchaseRecord = { ...purchase, revision: 5 };
b.applyLedgerSyncBatch('family', 'family-id', { acks: [{
  sync_id: purchase.sync_id, change_id: purchase.change_id, applied: true, record: purchaseRecord,
}], changes: [purchaseRecord], cursor: 5 });
b.applyLedgerSyncBatch('family', 'family-id', { acks: [], changes: [{
  ...purchaseRecord, revision: 6, data: { ...purchase.data, amount: 450 },
}], cursor: 6 });
assert.equal(second.getFirstSync('SELECT image_uri FROM purchases').image_uri, 'file:///private.jpg');
assert.equal(second.getFirstSync('SELECT amount FROM purchases').amount, 450);
second.runSync('UPDATE purchases SET amount=425');
const inFlight = b.readLedgerSyncBatch('family', 'family-id').changes[0];
second.runSync('UPDATE purchases SET amount=400');
b.applyLedgerSyncBatch('family', 'family-id', { acks: [{
  sync_id: inFlight.sync_id, change_id: inFlight.change_id, applied: true,
  record: { ...inFlight, revision: 7 },
}], changes: [], cursor: 7 });
const newer = b.readLedgerSyncBatch('family', 'family-id').changes[0];
assert.equal(newer.data.amount, 400);
assert.equal(newer.base_revision, 7);
assert.throws(() => b.readLedgerSyncBatch('family', 'other-family'), /another account/);

// Separate expenses created offline retain their own IDs on upload and share
// the same stable synced place even when the devices use different local IDs.
const offlineA = createDevice(), offlineB = createDevice();
for (const device of [offlineA, offlineB]) {
  device.runSync("INSERT INTO categories(name,icon,icon_type,sort_order,is_active) VALUES('Cafe','🍴','emoji',1,1)");
  device.runSync("INSERT INTO days(date,deposit_today) VALUES('2026-12-18',0)");
  device.runSync("INSERT INTO places(name,icon,icon_type,is_favorite) VALUES('Corner Cafe','📍','emoji',1)");
}
const offlineApis = [syncApi(offlineA), syncApi(offlineB)];
const setup = offlineApis.map(api => api.readLedgerSyncBatch('family', 'shared-offline').changes);
const setupRecords = setup[0].map((r, index) => ({ ...r, revision: index + 1 }));
const acknowledgements = (changes, records) => changes.map((r, index) => ({
  sync_id: r.sync_id, change_id: r.change_id, applied: true, record: records[index],
}));
offlineApis.forEach((api, i) => api.applyLedgerSyncBatch('family', 'shared-offline', {
  acks: acknowledgements(setup[i], setupRecords), changes: setupRecords, cursor: setupRecords.length,
}));
offlineA.runSync("INSERT INTO expenses(day_id,category_id,amount,payment_type,place_id,origin) VALUES(1,1,32,'cash',1,'entry')");
offlineB.runSync("INSERT INTO expenses(day_id,category_id,amount,payment_type,place_id,origin) VALUES(1,1,48,'cash',1,'entry')");
const uploads = offlineApis.map(api => api.readLedgerSyncBatch('family', 'shared-offline').changes[0]);
assert.notEqual(uploads[0].sync_id, uploads[1].sync_id);
assert.equal(uploads[0].data.place_id, setupRecords.find(row => row.table_name === 'places').sync_id);
const uploaded = uploads.map((row, i) => ({ ...row, revision: setupRecords.length + i + 1 }));
offlineApis.forEach((api, i) => assert.equal(api.applyLedgerSyncBatch('family', 'shared-offline', {
  acks: acknowledgements([uploads[i]], [uploaded[i]]), changes: uploaded, cursor: uploaded.at(-1).revision,
}).conflicts, 0));
for (const device of [offlineA, offlineB]) {
  assert.deepEqual(device.getAllSync('SELECT amount FROM expenses ORDER BY amount').map(row => row.amount), [32, 48]);
  assert.equal(device.getFirstSync('SELECT COUNT(*) AS linked FROM expenses e JOIN places p ON p.id=e.place_id').linked, 2);
}

const fresh = createDevice();
fresh.runSync("INSERT INTO categories(name,icon,icon_type,sort_order,is_active) VALUES('Food','🥗','emoji',1,1)");
const c = syncApi(fresh);
assert.equal(c.readLedgerSyncBatch('family', 'family-id').changes.length, 0);
const editedDefault = {
  sync_id: 'categories:466f6f64', change_id: 'a'.repeat(32), table_name: 'categories',
  revision: 10, deleted: false, data: { name: 'Food', icon: '🍚', icon_type: 'emoji', sort_order: 1, is_active: 0 },
};
const initialPull = c.applyLedgerSyncBatch('family', 'family-id', { changes: [editedDefault], cursor: 10 });
assert.equal(initialPull.conflicts, 0);
assert.equal(fresh.getFirstSync('SELECT is_active FROM categories').is_active, 0);
assert.equal(c.readLedgerSyncBatch('family', 'family-id').changes.length, 0);
const missing = createDevice();
missing.runSync("INSERT INTO categories(name,icon,icon_type,sort_order,is_active) VALUES('Food','🥗','emoji',1,1)");
const d = syncApi(missing);
d.readLedgerSyncBatch('family', 'family-id');
assert.equal(d.applyLedgerSyncBatch('family', 'family-id', { changes: [], cursor: 0 }).needsPush, true);
const pendingDefault = d.readLedgerSyncBatch('family', 'family-id').changes[0];
const held = d.applyLedgerSyncBatch('family', 'family-id', { acks: [{
  sync_id: pendingDefault.sync_id, change_id: pendingDefault.change_id, applied: false, reason: 'dependency', record: null,
}], changes: [], cursor: 0 });
assert.equal(held.blocked, 1);
assert.equal(d.readLedgerSyncBatch('family', 'family-id').changes.length, 0);
d.applyLedgerSyncBatch('family', 'family-id', { acks: [{
  sync_id: pendingDefault.sync_id, change_id: pendingDefault.change_id, applied: false, reason: 'invalid', record: null,
}], changes: [], cursor: 0 });
const invalid = d.listLedgerConflicts('family')[0];
assert.equal(invalid.error, 'invalid');
assert.equal(invalid.local.data.name, 'Food');
assert.equal(invalid.remote, null);
// Linked fill-ups use sync IDs, even when local SQLite IDs differ.
const vehicleA = createDevice(), vehicleB = createDevice();
vehicleA.runSync("INSERT INTO categories(name,icon,icon_type,sort_order,is_active) VALUES('Fuel','⛽','emoji',42,1)");
vehicleB.runSync("INSERT INTO categories(name,icon,icon_type,sort_order,is_active) VALUES('temporary','x','emoji',1,1)");
vehicleB.runSync("DELETE FROM categories");
vehicleB.runSync("INSERT INTO categories(name,icon,icon_type,sort_order,is_active) VALUES('Fuel','⛽','emoji',42,1)");
vehicleB.runSync("INSERT INTO vehicle_records(date,reading,liters,price_per_liter,amount,payment_type,created_at) VALUES('2026-01-01',1,1,1,1,'cash','x')");
vehicleB.runSync("DELETE FROM vehicle_records");
const va = syncApi(vehicleA), vb = syncApi(vehicleB);
const fuelA = va.readLedgerSyncBatch('family','vehicle-family').changes[0];
const fuelB = vb.readLedgerSyncBatch('family','vehicle-family').changes[0];
const fuelRecord = { ...fuelA, revision: 1 };
for (const [api, localFuel] of [[va,fuelA],[vb,fuelB]]) api.applyLedgerSyncBatch('family','vehicle-family',{
  acks:[{sync_id:localFuel.sync_id,change_id:localFuel.change_id,applied:true,record:fuelRecord}],changes:[fuelRecord],cursor:1,
});
vehicleA.runSync("INSERT INTO days(date,deposit_today) VALUES('2026-01-10',1000)");
vehicleA.runSync("INSERT INTO vehicle_records(date,reading,liters,price_per_liter,amount,payment_type,created_at) VALUES('2026-01-10',100.5,2,100,200,'cash','x')");
vehicleA.runSync("INSERT INTO expenses(day_id,category_id,amount,payment_type,origin,vehicle_record_id) VALUES(1,1,200,'cash','vehicle',1)");
const linkedBatch = va.readLedgerSyncBatch('family','vehicle-family').changes;
assert.deepEqual(Array.from(linkedBatch, row => row.table_name), ['days','vehicle_records','expenses']);
assert.equal(linkedBatch[2].data.vehicle_record_id,linkedBatch[1].sync_id);
const linkedRecords = linkedBatch.map((row,i) => ({...row,revision:i+2}));
vb.applyLedgerSyncBatch('family','vehicle-family',{changes:linkedRecords,cursor:4});
const localVehicle = vehicleB.getFirstSync('SELECT id FROM vehicle_records').id;
assert.notEqual(localVehicle,1);
assert.equal(vehicleB.getFirstSync('SELECT vehicle_record_id FROM expenses').vehicle_record_id,localVehicle);
assert.equal(vehicleB.getFirstSync('SELECT closing_balance FROM days').closing_balance,800);
const legacyPayload = {...linkedRecords[2],revision:5,data:{...linkedRecords[2].data}};
delete legacyPayload.data.vehicle_record_id;
vb.applyLedgerSyncBatch('family','vehicle-family',{changes:[legacyPayload,linkedRecords[1]],cursor:5});
assert.equal(vehicleB.getFirstSync('SELECT vehicle_record_id FROM expenses').vehicle_record_id,localVehicle);
vehicleB.runSync('UPDATE vehicle_records SET liters=2.5');
const pairedEdit = vb.readLedgerSyncBatch('family','vehicle-family').changes;
assert.deepEqual(Array.from(pairedEdit, row => row.table_name), ['vehicle_records','expenses']);
assert.ok(pairedEdit.every(row => row.vehicle_links_v1 && row.vehicle_pair_id === linkedBatch[1].sync_id));
const editRecords = pairedEdit.map((row,i) => ({...row,revision:i+6}));
vb.applyLedgerSyncBatch('family','vehicle-family',{acks:editRecords.map(record => ({
  sync_id:record.sync_id,change_id:record.change_id,applied:true,record,
})),changes:editRecords,cursor:7});
// A page must never expose just half of a linked fill-up.
const remoteVehicle = {...editRecords[0],revision:8,data:{...editRecords[0].data,amount:220}};
const remoteExpense = {...editRecords[1],revision:9,data:{...editRecords[1].data,amount:220}};
vb.applyLedgerSyncBatch('family','vehicle-family',{changes:[remoteVehicle],cursor:8});
assert.equal(vehicleB.getFirstSync('SELECT amount FROM vehicle_records').amount,200);
vb.applyLedgerSyncBatch('family','vehicle-family',{changes:[remoteExpense],cursor:9});
assert.equal(vehicleB.getFirstSync('SELECT amount FROM vehicle_records').amount,220);
assert.equal(vehicleB.getFirstSync('SELECT amount FROM expenses').amount,220);
// A local edit holds both remote records for one conflict decision.
vehicleB.runSync('UPDATE vehicle_records SET liters=3');
vb.readLedgerSyncBatch('family','vehicle-family');
const conflictVehicle = {...remoteVehicle,revision:10,data:{...remoteVehicle.data,amount:230}};
const conflictExpense = {...remoteExpense,revision:11,data:{...remoteExpense.data,amount:230}};
vb.applyLedgerSyncBatch('family','vehicle-family',{changes:[conflictVehicle,conflictExpense],cursor:11});
assert.equal(vehicleB.getFirstSync('SELECT amount FROM vehicle_records').amount,220);
assert.equal(vehicleB.getFirstSync('SELECT amount FROM expenses').amount,220);
assert.equal(vb.listLedgerConflicts('family').length,2);
vb.resolveLedgerConflict('family',conflictVehicle.sync_id,'remote');
vb.applyLedgerSyncBatch('family','vehicle-family',{});
assert.equal(vehicleB.getFirstSync('SELECT amount FROM vehicle_records').amount,230);
assert.equal(vehicleB.getFirstSync('SELECT amount FROM expenses').amount,230);
vehicleB.runSync('DELETE FROM expenses');
vehicleB.runSync('DELETE FROM vehicle_records');
const pairedDelete = vb.readLedgerSyncBatch('family','vehicle-family').changes;
assert.deepEqual(Array.from(pairedDelete, row => row.table_name), ['expenses','vehicle_records']);
assert.ok(pairedDelete.every(row => row.deleted && row.vehicle_pair_id === linkedBatch[1].sync_id));
assert.ok(pairedDelete.every(row => row.vehicle_links_v1));
console.log('Ledger synchronization SQLite checks passed.');
