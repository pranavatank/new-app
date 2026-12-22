const projectUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim().replace(/\/$/, '');
const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
const backupPath = '/rest/v1/ledger_backups';
const metadata = 'revision,updated_at';

export const cloudBackupConfigured = /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(projectUrl ?? '')
  && /^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey ?? '');

let session = null;
let sessionVersion = 0;
let refreshInFlight = null;
let saveRefreshToken = null;
const accountListeners = new Set();

function changeSession(next) {
  session = next;
  sessionVersion += 1;
  for (const listener of accountListeners) listener();
}

export const getCloudSessionVersion = () => sessionVersion;
export const subscribeCloudAccount = listener => {
  accountListeners.add(listener);
  return () => accountListeners.delete(listener);
};

const cloudError = (code, status) => Object.assign(new Error(code), { code, status });

async function request(path, { method = 'GET', token, body, prefer } = {}) {
  if (!cloudBackupConfigured) throw cloudError('notConfigured');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45000);
  try {
    const headers = { apikey: publishableKey };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (prefer) headers.Prefer = prefer;
    const response = await fetch(projectUrl + path, {
      method, headers, signal: controller.signal,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) {
      const details = await response.json().catch(() => null);
      throw cloudError(details?.error_code || details?.code || 'requestFailed', response.status);
    }
    return response.status === 204 ? null : await response.json();
  } catch (error) {
    if (error.status) throw error;
    throw cloudError('connectionFailed');
  } finally {
    clearTimeout(timeout);
  }
}

function createSession(data) {
  if (!data?.access_token || !data?.refresh_token || !data.user?.id) {
    throw cloudError('sessionExpired');
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    endTime: Date.now() + Number(data.expires_in ?? 0) * 1000,
    account: { id: data.user.id, phone: data.user.phone },
  };
}

export const getCloudAccount = () => session?.account ?? null;

export async function signInWithPhonePin(phone, pin, register = false) {
  const data = await request(register ? '/auth/v1/signup' : '/auth/v1/token?grant_type=password', {
    method: 'POST', body: { phone, password: pin },
  });
  if (register && !data?.access_token) throw cloudError('phoneConfirmationRequired');
  return createSession(data);
}

export function unlockCloudSession(trusted, persistToken) {
  saveRefreshToken = persistToken;
  changeSession(trusted);
}

export async function signOutOfCloud() {
  const token = session?.accessToken;
  saveRefreshToken = null;
  changeSession(null);
  if (token) {
    await request('/auth/v1/logout?scope=local', { method: 'POST', token }).catch(() => {});
  }
}

async function currentSession() {
  if (!session) throw cloudError('sessionExpired');
  if (session.endTime > Date.now() + 30000) return session;
  const version = sessionVersion;
  if (refreshInFlight?.version === version) return refreshInFlight.promise;
  const { refreshToken, account } = session;
  const persistToken = saveRefreshToken;
  const promise = (async () => {
    try {
      const data = await request('/auth/v1/token?grant_type=refresh_token', {
        method: 'POST', body: { refresh_token: refreshToken },
      });
      const refreshed = createSession(data);
      if (version !== sessionVersion || refreshed.account.id !== account.id) throw cloudError('sessionExpired');
      if (refreshed.refreshToken !== refreshToken) await persistToken?.(refreshed);
      if (version !== sessionVersion) throw cloudError('sessionExpired');
      session = refreshed;
      return refreshed;
    } catch (error) {
      if ([400, 401, 403].includes(error.status) || error.code === 'sessionExpired') {
        if (version === sessionVersion) changeSession(null);
        throw cloudError('sessionExpired');
      }
      throw error;
    } finally {
      if (refreshInFlight?.version === version) refreshInFlight = null;
    }
  })();
  refreshInFlight = { version, promise };
  return promise;
}

export async function cloudRpc(name, body = {}) {
  const version = sessionVersion;
  const { accessToken } = await currentSession();
  const response = await request('/rest/v1/rpc/' + name, {
    method: 'POST', token: accessToken, body,
  });
  if (version !== sessionVersion) throw cloudError('sessionExpired');
  return response;
}

async function backupRequest(ledger, columns, { revision, method, body } = {}) {
  if (ledger !== 'family' && ledger !== 'personal') throw cloudError('wrongLedger');
  const version = sessionVersion;
  const { accessToken, account } = await currentSession();
  if (version !== sessionVersion) throw cloudError('sessionExpired');
  const filters = `owner_id=eq.${encodeURIComponent(account.id)}&ledger=eq.${ledger}`;
  const revisionFilter = revision === undefined ? '' : `&revision=eq.${encodeURIComponent(revision)}`;
  const query = method === 'POST' ? '' : `&${filters}${revisionFilter}`;
  try {
    const rows = await request(`${backupPath}?select=${columns}${query}`, {
      method, token: accessToken, body, prefer: body ? 'return=representation' : undefined,
    });
    if (version !== sessionVersion) throw cloudError('sessionExpired');
    return rows[0] ?? null;
  } catch (error) {
    if (error.status === 401) {
      if (version === sessionVersion) changeSession(null);
      throw cloudError('sessionExpired');
    }
    if (error.status === 409) throw cloudError('backupChanged');
    if (error.status === 413) throw cloudError('backupTooLarge');
    throw error;
  }
}

export const getCloudBackup = ledger => backupRequest(ledger, metadata);

export async function uploadCloudBackup(ledger, snapshot, revision) {
  if (snapshot?.ledger !== ledger) throw cloudError('wrongLedger');
  if (revision !== null && (!Number.isSafeInteger(revision) || revision < 1)) {
    throw cloudError('backupChanged');
  }
  const backup = await backupRequest(ledger, metadata, revision === null
    ? { method: 'POST', body: { ledger, snapshot } }
    : { method: 'PATCH', revision, body: { snapshot } });
  if (!backup) throw cloudError('backupChanged');
  return backup;
}

export async function downloadCloudBackup(ledger, revision) {
  if (!Number.isSafeInteger(revision) || revision < 1) throw cloudError('backupChanged');
  const backup = await backupRequest(ledger, 'snapshot', { revision });
  if (!backup) throw cloudError('backupChanged');
  if (backup.snapshot?.ledger !== ledger) throw cloudError('wrongLedger');
  return backup.snapshot;
}

export async function exchangeTaskChanges(ledger, ownerId, cursor, changes) {
  if (getCloudAccount()?.id !== ownerId) throw cloudError('sessionExpired');
  return cloudRpc('sync_ledger_tasks', { p_ledger: ledger, p_cursor: cursor, p_changes: changes });
}
