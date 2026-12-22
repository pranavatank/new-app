import * as Crypto from 'expo-crypto';
import { getLedgerDB } from '../db/schema';
import { cloudRpc, getCloudAccount, getCloudSessionVersion } from './cloudBackup';
import { createSmsOverviewAsync, summarizeSmsAlerts } from './smsOverview';
import { mergeSmsCloudRecords, prepareSmsCloudRecords } from './smsCloudRecords';

const batchSize = 200;
const digest = text => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, text);
const table = 'sms_financial_cache';

export async function getSyncedSmsOverview(messages, upload, showCached, contactCloud = true) {
  const version = getCloudSessionVersion();
  if (!getCloudAccount()) return { overview: await createSmsOverviewAsync(messages), waiting: false };
  const db = getLedgerDB('personal');
  db.execSync(`CREATE TABLE IF NOT EXISTS ${table}
    (sms_id TEXT PRIMARY KEY, revision INTEGER NOT NULL, activity TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS sms_financial_cache_revision ON ${table}(revision);`);
  const local = await prepareSmsCloudRecords(messages, digest);
  const readCache = () => db.getAllSync(`SELECT sms_id, activity FROM ${table}`)
    .map(row => ({ sms_id: row.sms_id, activity: JSON.parse(row.activity) }));
  if (getCloudSessionVersion() !== version) throw new Error('SMS account changed');
  const cached = readCache();
  const overview = summarizeSmsAlerts(mergeSmsCloudRecords(local, cached));
  if (!contactCloud) return { overview, waiting: false };
  showCached(overview);
  let waiting = false;
  try {
    if (getCloudSessionVersion() !== version) throw new Error('SMS account changed');
    if (upload) {
      const known = new Set(cached.map(row => row.sms_id));
      const pending = local.filter(row => !known.has(row.sms_id));
      for (let start = 0; start < pending.length; start += batchSize) {
        if (getCloudSessionVersion() !== version) throw new Error('SMS account changed');
        const rows = pending.slice(start, start + batchSize).map(({ sms_id, activity }) => ({ sms_id, activity }));
        await cloudRpc('sync_sms_financial_activity', { p_rows: rows, p_read: false });
      }
    }
    let after = db.getFirstSync(`SELECT COALESCE(MAX(revision),0) AS revision FROM ${table}`).revision;
    while (true) {
      if (getCloudSessionVersion() !== version) throw new Error('SMS account changed');
      const page = await cloudRpc('sync_sms_financial_activity', { p_after: after });
      db.withTransactionSync(() => {
        for (const { sms_id, revision, activity } of page) {
          db.runSync(`INSERT INTO ${table}(sms_id,revision,activity) VALUES(?,?,?)
            ON CONFLICT(sms_id) DO UPDATE SET revision=excluded.revision,activity=excluded.activity
            WHERE excluded.revision > ${table}.revision`, [sms_id, revision, JSON.stringify(activity)]);
        }
      });
      if (page.length < batchSize) break;
      after = page.at(-1).revision;
    }
  } catch {
    waiting = upload;
  }
  if (getCloudSessionVersion() !== version) throw new Error('SMS account changed');
  return { overview: summarizeSmsAlerts(mergeSmsCloudRecords(local, readCache())), waiting };
}
