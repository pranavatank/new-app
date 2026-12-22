import { getLedgerDB } from './schema';
import { DEFAULT_CATEGORIES } from '../constants/defaultCategories';

// Foreign keys travel as stable record IDs. Device image paths and derived
// balances never enter the wire format.
const tables = {
  categories: { fields: ['name', 'icon', 'icon_type', 'sort_order', 'is_active'], natural: 'name' },
  places: { fields: ['name', 'icon', 'icon_type', 'is_favorite'], natural: 'name' },
  days: { fields: ['date', 'deposit_today'], natural: 'date' },
  category_items: { fields: ['category_id', 'name', 'icon', 'icon_type', 'is_active'], refs: { category_id: 'categories' }, natural: 'name' },
  day_places: { fields: ['day_id', 'place_id'], refs: { day_id: 'days', place_id: 'places' }, natural: '' },
  vehicle_records: { fields: ['date', 'reading', 'liters', 'price_per_liter', 'amount', 'payment_type', 'created_at'] },
  recurring_expenses: { fields: ['category_id', 'item_id', 'amount', 'payment_type', 'note', 'frequency', 'day_of_month', 'day_of_week', 'next_due_date', 'is_active', 'created_at'], refs: { category_id: 'categories', item_id: 'category_items' } },
  expenses: { fields: ['day_id', 'category_id', 'item_id', 'amount', 'payment_type', 'place_id', 'note', 'created_at', 'origin', 'recurrence_key', 'vehicle_record_id'], refs: { day_id: 'days', category_id: 'categories', item_id: 'category_items', place_id: 'places', vehicle_record_id: 'vehicle_records' } },
  notes: { fields: ['day_id', 'text', 'mood', 'created_at'], refs: { day_id: 'days' } },
  ledger_movements: { fields: ['day_id', 'kind', 'amount', 'direction', 'note', 'created_at', 'account'], refs: { day_id: 'days' } },
  purchases: { fields: ['name', 'date', 'amount', 'shop', 'details', 'category'] },
  ledger_settings: { fields: ['value'], natural: 'key', key: 'key' },
};
const iconDefaults = { categories: '💰', places: '📍', category_items: '📦' };
const keyOf = table => tables[table].key || 'id';
const atomic = (db, work) => {
  db.execSync('BEGIN TRANSACTION;');
  try { const result = work(); db.execSync('COMMIT;'); return result; }
  catch (error) { try { db.execSync('ROLLBACK;'); } catch (_) {} throw error; }
};
const stateFor = (db, table, id) => db.getFirstSync(
  'SELECT * FROM ledger_record_state WHERE table_name=? AND local_id=?;', [table, String(id)]);
const bySyncId = (db, id) => db.getFirstSync('SELECT * FROM ledger_record_state WHERE sync_id=?;', [id]);

function idExpression(table, prefix) {
  if (table === 'expenses') {
    const ref = (field, parent) => `COALESCE((SELECT sync_id FROM ledger_record_state WHERE table_name='${parent}' AND local_id=CAST(${prefix}.${field} AS TEXT)),'none')`;
    return `CASE WHEN ${prefix}.origin='recurring' AND ${prefix}.recurrence_key IS NOT NULL
      THEN 'occurrence:' || ${prefix}.recurrence_key
      WHEN ${prefix}.origin='legacy' THEN 'expenses:legacy:' || ${ref('day_id', 'days')}
      || ':' || ${ref('category_id', 'categories')} || ':' || ${ref('item_id', 'category_items')}
      || ':' || lower(hex(${prefix}.payment_type)) ELSE lower(hex(randomblob(16))) END`;
  }
  const spec = tables[table];
  if (spec.natural === undefined) return 'lower(hex(randomblob(16)))';
  const refs = Object.entries(spec.refs || {}).map(([field, parent]) =>
    `(SELECT sync_id FROM ledger_record_state WHERE table_name='${parent}' AND local_id=CAST(${prefix}.${field} AS TEXT))`);
  if (spec.natural) refs.push(`lower(hex(trim(${prefix}.${spec.natural})))`);
  return `'${table}:' || ${refs.join(" || ':' || ")}`;
}

function install(db) {
  db.execSync(`
    CREATE TABLE IF NOT EXISTS ledger_record_binding(singleton INTEGER PRIMARY KEY CHECK(singleton=1), namespace TEXT NOT NULL, cursor INTEGER NOT NULL DEFAULT 0, applying INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS ledger_record_state(sync_id TEXT PRIMARY KEY, table_name TEXT NOT NULL, local_id TEXT, revision INTEGER NOT NULL DEFAULT 0, dirty INTEGER NOT NULL DEFAULT 1, change_id TEXT NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, conflict INTEGER NOT NULL DEFAULT 0, placeholder INTEGER NOT NULL DEFAULT 0, blocked INTEGER NOT NULL DEFAULT 0, UNIQUE(table_name,local_id));
    CREATE TABLE IF NOT EXISTS ledger_record_inbox(sync_id TEXT PRIMARY KEY, revision INTEGER NOT NULL, record TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS ledger_record_conflicts(sync_id TEXT PRIMARY KEY, record TEXT NOT NULL);
  `);
  if (!db.getAllSync('PRAGMA table_info(ledger_record_state);').some(column => column.name === 'placeholder')) {
    db.execSync('ALTER TABLE ledger_record_state ADD COLUMN placeholder INTEGER NOT NULL DEFAULT 0;');
  }
  if (!db.getAllSync('PRAGMA table_info(ledger_record_state);').some(column => column.name === 'blocked')) {
    db.execSync('ALTER TABLE ledger_record_state ADD COLUMN blocked INTEGER NOT NULL DEFAULT 0;');
  }
  if (!db.getAllSync('PRAGMA table_info(ledger_record_state);').some(column => column.name === 'vehicle_pair_id')) {
    db.execSync('ALTER TABLE ledger_record_state ADD COLUMN vehicle_pair_id TEXT;');
  }
  // Older installations already have the original trigger without the link.
  db.execSync('DROP TRIGGER IF EXISTS ledger_rec_expenses_update;');
  db.execSync('DROP TRIGGER IF EXISTS ledger_rec_expenses_delete;');
  for (const [table, spec] of Object.entries(tables)) {
    const key = keyOf(table);
    const enabled = 'EXISTS(SELECT 1 FROM ledger_record_binding WHERE singleton=1 AND applying=0)';
    const insert = `
      INSERT OR IGNORE INTO ledger_record_state(sync_id,table_name,local_id,change_id)
      VALUES(${idExpression(table, 'NEW')},'${table}',CAST(NEW.${key} AS TEXT),lower(hex(randomblob(16))));
    `;
    const changed = spec.fields.map(field => `OLD.${field} IS NOT NEW.${field}`).join(' OR ');
    db.execSync(`
      CREATE TRIGGER IF NOT EXISTS ledger_rec_${table}_insert AFTER INSERT ON ${table} WHEN ${enabled} BEGIN
        UPDATE ledger_record_state SET local_id=CAST(NEW.${key} AS TEXT),deleted=0,dirty=1,change_id=lower(hex(randomblob(16)))
          WHERE sync_id=${idExpression(table, 'NEW')} AND deleted=1;
        ${insert}
        INSERT OR IGNORE INTO ledger_record_state(sync_id,table_name,local_id,change_id)
          VALUES(lower(hex(randomblob(16))),'${table}',CAST(NEW.${key} AS TEXT),lower(hex(randomblob(16))));
      END;
      CREATE TRIGGER IF NOT EXISTS ledger_rec_${table}_${table === 'expenses' ? 'update_v2' : 'update'} AFTER UPDATE OF ${spec.fields.join(',')} ON ${table}
      WHEN (${changed}) AND ${enabled} BEGIN
        UPDATE ledger_record_state SET dirty=1,placeholder=0,blocked=0,change_id=lower(hex(randomblob(16)))
          WHERE table_name='${table}' AND local_id=CAST(NEW.${key} AS TEXT);
      END;
      CREATE TRIGGER IF NOT EXISTS ledger_rec_${table}_${table === 'expenses' ? 'delete_v2' : 'delete'} AFTER DELETE ON ${table} WHEN ${enabled} BEGIN
        UPDATE ledger_record_state SET local_id=NULL,deleted=1,dirty=1,placeholder=0,change_id=lower(hex(randomblob(16)))
          ${table === 'expenses' ? ",vehicle_pair_id=(SELECT sync_id FROM ledger_record_state WHERE table_name='vehicle_records' AND local_id=CAST(OLD.vehicle_record_id AS TEXT))" : ''}
          WHERE table_name='${table}' AND local_id=CAST(OLD.${key} AS TEXT);
      END;
    `);
  }
}

function bind(db, namespace) {
  install(db);
  const binding = db.getFirstSync('SELECT * FROM ledger_record_binding WHERE singleton=1;');
  if (binding) {
    if (binding.namespace !== namespace) throw Object.assign(new Error('Ledger belongs to another account'), { code: 'accountMismatch' });
    return;
  }
  db.runSync('INSERT INTO ledger_record_binding(singleton,namespace) VALUES(1,?);', [namespace]);
  for (const table of Object.keys(tables)) {
    db.execSync(`INSERT OR IGNORE INTO ledger_record_state(sync_id,table_name,local_id,change_id)
      SELECT ${idExpression(table, 'r')},'${table}',CAST(r.${keyOf(table)} AS TEXT),lower(hex(randomblob(16))) FROM ${table} r;
      INSERT OR IGNORE INTO ledger_record_state(sync_id,table_name,local_id,change_id)
      SELECT lower(hex(randomblob(16))),'${table}',CAST(r.${keyOf(table)} AS TEXT),lower(hex(randomblob(16))) FROM ${table} r;`);
  }
  // Pristine seeded categories wait for the initial server feed. Local edits
  // clear the placeholder flag through the ordinary update trigger.
  for (const category of DEFAULT_CATEGORIES) {
    db.runSync(`UPDATE ledger_record_state SET dirty=0,placeholder=1 WHERE table_name='categories'
      AND local_id IN (SELECT CAST(id AS TEXT) FROM categories
        WHERE name=? AND icon=? AND icon_type='emoji' AND sort_order=? AND is_active=1);`,
      [category.name, category.icon, category.sort_order]);
  }
}

function wireRecord(db, state) {
  if (state.deleted) return null;
  const spec = tables[state.table_name];
  const row = db.getFirstSync(`SELECT * FROM ${state.table_name} WHERE ${keyOf(state.table_name)}=?;`, [state.local_id]);
  if (!row) throw new Error('Missing local ledger record');
  const data = {};
  for (const field of spec.fields) {
    // Keep ordinary expenses compatible with clients and servers predating links.
    if (field === 'vehicle_record_id' && row[field] == null) continue;
    const parent = spec.refs?.[field];
    if (parent && row[field] != null) {
      const reference = stateFor(db, parent, row[field]);
      if (!reference || reference.deleted) throw new Error('Missing ledger reference');
      data[field] = reference.sync_id;
    } else data[field] = row[field] ?? null;
  }
  if (iconDefaults[state.table_name] && (['photo', 'image'].includes(row.icon_type) || /^(file:|content:|ph:|data:|https?:|\/)/i.test(row.icon || ''))) {
    data.icon = iconDefaults[state.table_name];
    data.icon_type = 'emoji';
  }
  if (state.table_name === 'ledger_settings') data.key = state.local_id;
  return data;
}

export function readLedgerSyncBatch(ledger, namespace) {
  const db = getLedgerDB(ledger);
  return atomic(db, () => {
    bind(db, namespace);
    const cursor = db.getFirstSync('SELECT cursor FROM ledger_record_binding WHERE singleton=1;').cursor;
    const changes = [];
    // Retain the relationship on tombstones, where local rows no longer exist.
    const vehicleLink = `(SELECT v.sync_id FROM expenses x JOIN ledger_record_state v
          ON v.table_name='vehicle_records' AND v.local_id=CAST(x.vehicle_record_id AS TEXT)
        WHERE CAST(x.id AS TEXT)=e.local_id AND x.vehicle_record_id IS NOT NULL)`;
    db.execSync(`
      UPDATE ledger_record_state AS e SET vehicle_pair_id=${vehicleLink}
        WHERE e.table_name='expenses' AND e.deleted=0 AND e.vehicle_pair_id IS NOT ${vehicleLink};
      UPDATE ledger_record_state SET vehicle_pair_id=sync_id
        WHERE table_name='vehicle_records' AND vehicle_pair_id IS NOT sync_id AND sync_id IN
          (SELECT vehicle_pair_id FROM ledger_record_state WHERE table_name='expenses' AND vehicle_pair_id IS NOT NULL);
      UPDATE ledger_record_state SET dirty=1,change_id=lower(hex(randomblob(16)))
        WHERE vehicle_pair_id IS NOT NULL AND dirty=0 AND conflict=0 AND blocked=0
          AND vehicle_pair_id IN (SELECT vehicle_pair_id FROM ledger_record_state WHERE dirty=1);
    `);
    const sent = new Set();
    const append = row => {
      sent.add(row.sync_id);
      changes.push({
        sync_id: row.sync_id, change_id: row.change_id, base_revision: row.revision,
        table_name: row.table_name, deleted: !!row.deleted, data: wireRecord(db, row),
        ...(['expenses','vehicle_records'].includes(row.table_name) ? { vehicle_links_v1: true } : {}),
        ...(row.vehicle_pair_id ? { vehicle_pair_id: row.vehicle_pair_id } : {}),
      });
    };
    // Parents first on insert, children first on delete.
    const names = Object.keys(tables);
    for (const deleted of [0, 1]) {
      for (const table of deleted ? [...names].reverse() : names) {
        const rows = db.getAllSync('SELECT * FROM ledger_record_state WHERE table_name=? AND dirty=1 AND conflict=0 AND blocked=0 AND deleted=? LIMIT ?;', [table, deleted, 100 - changes.length]);
        for (const row of rows) {
          if (sent.has(row.sync_id)) continue;
          if (!row.vehicle_pair_id) { append(row); continue; }
          const pair = db.getAllSync('SELECT * FROM ledger_record_state WHERE vehicle_pair_id=? ORDER BY table_name;', [row.vehicle_pair_id]);
          // A pair is sent together, in dependency order. Hold it while either
          // member has an unresolved conflict or dependency.
          if (pair.length !== 2 || pair.some(item => !item.dirty || item.conflict || item.blocked)) continue;
          if (changes.length + 2 > 100) return { cursor, changes };
          pair.sort((a,b) => a.deleted ? Number(b.table_name === 'expenses') - Number(a.table_name === 'expenses')
            : Number(b.table_name === 'vehicle_records') - Number(a.table_name === 'vehicle_records'));
          pair.forEach(append);
          if (changes.length === 100) return { cursor, changes };
        }
        if (changes.length === 100) return { cursor, changes };
      }
    }
    return { cursor, changes };
  });
}

function queueRecord(db, record) {
  if (!record || !tables[record.table_name] || typeof record.sync_id !== 'string') return;
  db.runSync(`INSERT INTO ledger_record_inbox(sync_id,revision,record) VALUES(?,?,?)
    ON CONFLICT(sync_id) DO UPDATE SET revision=excluded.revision,record=excluded.record
    WHERE excluded.revision>ledger_record_inbox.revision OR
      (excluded.revision=ledger_record_inbox.revision AND json_extract(excluded.record,'$.vehicle_pair_id') IS NOT NULL);`,
    [record.sync_id, record.revision, JSON.stringify(record)]);
}

function applyRecord(db, record) {
  const { table_name: table, sync_id: syncId, revision, deleted, data } = record;
  const spec = tables[table];
  if (!spec) return 'deferred';
  const state = bySyncId(db, syncId);
  if (state && state.table_name !== table) throw new Error('Ledger record type mismatch');
  if (state && Number(state.revision) >= Number(revision)) return 'unchanged';
  if (state?.dirty) {
    db.runSync('INSERT OR REPLACE INTO ledger_record_conflicts(sync_id,record) VALUES(?,?);', [syncId, JSON.stringify(record)]);
    db.runSync('UPDATE ledger_record_state SET conflict=1 WHERE sync_id=?;', [syncId]);
    return 'unchanged';
  }
  let localId = state?.local_id;
  if (deleted) {
    if (localId != null) {
      // Defer parent deletion until all referencing rows have been processed.
      for (const [child, childSpec] of Object.entries(tables)) {
        for (const [field, parent] of Object.entries(childSpec.refs || {})) {
          if (parent !== table || !db.getFirstSync(`SELECT 1 FROM ${child} WHERE ${field}=? LIMIT 1;`, [localId])) continue;
          if (state.placeholder) {
            db.runSync('INSERT OR REPLACE INTO ledger_record_conflicts(sync_id,record) VALUES(?,?);', [syncId, JSON.stringify(record)]);
            db.runSync('UPDATE ledger_record_state SET dirty=1,conflict=1,placeholder=0 WHERE sync_id=?;', [syncId]);
            return 'unchanged';
          }
          return 'deferred';
        }
      }
      db.runSync(`DELETE FROM ${table} WHERE ${keyOf(table)}=?;`, [localId]);
    }
    localId = null;
  } else {
    if (!data || typeof data !== 'object') throw new Error('Invalid ledger record');
    const values = {};
    for (const field of spec.fields) {
      // Older clients did not send the optional vehicle reference.
      if (table === 'expenses' && field === 'vehicle_record_id' && !(field in data) && localId != null) {
        values[field] = db.getFirstSync('SELECT vehicle_record_id FROM expenses WHERE id=?;', [localId])?.vehicle_record_id ?? null;
        continue;
      }
      const parent = spec.refs?.[field];
      if (parent && data[field] != null) {
        const reference = bySyncId(db, data[field]);
        if (!reference || reference.table_name !== parent || reference.local_id == null || reference.deleted) return 'deferred';
        values[field] = reference.local_id;
      } else values[field] = data[field] ?? null;
    }
    if (spec.key) values[spec.key] = data[spec.key];
    if (localId != null && iconDefaults[table]) {
      const local = db.getFirstSync(`SELECT icon,icon_type FROM ${table} WHERE id=?;`, [localId]);
      if (local && (['photo', 'image'].includes(local.icon_type) || /^(file:|content:|ph:|data:|https?:|\/)/i.test(local.icon || ''))) {
        values.icon = local.icon;
        values.icon_type = local.icon_type;
      }
    }
    const fields = Object.keys(values);
    if (localId == null) {
      db.runSync(`INSERT INTO ${table}(${fields.join(',')}) VALUES(${fields.map(() => '?').join(',')});`, fields.map(field => values[field]));
      localId = spec.key ? values[spec.key] : db.getFirstSync('SELECT last_insert_rowid() AS id;').id;
    } else {
      db.runSync(`UPDATE ${table} SET ${fields.map(field => field + '=?').join(',')} WHERE ${keyOf(table)}=?;`,
        [...fields.map(field => values[field]), localId]);
    }
  }
  db.runSync(`INSERT INTO ledger_record_state(sync_id,table_name,local_id,revision,dirty,change_id,deleted,conflict)
    VALUES(?,?,?,?,0,?,?,0) ON CONFLICT(sync_id) DO UPDATE SET local_id=excluded.local_id,
    revision=excluded.revision,dirty=0,deleted=excluded.deleted,conflict=0,placeholder=0;`,
    [syncId, table, localId == null ? null : String(localId), revision, record.change_id, deleted ? 1 : 0]);
  if (record.vehicle_pair_id) {
    db.runSync('UPDATE ledger_record_state SET vehicle_pair_id=? WHERE sync_id=?;', [record.vehicle_pair_id,syncId]);
  }
  return 'changed';
}

function rebuildBalances(db) {
  let balance = 0;
  const days = db.getAllSync(`SELECT d.id,d.deposit_today,
    COALESCE((SELECT SUM(amount) FROM expenses WHERE day_id=d.id AND payment_type='cash'),0) spent,
    COALESCE((SELECT SUM(amount * CASE direction WHEN 'in' THEN 1 ELSE -1 END)
      FROM ledger_movements WHERE day_id=d.id AND (kind='transfer' OR (kind='receipt' AND account='wallet'))),0) net
    FROM days d ORDER BY d.date;`);
  for (const day of days) {
    balance = Math.round(100 * (balance + day.deposit_today + day.net - day.spent)) / 100;
    db.runSync('UPDATE days SET closing_balance=? WHERE id=?;', [balance, day.id]);
  }
}

export function applyLedgerSyncBatch(ledger, namespace, result) {
  const db = getLedgerDB(ledger);
  return atomic(db, () => {
    bind(db, namespace);
    db.runSync('UPDATE ledger_record_binding SET applying=1 WHERE singleton=1;');
    let changed = false;
    let cashChanged = false;
    for (const ack of result.acks || []) {
      const state = bySyncId(db, ack.sync_id);
      if (!state) continue;
      if (ack.applied && ack.record) {
        db.runSync('UPDATE ledger_record_state SET revision=MAX(revision,?) WHERE sync_id=?;', [ack.record.revision, ack.sync_id]);
        if (state.change_id === ack.change_id) {
          db.runSync('UPDATE ledger_record_state SET dirty=0,conflict=0 WHERE sync_id=?;', [ack.sync_id]);
        }
      } else if (ack.reason === 'dependency' && state.change_id === ack.change_id) {
        db.runSync('UPDATE ledger_record_state SET blocked=1 WHERE sync_id=?;', [ack.sync_id]);
      } else if ((ack.record || ack.reason === 'invalid') && state.change_id === ack.change_id) {
        const conflict = ack.reason === 'invalid' ? { error: 'invalid', revision: state.revision } : ack.record;
        db.runSync('INSERT OR REPLACE INTO ledger_record_conflicts(sync_id,record) VALUES(?,?);', [ack.sync_id, JSON.stringify(conflict)]);
        db.runSync('UPDATE ledger_record_state SET conflict=1 WHERE sync_id=?;', [ack.sync_id]);
      }
    }
    // A newly accepted parent or a new server revision may unblock a child.
    if ((result.acks || []).some(ack => ack.applied) || (result.changes || []).length) {
      db.runSync('UPDATE ledger_record_state SET blocked=0 WHERE blocked=1;');
    }
    for (const record of result.changes || []) queueRecord(db, record);
    let progress = true;
    while (progress) {
      progress = false;
      for (const row of db.getAllSync('SELECT * FROM ledger_record_inbox ORDER BY revision;')) {
        // A previous iteration may already have consumed this pair.
        if (!db.getFirstSync('SELECT 1 FROM ledger_record_inbox WHERE sync_id=?;', [row.sync_id])) continue;
        const record = JSON.parse(row.record);
        if (record.vehicle_pair_id) {
          const pairRows = db.getAllSync(`SELECT * FROM ledger_record_inbox
            WHERE json_extract(record,'$.vehicle_pair_id')=?;`, [record.vehicle_pair_id]);
          if (pairRows.length !== 2) continue;
          const pair = pairRows.map(item => JSON.parse(item.record));
          if (!pair.some(item => item.table_name === 'vehicle_records') ||
              !pair.some(item => item.table_name === 'expenses')) continue;
          const states = pair.map(item => bySyncId(db,item.sync_id));
          const newer = pair.some((item,i) => Number(item.revision)>Number(states[i]?.revision || 0));
          if (newer && states.some(state => state?.dirty)) {
            if (states.some(state => !state)) continue;
            for (const item of pair) {
              db.runSync('INSERT OR REPLACE INTO ledger_record_conflicts(sync_id,record) VALUES(?,?);',
                [item.sync_id,JSON.stringify(item)]);
              db.runSync('UPDATE ledger_record_state SET conflict=1,vehicle_pair_id=? WHERE sync_id=?;',
                [record.vehicle_pair_id,item.sync_id]);
            }
          } else {
            pair.sort((a,b) => a.deleted ? Number(b.table_name==='expenses')-Number(a.table_name==='expenses')
              : Number(b.table_name==='vehicle_records')-Number(a.table_name==='vehicle_records'));
            db.execSync('SAVEPOINT vehicle_pair_apply;');
            let outcomes;
            try {
              outcomes = pair.map(item => applyRecord(db,item));
              if (outcomes.includes('deferred')) {
                db.execSync('ROLLBACK TO vehicle_pair_apply; RELEASE vehicle_pair_apply;');
                continue;
              }
              db.execSync('RELEASE vehicle_pair_apply;');
            } catch (error) {
              db.execSync('ROLLBACK TO vehicle_pair_apply; RELEASE vehicle_pair_apply;');
              throw error;
            }
            if (outcomes.includes('changed')) { changed=true; cashChanged=true; }
          }
          for (const item of pairRows) db.runSync('DELETE FROM ledger_record_inbox WHERE sync_id=? AND revision=?;', [item.sync_id,item.revision]);
          progress=true;
          continue;
        }
        const outcome = applyRecord(db, record);
        if (outcome === 'deferred') continue;
        db.runSync('DELETE FROM ledger_record_inbox WHERE sync_id=? AND revision=?;', [row.sync_id, row.revision]);
        if (outcome === 'changed') {
          changed = true;
          if (['days', 'expenses', 'ledger_movements'].includes(record.table_name)) cashChanged = true;
        }
        progress = true;
      }
    }
    if (cashChanged) rebuildBalances(db);
    let needsPush = false;
    if (result.changes && result.changes.length < 200) {
      const placeholders = db.getFirstSync('SELECT COUNT(*) AS count FROM ledger_record_state WHERE placeholder=1 AND revision=0;').count;
      if (placeholders) {
        db.runSync(`UPDATE ledger_record_state SET placeholder=0,dirty=1,change_id=lower(hex(randomblob(16)))
          WHERE placeholder=1 AND revision=0;`);
        needsPush = true;
      }
    }
    if (result.cursor != null) db.runSync('UPDATE ledger_record_binding SET cursor=? WHERE singleton=1;', [result.cursor]);
    db.runSync('UPDATE ledger_record_binding SET applying=0 WHERE singleton=1;');
    const conflicts = db.getFirstSync('SELECT COUNT(*) AS count FROM ledger_record_conflicts;').count;
    const blocked = db.getFirstSync('SELECT COUNT(*) AS count FROM ledger_record_state WHERE blocked=1 AND dirty=1;').count;
    return { changed, conflicts, blocked, needsPush };
  });
}

export function listLedgerConflicts(ledger) {
  const db = getLedgerDB(ledger);
  return db.getAllSync('SELECT * FROM ledger_record_conflicts;').map(row => {
    const state = bySyncId(db, row.sync_id);
    const record = JSON.parse(row.record);
    return {
      syncId: row.sync_id,
      local: state ? { table_name: state.table_name, deleted: !!state.deleted, data: wireRecord(db, state) } : null,
      remote: record.error ? null : record,
      error: record.error ?? null,
    };
  });
}

export function resolveLedgerConflict(ledger, syncId, choice) {
  if (!['local', 'remote'].includes(choice)) throw new Error('Unknown conflict choice');
  const db = getLedgerDB(ledger);
  return atomic(db, () => {
    const conflict = db.getFirstSync('SELECT record FROM ledger_record_conflicts WHERE sync_id=?;', [syncId]);
    if (!conflict) return false;
    const remote = JSON.parse(conflict.record);
    if (remote.error && choice === 'remote') throw new Error('No valid remote record is available');
    const state = bySyncId(db, syncId);
    const paired = state?.vehicle_pair_id ? db.getAllSync(`
      SELECT s.sync_id,c.record FROM ledger_record_state s
      LEFT JOIN ledger_record_conflicts c ON c.sync_id=s.sync_id
      WHERE s.vehicle_pair_id=?;`, [state.vehicle_pair_id]) : [];
    if (paired.length === 2) {
      if (choice === 'remote' && paired.some(item => !item.record || JSON.parse(item.record).error)) {
        throw new Error('Sync both linked entries before accepting the remote version');
      }
      db.runSync('UPDATE ledger_record_binding SET applying=1 WHERE singleton=1;');
      for (const item of paired) {
        const other = item.record ? JSON.parse(item.record) : null;
        if (choice === 'local') {
          db.runSync(`UPDATE ledger_record_state SET revision=COALESCE(?,revision),dirty=1,conflict=0,blocked=0,
            change_id=lower(hex(randomblob(16))) WHERE sync_id=?;`, [other?.revision ?? null,item.sync_id]);
        } else {
          db.runSync('UPDATE ledger_record_state SET revision=0,dirty=0,conflict=0 WHERE sync_id=?;', [item.sync_id]);
          queueRecord(db, { ...other, vehicle_pair_id: state.vehicle_pair_id });
        }
        db.runSync('DELETE FROM ledger_record_conflicts WHERE sync_id=?;', [item.sync_id]);
      }
      db.runSync('UPDATE ledger_record_binding SET applying=0 WHERE singleton=1;');
      return true;
    }
    if (choice === 'remote' && remote.deleted) {
      const state = bySyncId(db, syncId);
      if (state?.local_id != null) {
        for (const [child, spec] of Object.entries(tables)) {
          for (const [field, parent] of Object.entries(spec.refs || {})) {
            if (parent === state.table_name && db.getFirstSync(`SELECT 1 FROM ${child} WHERE ${field}=? LIMIT 1;`, [state.local_id])) {
              throw new Error('Reassign or remove linked entries before accepting this deletion');
            }
          }
        }
      }
    }
    db.runSync('UPDATE ledger_record_binding SET applying=1 WHERE singleton=1;');
    if (choice === 'local') {
      db.runSync('UPDATE ledger_record_state SET revision=?,dirty=1,conflict=0,blocked=0,change_id=lower(hex(randomblob(16))) WHERE sync_id=?;', [remote.revision, syncId]);
      db.runSync('UPDATE ledger_record_state SET blocked=0 WHERE blocked=1;');
    } else {
      db.runSync('UPDATE ledger_record_state SET revision=0,dirty=0,conflict=0 WHERE sync_id=?;', [syncId]);
      queueRecord(db, remote);
    }
    db.runSync('DELETE FROM ledger_record_conflicts WHERE sync_id=?;', [syncId]);
    db.runSync('UPDATE ledger_record_binding SET applying=0 WHERE singleton=1;');
    return true;
  });
}
