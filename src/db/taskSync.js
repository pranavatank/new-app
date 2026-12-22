import { getActiveLedger, getLedgerDB } from './schema';

const MAX_BATCH = 100;
const assertLedger = (ledger) => {
  if (ledger !== 'family' && ledger !== 'personal') throw new Error('Unknown ledger');
  return getLedgerDB(ledger);
};
const atomic = (db, fn) => {
  db.execSync('BEGIN TRANSACTION;');
  try { const result = fn(); db.execSync('COMMIT;'); return result; }
  catch (error) { try { db.execSync('ROLLBACK;'); } catch (_) {} throw error; }
};
const bind = (db, ownerId) => {
  if (!ownerId) throw new Error('Task sync owner is required');
  const current = db.getFirstSync('SELECT owner_id FROM task_sync_binding WHERE singleton=1;');
  if (current && current.owner_id !== String(ownerId)) {
    throw Object.assign(new Error('This ledger is already bound to another sync account'), { code: 'accountMismatch' });
  }
  if (!current) {
    db.runSync('INSERT INTO task_sync_binding(singleton,owner_id) VALUES(1,?);', [String(ownerId)]);
    db.execSync(`
      INSERT OR IGNORE INTO task_sync_state(local_id,sync_id) SELECT id,lower(hex(randomblob(16))) FROM tasks;
      INSERT OR IGNORE INTO task_sync_outbox(sync_id,change_id,base_revision,title,start_date,completed_date,status,deleted)
      SELECT s.sync_id,lower(hex(randomblob(16))),s.server_revision,t.title,t.start_date,t.completed_date,t.status,0
      FROM tasks t JOIN task_sync_state s ON s.local_id=t.id WHERE s.server_revision=0;
    `);
  }
};
export const isTaskSyncBound = (ledger = getActiveLedger()) => {
  const db = assertLedger(ledger);
  return !!db.getFirstSync('SELECT singleton FROM task_sync_binding WHERE singleton=1;');
};

/** Return pending task snapshots and the durable server-feed cursor. */
export const readTaskSyncBatch = (ledger, ownerId, accountId = ownerId) => {
  const db = assertLedger(ledger);
  return atomic(db, () => {
    bind(db, ownerId);
    const cursor = Number(db.getFirstSync('SELECT cursor FROM task_sync_binding WHERE singleton=1;')?.cursor ?? 0);
    const changes = db.getAllSync(`SELECT o.sync_id,o.change_id,o.base_revision,o.title,o.start_date,o.completed_date,o.status,o.deleted,t.assignee_id
      FROM task_sync_outbox o LEFT JOIN task_sync_state s ON s.sync_id=o.sync_id
      LEFT JOIN tasks t ON t.id=s.local_id ORDER BY o.rowid LIMIT ?;`, [MAX_BATCH])
      .map(row => ({ ...row, assignee_id: row.assignee_id || accountId, deleted: !!row.deleted }));
    return { cursor, changes };
  });
};

/**
 * Apply a server response atomically. Remote rows never fire local outbox
 * triggers. Keep edits made during a request pending. If the server rejects
 * the latest local edit as stale, reconcile it with the authoritative row.
 */
export const applyTaskSyncBatch = (ledger, ownerId, result = {}) => {
  const db = assertLedger(ledger);
  return atomic(db, () => {
    bind(db, ownerId);
    db.runSync('UPDATE task_sync_binding SET applying_remote=1 WHERE singleton=1;');
    let changed = false;
    let conflicts = 0;
    const authoritative = [];
    for (const ack of result.acks || []) {
      if (ack.applied) {
        const state = db.getFirstSync('SELECT local_id FROM task_sync_state WHERE sync_id=?;', [ack.sync_id]);
        const revision = Number(ack.task?.revision ?? ack.revision);
        if (state && Number.isFinite(revision)) {
          db.runSync('UPDATE task_sync_state SET server_revision=? WHERE sync_id=?;', [revision, ack.sync_id]);
          db.runSync('UPDATE task_sync_outbox SET base_revision=? WHERE sync_id=?;', [revision, ack.sync_id]);
        }
        // A stale in-flight ack cannot discard a newer coalesced local edit.
        db.runSync('DELETE FROM task_sync_outbox WHERE change_id=? AND sync_id=?;', [ack.change_id, ack.sync_id]);
      } else {
        const pending = db.getFirstSync('SELECT change_id FROM task_sync_outbox WHERE sync_id=?;', [ack.sync_id]);
        if (pending?.change_id !== ack.change_id) continue;
        if (ack.task) {
          db.runSync('DELETE FROM task_sync_outbox WHERE change_id=? AND sync_id=?;', [ack.change_id, ack.sync_id]);
          authoritative.push(ack.task);
          conflicts += 1;
        } else {
          db.runSync('UPDATE task_sync_state SET server_revision=0 WHERE sync_id=?;', [ack.sync_id]);
          db.runSync('UPDATE task_sync_outbox SET base_revision=0 WHERE sync_id=?;', [ack.sync_id]);
        }
      }
    }
    const rows = [...authoritative, ...(result.changes || [])].sort((a, b) => Number(a.revision) - Number(b.revision));
    for (const row of rows) {
      const state = db.getFirstSync('SELECT local_id,server_revision FROM task_sync_state WHERE sync_id=?;', [row.sync_id]);
      const pending = db.getFirstSync('SELECT change_id FROM task_sync_outbox WHERE sync_id=?;', [row.sync_id]);
      if (pending) continue;
      if (state && Number(row.revision) <= Number(state.server_revision)) continue;
      let localId = state?.local_id;
      if (row.deleted) {
        if (localId != null) {
          const exists = db.getFirstSync('SELECT id FROM tasks WHERE id=?;', [localId]);
          if (exists) { db.runSync('DELETE FROM tasks WHERE id=?;', [localId]); changed = true; }
        }
        if (state) db.runSync('UPDATE task_sync_state SET local_id=NULL,server_revision=?,deleted=1 WHERE sync_id=?;', [row.revision, row.sync_id]);
        else db.runSync('INSERT INTO task_sync_state(local_id,sync_id,server_revision,deleted) VALUES(NULL,?,?,1);', [row.sync_id, row.revision]);
      } else {
        if (localId == null || !db.getFirstSync('SELECT id FROM tasks WHERE id=?;', [localId])) {
          db.runSync('INSERT INTO tasks(title,start_date,completed_date,status,assignee_id) VALUES(?,?,?,?,?);', [row.title, row.start_date, row.completed_date ?? null, row.status, row.assignee_id ?? null]);
          localId = db.getFirstSync('SELECT last_insert_rowid() AS id;').id;
          changed = true;
        } else {
          const old = db.getFirstSync('SELECT title,start_date,completed_date,status,assignee_id FROM tasks WHERE id=?;', [localId]);
          if (old.title !== row.title || old.start_date !== row.start_date || old.completed_date !== (row.completed_date ?? null) || old.status !== row.status || old.assignee_id !== row.assignee_id) changed = true;
          db.runSync('UPDATE tasks SET title=?,start_date=?,completed_date=?,status=?,assignee_id=? WHERE id=?;', [row.title, row.start_date, row.completed_date ?? null, row.status, row.assignee_id ?? null, localId]);
        }
        if (state) db.runSync('UPDATE task_sync_state SET local_id=?,server_revision=?,deleted=0 WHERE sync_id=?;', [localId, row.revision, row.sync_id]);
        else db.runSync('INSERT INTO task_sync_state(local_id,sync_id,server_revision,deleted) VALUES(?,?,?,0);', [localId, row.sync_id, row.revision]);
      }
    }
    const cursor = result.cursor ?? result.next_cursor;
    if (cursor !== undefined) db.runSync('UPDATE task_sync_binding SET cursor=? WHERE singleton=1;', [cursor]);
    db.runSync('UPDATE task_sync_binding SET applying_remote=0 WHERE singleton=1;');
    return { changed, conflicts };
  });
};

/** Request an immediate service pass; callers can also poll outbox regularly. */
export const hasPendingTaskSync = (ledger = getActiveLedger()) => {
  const db = assertLedger(ledger);
  return !!db.getFirstSync('SELECT 1 AS pending FROM task_sync_outbox LIMIT 1;');
};
