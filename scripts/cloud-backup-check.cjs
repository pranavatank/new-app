const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

async function main() {
  const projectUrl = 'https://example.supabase.co';
  const key = 'sb_publishable_fixture';
  process.env.EXPO_PUBLIC_SUPABASE_URL = projectUrl;
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = key;
  const requests = [];
  const replies = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url: new URL(url), ...options });
    assert.ok(replies.length, `Unexpected request ${url}`);
    const [status, data] = replies.shift();
    return { status, ok: status < 400, json: async () => data };
  };
  const file = path.resolve(__dirname, '../src/services/cloudBackup.js');
  const moduleUri = `data:text/javascript;base64,${fs.readFileSync(file).toString('base64')}`;
  const service = await import(moduleUri);
  assert.equal(service.cloudBackupConfigured, true);

  const user = { id: 'test-user', phone: '+12025550123' };
  const token = 'test-access-token';
  const pin = '90637281';
  const family = { ledger: 'family', data: { expenses: [{ amount: 10 }] } };
  const personal = { ledger: 'personal', data: { expenses: [{ amount: 20 }] } };
  const revision = { revision: 1, updated_at: '2026-12-15T00:00:00Z' };

  await assert.rejects(service.getCloudBackup('family'), { code: 'sessionExpired' });
  assert.equal(requests.length, 0);
  replies.push([200, { user }]);
  await assert.rejects(service.signInWithPhonePin(user.phone, pin, true), { code: 'phoneConfirmationRequired' });
  assert.equal(requests.at(-1).url.pathname, '/auth/v1/signup');
  assert.deepEqual(JSON.parse(requests.at(-1).body), { phone: user.phone, password: pin });

  replies.push([400, { error_code: 'invalid_credentials' }]);
  await assert.rejects(service.signInWithPhonePin(user.phone, 'incorrect'), { code: 'invalid_credentials' });
  replies.push([200, { access_token: token, refresh_token: 'refresh', expires_in: 3600, user }]);
  const session = await service.signInWithPhonePin(user.phone, pin);
  let rotatedToken;
  service.unlockCloudSession({ ...session, endTime: 0 }, next => { rotatedToken = next.refreshToken; });
  assert.deepEqual(service.getCloudAccount(), user);
  assert.equal(requests.at(-1).url.searchParams.get('grant_type'), 'password');
  assert.deepEqual(JSON.parse(requests.at(-1).body), { phone: user.phone, password: pin });
  assert.equal(requests.at(-1).headers.apikey, key);

  replies.push([200, { access_token: token, refresh_token: 'rotated', expires_in: 3600, user }]);
  replies.push([200, []]);
  assert.equal(await service.getCloudBackup('personal'), null);
  assert.equal(rotatedToken, 'rotated');
  assert.equal(requests.at(-1).url.searchParams.get('owner_id'), `eq.${user.id}`);
  assert.equal(requests.at(-1).url.searchParams.get('ledger'), 'eq.personal');
  assert.equal(requests.at(-1).headers.Authorization, `Bearer ${token}`);
  await assert.rejects(service.uploadCloudBackup('family', personal, null), { code: 'wrongLedger' });
  await assert.rejects(service.uploadCloudBackup('personal', personal, undefined), { code: 'backupChanged' });

  replies.push([201, [revision]]);
  assert.deepEqual(await service.uploadCloudBackup('personal', personal, null), revision);
  assert.equal(requests.at(-1).method, 'POST');
  assert.deepEqual(JSON.parse(requests.at(-1).body), { ledger: 'personal', snapshot: personal });
  replies.push([409]);
  await assert.rejects(service.uploadCloudBackup('personal', personal, null), { code: 'backupChanged' });

  replies.push([200, []]);
  await assert.rejects(service.uploadCloudBackup('family', family, 1), { code: 'backupChanged' });
  assert.equal(requests.at(-1).method, 'PATCH');
  assert.equal(requests.at(-1).url.searchParams.get('ledger'), 'eq.family');
  assert.equal(requests.at(-1).url.searchParams.get('revision'), 'eq.1');
  assert.deepEqual(JSON.parse(requests.at(-1).body), { snapshot: family });

  replies.push([200, []]);
  await assert.rejects(service.downloadCloudBackup('personal', 1), { code: 'backupChanged' });
  replies.push([200, [{ snapshot: family }]]);
  await assert.rejects(service.downloadCloudBackup('personal', 2), { code: 'wrongLedger' });
  replies.push([200, [{ snapshot: personal }]]);
  assert.deepEqual(await service.downloadCloudBackup('personal', 2), personal);
  assert.equal(requests.at(-1).url.searchParams.get('revision'), 'eq.2');

  replies.push([204]);
  await service.signOutOfCloud();
  assert.equal(service.getCloudAccount(), null);
  assert.equal(requests.at(-1).url.searchParams.get('scope'), 'local');
  assert.equal(replies.length, 0);
  console.log('cloud-backup-check: account and ledger filters, revisions, and sign-out passed mocked Supabase API assertions');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
