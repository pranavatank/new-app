// Local two-device integration test. No network, credentials or production data.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { DatabaseSync } = require('node:sqlite');
const { DEFAULT_CATEGORIES } = require('../src/constants/defaultCategories.js');

function loadModule(path, globals, names) {
  const source = fs.readFileSync(require.resolve(path), 'utf8')
    .replace(/^\uFEFF/, '').replace(/^import .*;\r?$/gm, '').replace(/\bexport (?=(?:async )?(?:const|function)\b)/g, '');
  const context = { ...globals, console };
  vm.runInNewContext(`${source}\n;this.exports = {${names.join(',')}};`, context, { filename: path });
  return context.exports;
}

function device() {
  const databases = new Map();
  function openDatabaseSync(name) {
    const sqlite = new DatabaseSync(':memory:', { enableDoubleQuotedStringLiterals: true });
    const wrapper = {
      execSync: sql => sqlite.exec(sql),
      runSync: (sql, params = []) => sqlite.prepare(sql).run(...params),
      getFirstSync: (sql, params = []) => sqlite.prepare(sql).get(...params) ?? null,
      getAllSync: (sql, params = []) => sqlite.prepare(sql).all(...params),
      closeSync: () => sqlite.close(),
    };
    databases.set(name, wrapper);
    return wrapper;
  }
  const schema = loadModule('../src/db/schema.js', {
    SQLite: { openDatabaseSync }, Platform: { OS: 'android' }, DEFAULT_CATEGORIES,
  }, ['initializeDatabase', 'getLedgerDB', 'getDB', 'getActiveLedger', 'selectLedger']);
  const queries = loadModule('../src/db/queries.js', schema, [
    'getOrCreateDay', 'getDayData', 'getLockerBalance', 'recalculateBalance', 'setExpenseAmount',
    'addTask', 'updateTask', 'completeTask', 'deleteTask', 'addVehicleRecord', 'updateVehicleRecord',
    'deleteVehicleRecord', 'addRecurringExpense',
  ]);
  const ledger = loadModule('../src/db/ledger.js', { ...schema, ...queries }, [
    'saveExpense', 'saveMovement', 'saveDailyNote', 'savePurchase', 'setLockerOpeningBalance',
  ]);
  const sync = loadModule('../src/db/ledgerSync.js', { ...schema, DEFAULT_CATEGORIES }, [
    'readLedgerSyncBatch', 'applyLedgerSyncBatch', 'listLedgerConflicts',
  ]);
  const tasks = loadModule('../src/db/taskSync.js', schema, ['readTaskSyncBatch', 'applyTaskSyncBatch']);
  return { schema, queries, ledger, sync, tasks, db: scope => schema.getLedgerDB(scope), databases };
}

// Simulate the server's accepted snapshots. Reverse delivery deliberately tests
// deferred foreign keys. The real HTTP server and authorization are outside this test.
function transport(a, b, scope, namespace, server) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const batch = a.sync.readLedgerSyncBatch(scope, namespace);
    const records = batch.changes.map(change => ({ ...change, revision: ++server.revision }));
    const acks = records.map(record => ({ sync_id: record.sync_id, change_id: record.change_id, applied: true, record }));
    server.records.push(...records);
    a.sync.applyLedgerSyncBatch(scope, namespace, { acks, changes: records, cursor: server.revision });
    b.sync.applyLedgerSyncBatch(scope, namespace, { changes: [...server.records].reverse(), cursor: server.revision });
    if (!records.length && !a.sync.readLedgerSyncBatch(scope, namespace).changes.length) return;
  }
  throw new Error('Ledger synchronization did not settle');
}

function transportTasks(a, b, scope, namespace, server) {
  const batch = a.tasks.readTaskSyncBatch(scope, namespace, 'member-a');
  const records = batch.changes.map(change => ({ ...change, revision: ++server.revision }));
  const changes = records.map(record => ({ ...record }));
  server.tasks.push(...changes);
  a.tasks.applyTaskSyncBatch(scope, namespace, {
    acks: records.map(record => ({ sync_id: record.sync_id, change_id: record.change_id, applied: true, task: record })),
    changes: [], cursor: server.revision,
  });
  b.tasks.applyTaskSyncBatch(scope, namespace, { changes: server.tasks, cursor: server.revision });
}

async function main() {
  const a = device(), b = device();
  for (const d of [a, b]) for (const scope of ['family', 'personal']) {
    await d.schema.initializeDatabase(scope);
    // Avoid seeded defaults so every row under test is explicitly synthetic.
    d.db(scope).runSync('DELETE FROM categories');
  }
  const family = a.db('family');
  family.runSync("INSERT INTO categories(name,icon) VALUES('Test groceries','🥦')");
  const category = family.getFirstSync('SELECT id FROM categories').id;
  family.runSync("INSERT INTO category_items(category_id,name) VALUES(?, 'Test rice')", [category]);
  const item = family.getFirstSync('SELECT id FROM category_items').id;
  family.runSync("INSERT INTO places(name,icon,icon_type) VALUES('Test market','file:///private-place.jpg','photo')");
  const place = family.getFirstSync('SELECT id FROM places').id;
  a.ledger.setLockerOpeningBalance(1000);
  a.ledger.saveMovement({ date: '2026-12-01', kind: 'receipt', direction: 'in', account: 'wallet', amount: 500, note: 'Test cash' });
  a.ledger.saveMovement({ date: '2026-12-01', kind: 'transfer', direction: 'in', amount: 100, note: 'Test transfer' });
  a.ledger.saveExpense({ date: '2026-12-01', categoryId: category, itemId: item, amount: 25, paymentType: 'cash', note: 'Test expense' });
  const day = family.getFirstSync("SELECT id FROM days WHERE date='2026-12-01'").id;
  family.runSync('INSERT INTO day_places(day_id,place_id) VALUES(?,?)', [day, place]);
  a.ledger.saveDailyNote({ date: '2026-12-01', text: 'Test daily note' });
  a.ledger.savePurchase({ name: 'Test kettle', date: '2026-12-01', amount: 700, shop: 'Test shop', details: 'Test warranty', category: 'Kitchen', image_uri: 'file:///private-purchase.jpg' });
  a.queries.addRecurringExpense({ categoryId: category, itemId: item, amount: 50, paymentType: 'online', note: 'Test recurring', frequency: 'monthly', dayOfMonth: 5 });
  a.queries.addVehicleRecord('2026-12-01', 1000, 2, 100, 200, 'online');
  a.queries.addTask('Test family task', '2026-12-01', 'member-b');
  // A separate personal database must never leak into the family feed.
  a.db('personal').runSync("INSERT INTO days(date) VALUES('2026-12-01')");
  a.db('personal').runSync("INSERT INTO notes(day_id,text) VALUES(1,'Private personal note')");
  const server = { revision: 0, records: [], tasks: [] };
  transport(a, b, 'family', 'family-test', server);
  transportTasks(a, b, 'family', 'family-test', server);
  const peer = b.db('family');
  const row = sql => peer.getFirstSync(sql);
  assert.equal(row('SELECT c.name FROM categories c JOIN category_items i ON i.category_id=c.id').name, 'Test groceries');
  assert.equal(row('SELECT i.name FROM expenses e JOIN category_items i ON i.id=e.item_id WHERE e.amount=25').name, 'Test rice');
  assert.equal(row('SELECT p.name FROM day_places v JOIN places p ON p.id=v.place_id JOIN days d ON d.id=v.day_id').name, 'Test market');
  assert.equal(row('SELECT text FROM notes').text, 'Test daily note');
  assert.equal(row('SELECT amount FROM purchases').amount, 700);
  assert.equal(row('SELECT image_uri FROM purchases').image_uri, null);
  assert.equal(row('SELECT icon_type FROM places').icon_type, 'emoji');
  assert.equal(row("SELECT value FROM ledger_settings WHERE key='locker_opening'").value, '1000');
  assert.equal(row('SELECT closing_balance FROM days').closing_balance, 575);
  assert.equal(row('SELECT COUNT(*) AS count FROM ledger_movements').count, 2);
  assert.equal(row('SELECT i.name FROM recurring_expenses r JOIN category_items i ON i.id=r.item_id').name, 'Test rice');
  assert.equal(row('SELECT reading FROM vehicle_records').reading, 1000);
  assert.equal(row('SELECT assignee_id FROM tasks').assignee_id, 'member-b');
  assert.equal(row("SELECT COUNT(*) AS count FROM notes WHERE text='Private personal note'").count, 0);
  assert.equal(b.db('personal').getFirstSync('SELECT COUNT(*) AS count FROM notes').count, 0);
  assert.throws(() => a.sync.readLedgerSyncBatch('family', 'different-family'), /another account/);
  assert.throws(() => a.tasks.readTaskSyncBatch('family', 'different-family'), /another sync account/);
  assert.equal(b.sync.listLedgerConflicts('family').length, 0);

  // Edits from the second device return to the first, preserving local photos.
  peer.runSync("UPDATE purchases SET amount=650, image_uri='file:///device-b.jpg'");
  peer.runSync("UPDATE notes SET text='Edited on device B'");
  b.queries.updateTask(peer.getFirstSync('SELECT id FROM tasks').id, 'Updated family task', '2026-12-01', 'member-a');
  transport(b, a, 'family', 'family-test', server);
  transportTasks(b, a, 'family', 'family-test', server);
  assert.equal(family.getFirstSync('SELECT amount FROM purchases').amount, 650);
  assert.equal(family.getFirstSync('SELECT image_uri FROM purchases').image_uri, 'file:///private-purchase.jpg');
  assert.equal(family.getFirstSync('SELECT text FROM notes').text, 'Edited on device B');
  assert.equal(family.getFirstSync('SELECT assignee_id FROM tasks').assignee_id, 'member-a');
  assert.ok(server.records.every(record => !JSON.stringify(record.data).includes('file:///')));

  // A second user's family task travels back with its assignment and completion.
  await b.schema.selectLedger('family');
  b.queries.addTask('Test task for parent', '2026-12-02', 'member-a');
  transportTasks(b, a, 'family', 'family-test', server);
  const parentTask = family.getFirstSync("SELECT id,assignee_id FROM tasks WHERE title='Test task for parent'");
  assert.equal(parentTask.assignee_id, 'member-a');
  a.queries.completeTask(parentTask.id);
  transportTasks(a, b, 'family', 'family-test', server);
  assert.equal(peer.getFirstSync("SELECT status FROM tasks WHERE title='Test task for parent'").status, 'completed');

  // The same account's personal ledger syncs independently of its family ledger.
  const personalServer = { revision: 0, records: [], tasks: [] };
  transport(a, b, 'personal', 'personal-test', personalServer);
  assert.equal(b.db('personal').getFirstSync('SELECT text FROM notes').text, 'Private personal note');
  assert.equal(peer.getFirstSync("SELECT COUNT(*) AS count FROM notes WHERE text='Private personal note'").count, 0);
  assert.equal(b.db('personal').getFirstSync("SELECT COUNT(*) AS count FROM notes WHERE text='Edited on device B'").count, 0);
  assert.throws(() => a.sync.readLedgerSyncBatch('personal', 'another-person'), /another account/);
  for (const d of [a, b]) for (const db of d.databases.values()) db.closeSync();
  console.log('Local two-device ledger matrix passed (family/personal, references, cash, notes, purchases, recurring, vehicle and tasks).');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
