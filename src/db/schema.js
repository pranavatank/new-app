import * as SQLite from 'expo-sqlite';
import { Platform } from 'react-native';
import { DEFAULT_CATEGORIES } from '../constants/defaultCategories';

const databases = { family: null, personal: null };
const initializedLedgers = new Set();
const webDatabases = { family: null, personal: null };
const webInitPromises = { family: null, personal: null };
let ledgerAccountId = null;
let ledgerFamilyId = null;
const validScope = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const getLedgerNamespace = ledger => ledger === 'family' ? ledgerFamilyId : ledgerAccountId;

const databaseName = ledger => {
  if (!ledgerAccountId) return ledger === 'family' ? 'hisab.db' : 'personal_hisab.db';
  const namespace = getLedgerNamespace(ledger);
  if (!namespace) throw new Error('Join a family to open the shared ledger');
  return `rojnishi-${ledger}-${namespace}.db`;
};

export async function setLedgerAccount(accountId, familyId = null) {
  if ((accountId && !validScope.test(accountId)) || (familyId && (!accountId || !validScope.test(familyId)))) {
    throw new Error('Invalid ledger account');
  }
  for (const ledger of ['personal', 'family']) {
    const id = ledger === 'personal' ? accountId : familyId;
    if (id === getLedgerNamespace(ledger) && (ledger === 'personal' || Boolean(accountId) === Boolean(ledgerAccountId))) continue;
    databases[ledger]?.closeSync();
    databases[ledger] = null;
    initializedLedgers.delete(ledger);
  }
  ledgerAccountId = accountId;
  ledgerFamilyId = familyId;
  if (!accountId) return;
  await initializeDatabase('personal');
  if (familyId) await initializeDatabase('family');
  else activeLedger = 'personal';
}
let activeLedger = 'family';

export const getActiveLedger = () => activeLedger;

// Web SQL.js wrapper
const initWebDB = async (ledger) => {
  if (webDatabases[ledger]) return webDatabases[ledger];
  if (webInitPromises[ledger]) return webInitPromises[ledger];
  webInitPromises[ledger] = (async () => {
  
  try {
    const initSqlJs = require('sql.js');
    const SQL = await initSqlJs({
      locateFile: file => `https://sql.js.org/dist/${file}`
    });
    
    // Try to load from localStorage
    const storageKey = ledger === 'family' ? 'hisab_db' : 'personal_hisab_db';
    const saved = localStorage.getItem(storageKey);
    let sqlDB;
    if (saved) {
      const arr = new Uint8Array(JSON.parse(saved));
      sqlDB = new SQL.Database(arr);
    } else {
      sqlDB = new SQL.Database();
    }
    
    // Save to localStorage on changes
    let transactionOpen = false;
    const saveDB = () => {
      const data = sqlDB.export();
      localStorage.setItem(storageKey, JSON.stringify(Array.from(data)));
    };
    
    const wrapper = {
      execSync: (sql) => {
        sqlDB.run(sql);
        const statement = String(sql).trim();
        const begins = /^BEGIN(?:\s+(?:DEFERRED|IMMEDIATE|EXCLUSIVE|TRANSACTION))*\b/i.test(statement);
        const ends = /^(?:COMMIT|ROLLBACK(?!\s+TO))\b/i.test(statement)
          || (begins && /;\s*(?:COMMIT|ROLLBACK)(?:\s+TRANSACTION)?\s*;?$/i.test(statement));
        if (begins) transactionOpen = true;
        if (ends) transactionOpen = false;
        if (!transactionOpen) saveDB();
      },
      runSync: (sql, params) => { sqlDB.run(sql, params); if (!transactionOpen) saveDB(); },
      getFirstSync: (sql, params) => {
        const result = sqlDB.exec(sql, params);
        if (!result[0]) return null;
        const cols = result[0].columns;
        const vals = result[0].values[0];
        if (!vals) return null;
        const obj = {};
        cols.forEach((col, i) => obj[col] = vals[i]);
        return obj;
      },
      getAllSync: (sql, params) => {
        const result = sqlDB.exec(sql, params);
        if (!result[0]) return [];
        const cols = result[0].columns;
        return result[0].values.map(vals => {
          const obj = {};
          cols.forEach((col, i) => obj[col] = vals[i]);
          return obj;
        });
      },
    };
    webDatabases[ledger] = wrapper;
    return wrapper;
  } catch (e) {
    console.error('Web DB init failed:', e);
    throw e;
  }
  })();
  try { return await webInitPromises[ledger]; }
  finally { webInitPromises[ledger] = null; }
};

export const getLedgerDB = ledger => {
  if (ledger !== 'family' && ledger !== 'personal') throw new Error('Unknown ledger');
  if (Platform.OS === 'web') {
    if (!databases[ledger]) {
      throw new Error('Web DB not initialized. Call initializeDatabase first.');
    }
    return databases[ledger];
  }
  if (!databases[ledger]) {
    databases[ledger] = SQLite.openDatabaseSync(databaseName(ledger), { enableChangeListener: !!ledgerAccountId });
  }
  return databases[ledger];
};
export const getDB = () => getLedgerDB(activeLedger);

export const selectLedger = async (ledger) => {
  if (ledger !== 'family' && ledger !== 'personal') throw new Error('Unknown ledger');
  if (!initializedLedgers.has(ledger)) await initializeDatabase(ledger);
  activeLedger = ledger;
};

// ─── Schema ─────────────────────────────────────────────────────────────────

export const initializeDatabase = async (ledger = activeLedger) => {
  if (ledger !== 'family' && ledger !== 'personal') throw new Error('Unknown ledger');
  if (initializedLedgers.has(ledger)) return;
  if (Platform.OS === 'web') {
    databases[ledger] = await initWebDB(ledger);
  } else {
    getLedgerDB(ledger);
  }
  const database = databases[ledger];

  // Days table — one row per active day
  database.execSync(`
    CREATE TABLE IF NOT EXISTS days (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      date             TEXT    NOT NULL UNIQUE,
      deposit_today    REAL    NOT NULL DEFAULT 0,
      closing_balance  REAL    NOT NULL DEFAULT 0
    );
  `);

  // Categories — editable by user
  database.execSync(`
    CREATE TABLE IF NOT EXISTS categories (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      name        TEXT    NOT NULL,
      icon        TEXT    NOT NULL DEFAULT '💰',
      icon_type   TEXT    NOT NULL DEFAULT 'emoji',
      sort_order  INTEGER NOT NULL DEFAULT 99,
      is_active   INTEGER NOT NULL DEFAULT 1
    );
  `);

  // Expenses — core transaction records
  database.execSync(`
    CREATE TABLE IF NOT EXISTS expenses (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      day_id        INTEGER NOT NULL,
      category_id   INTEGER NOT NULL,
      item_id       INTEGER,
      amount        REAL    NOT NULL DEFAULT 0,
      payment_type  TEXT    NOT NULL DEFAULT 'cash',
      place_id      INTEGER,
      note          TEXT,
      created_at    TEXT,
      FOREIGN KEY (day_id)      REFERENCES days(id)       ON DELETE CASCADE,
      FOREIGN KEY (category_id) REFERENCES categories(id),
      FOREIGN KEY (item_id)     REFERENCES category_items(id),
      FOREIGN KEY (place_id)    REFERENCES places(id)
    );
  `);
  // Legacy aggregate rows remain editable separately from individually entered expenses.
  try { database.execSync(`ALTER TABLE expenses ADD COLUMN origin TEXT NOT NULL DEFAULT 'legacy';`); } catch (_) {}
  try { database.execSync(`ALTER TABLE expenses ADD COLUMN created_at TEXT;`); } catch (_) {}
  try { database.execSync('ALTER TABLE expenses ADD COLUMN recurrence_key TEXT;'); } catch (_) {}

  database.execSync(`
    CREATE TABLE IF NOT EXISTS ledger_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      day_id INTEGER NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('receipt','transfer')),
      amount REAL NOT NULL,
      direction TEXT NOT NULL CHECK(direction IN ('in','out')),
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
      FOREIGN KEY(day_id) REFERENCES days(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS purchases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      date TEXT NOT NULL,
      amount REAL,
      shop TEXT NOT NULL DEFAULT '',
      details TEXT NOT NULL DEFAULT '',
      image_uri TEXT,
      category TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS ledger_settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );
  `);
  try { database.execSync("ALTER TABLE ledger_movements ADD COLUMN account TEXT NOT NULL DEFAULT 'wallet' CHECK(account IN ('wallet','locker'));"); } catch (_) {}

  // Places — saved locations
  database.execSync(`
    CREATE TABLE IF NOT EXISTS places (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      name         TEXT    NOT NULL,
      is_favorite  INTEGER NOT NULL DEFAULT 0
    );
  `);

  // Day → Places — which places were visited on a given day
  database.execSync(`
    CREATE TABLE IF NOT EXISTS day_places (
      id        INTEGER PRIMARY KEY AUTOINCREMENT,
      day_id    INTEGER NOT NULL,
      place_id  INTEGER NOT NULL,
      FOREIGN KEY (day_id)   REFERENCES days(id)   ON DELETE CASCADE,
      FOREIGN KEY (place_id) REFERENCES places(id) ON DELETE CASCADE,
      UNIQUE (day_id, place_id)
    );
  `);

  // Notes — daily memory entries
  database.execSync(`
    CREATE TABLE IF NOT EXISTS notes (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      day_id      INTEGER NOT NULL,
      text        TEXT    NOT NULL,
      mood        TEXT    NOT NULL DEFAULT 'other',
      created_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
      FOREIGN KEY (day_id) REFERENCES days(id) ON DELETE CASCADE
    );
  `);

  // Places — add icon column if missing (safe migration)
  try { database.execSync(`ALTER TABLE places ADD COLUMN icon TEXT NOT NULL DEFAULT '📍';`); } catch (_) {}

  // Places — add icon_type column if missing (emoji vs custom photo, same pattern as categories/category_items)
  try { database.execSync(`ALTER TABLE places ADD COLUMN icon_type TEXT NOT NULL DEFAULT 'emoji';`); } catch (_) {}

  // Notes — add mood column if missing (safe migration for existing DBs)
  try { database.execSync(`ALTER TABLE notes ADD COLUMN mood TEXT NOT NULL DEFAULT 'other';`); } catch (_) {}

  // Expenses — add item_id column if missing
  try { database.execSync(`ALTER TABLE expenses ADD COLUMN item_id INTEGER;`); } catch (_) {}

  // Categories — add icon_type column if missing
  try { database.execSync(`ALTER TABLE categories ADD COLUMN icon_type TEXT NOT NULL DEFAULT 'emoji';`); } catch (_) {}

  // Category Items — add icon_type column if missing
  try { database.execSync(`ALTER TABLE category_items ADD COLUMN icon_type TEXT NOT NULL DEFAULT 'emoji';`); } catch (_) {}

  // Tasks — with start date, no end until completed
  database.execSync(`
    CREATE TABLE IF NOT EXISTS tasks (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      title           TEXT    NOT NULL,
      start_date      TEXT    NOT NULL,
      completed_date  TEXT,
      status          TEXT    NOT NULL DEFAULT 'pending'
    );
  `);

  // Durable task synchronization state. These tables intentionally live beside
  try { database.execSync("ALTER TABLE tasks ADD COLUMN assignee_id TEXT;"); } catch (_) {}
  database.execSync(`
    CREATE TRIGGER IF NOT EXISTS task_sync_assignee AFTER UPDATE OF assignee_id ON tasks
    WHEN OLD.assignee_id IS NOT NEW.assignee_id
      AND EXISTS(SELECT 1 FROM task_sync_binding WHERE singleton=1 AND applying_remote=0)
    BEGIN
      INSERT OR IGNORE INTO task_sync_state(local_id,sync_id) VALUES(NEW.id,lower(hex(randomblob(16))));
      INSERT OR REPLACE INTO task_sync_outbox(sync_id,change_id,base_revision,title,start_date,completed_date,status,deleted)
      SELECT sync_id,lower(hex(randomblob(16))),server_revision,NEW.title,NEW.start_date,NEW.completed_date,NEW.status,0
      FROM task_sync_state WHERE local_id=NEW.id;
    END;
  `);
  // the ordinary task table so normal backup/restore keeps the user's data.
  database.execSync(`
    CREATE TABLE IF NOT EXISTS task_sync_binding (
      singleton INTEGER PRIMARY KEY CHECK(singleton=1), owner_id TEXT NOT NULL,
      cursor TEXT, applying_remote INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS task_sync_state (
      local_id INTEGER UNIQUE, sync_id TEXT PRIMARY KEY NOT NULL,
      server_revision INTEGER NOT NULL DEFAULT 0, deleted INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS task_sync_outbox (
      sync_id TEXT PRIMARY KEY, change_id TEXT NOT NULL UNIQUE,
      base_revision INTEGER NOT NULL, title TEXT, start_date TEXT,
      completed_date TEXT, status TEXT, deleted INTEGER NOT NULL
    );
  `);
  database.execSync(`
    CREATE TRIGGER IF NOT EXISTS task_sync_insert AFTER INSERT ON tasks
    WHEN EXISTS(SELECT 1 FROM task_sync_binding WHERE singleton=1 AND applying_remote=0)
    BEGIN
      INSERT OR IGNORE INTO task_sync_state(local_id,sync_id) VALUES(NEW.id,lower(hex(randomblob(16))));
      INSERT OR REPLACE INTO task_sync_outbox(sync_id,change_id,base_revision,title,start_date,completed_date,status,deleted)
      SELECT sync_id,lower(hex(randomblob(16))),server_revision,NEW.title,NEW.start_date,NEW.completed_date,NEW.status,0
      FROM task_sync_state WHERE local_id=NEW.id;
      UPDATE task_sync_state SET deleted=0 WHERE local_id=NEW.id;
    END;
    CREATE TRIGGER IF NOT EXISTS task_sync_update AFTER UPDATE OF title,start_date,completed_date,status ON tasks
    WHEN (OLD.title IS NOT NEW.title OR OLD.start_date IS NOT NEW.start_date OR OLD.completed_date IS NOT NEW.completed_date OR OLD.status IS NOT NEW.status)
      AND EXISTS(SELECT 1 FROM task_sync_binding WHERE singleton=1 AND applying_remote=0)
    BEGIN
      INSERT OR IGNORE INTO task_sync_state(local_id,sync_id) VALUES(NEW.id,lower(hex(randomblob(16))));
      INSERT OR REPLACE INTO task_sync_outbox(sync_id,change_id,base_revision,title,start_date,completed_date,status,deleted)
      SELECT sync_id,lower(hex(randomblob(16))),server_revision,NEW.title,NEW.start_date,NEW.completed_date,NEW.status,0
      FROM task_sync_state WHERE local_id=NEW.id;
      UPDATE task_sync_state SET deleted=0 WHERE local_id=NEW.id;
    END;
    CREATE TRIGGER IF NOT EXISTS task_sync_delete AFTER DELETE ON tasks
    WHEN EXISTS(SELECT 1 FROM task_sync_binding WHERE singleton=1 AND applying_remote=0)
    BEGIN
      INSERT OR IGNORE INTO task_sync_state(local_id,sync_id) VALUES(OLD.id,lower(hex(randomblob(16))));
      INSERT OR REPLACE INTO task_sync_outbox(sync_id,change_id,base_revision,title,start_date,completed_date,status,deleted)
      SELECT sync_id,lower(hex(randomblob(16))),server_revision,OLD.title,OLD.start_date,OLD.completed_date,OLD.status,1
      FROM task_sync_state WHERE local_id=OLD.id;
      UPDATE task_sync_state SET deleted=1 WHERE local_id=OLD.id;
    END;
  `);

  // Category Items — items under each category (e.g., rice, wheat under grains)
  database.execSync(`
    CREATE TABLE IF NOT EXISTS category_items (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      category_id     INTEGER NOT NULL,
      name            TEXT    NOT NULL,
      icon            TEXT    NOT NULL DEFAULT '📦',
      icon_type       TEXT    NOT NULL DEFAULT 'emoji',
      is_active       INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
    );
  `);

  // Vehicle Records — bike mileage tracking
  database.execSync(`
    CREATE TABLE IF NOT EXISTS vehicle_records (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      date            TEXT    NOT NULL,
      reading         INTEGER NOT NULL,
      liters          REAL    NOT NULL,
      price_per_liter REAL    NOT NULL,
      amount          REAL    NOT NULL,
      payment_type    TEXT    NOT NULL DEFAULT 'online',
      created_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
    );
  `);
  // Only new fill-ups receive a link. Historical aggregate expenses are ambiguous.
  try { database.execSync('ALTER TABLE expenses ADD COLUMN vehicle_record_id INTEGER REFERENCES vehicle_records(id);'); } catch (_) {}

  // Recurring Expenses — user-defined rules auto-posted on cold start
  database.execSync(`
    CREATE TABLE IF NOT EXISTS recurring_expenses (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      category_id    INTEGER NOT NULL,
      item_id        INTEGER,
      amount         REAL    NOT NULL DEFAULT 0,
      payment_type   TEXT    NOT NULL DEFAULT 'cash',
      note           TEXT,
      frequency      TEXT    NOT NULL DEFAULT 'monthly',
      day_of_month   INTEGER NOT NULL DEFAULT 1,
      day_of_week    INTEGER NOT NULL DEFAULT 1,
      next_due_date  TEXT    NOT NULL,
      is_active      INTEGER NOT NULL DEFAULT 1,
      created_at     TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
      FOREIGN KEY (category_id) REFERENCES categories(id),
      FOREIGN KEY (item_id)     REFERENCES category_items(id)
    );
  `);

  database.execSync(`
    CREATE INDEX IF NOT EXISTS expenses_by_day ON expenses(day_id);
    CREATE INDEX IF NOT EXISTS expense_places_by_category ON expenses(category_id, day_id, place_id) WHERE place_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS ledger_movements_by_day ON ledger_movements(day_id);
    CREATE UNIQUE INDEX IF NOT EXISTS expenses_by_occurrence ON expenses(recurrence_key)
      WHERE recurrence_key IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS expenses_by_vehicle ON expenses(vehicle_record_id)
      WHERE vehicle_record_id IS NOT NULL;
  `);

  // Seed default categories only if table is empty
  const count = database.getFirstSync('SELECT COUNT(*) as cnt FROM categories;');
  if (count.cnt === 0) {
    DEFAULT_CATEGORIES.forEach(cat => {
      database.runSync(
        'INSERT INTO categories (name, icon, sort_order) VALUES (?, ?, ?);',
        [cat.name, cat.icon, cat.sort_order]
      );
    });
  }
  initializedLedgers.add(ledger);
};
