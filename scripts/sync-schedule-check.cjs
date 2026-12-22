const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

let now = 0;
let id = 0;
const pending = new Map();
const clock = {
  Date: { now: () => now },
  setTimeout(run, delay) { pending.set(++id, { at: now + delay, run }); return id; },
  clearTimeout(timer) { pending.delete(timer); },
};
const source = fs.readFileSync(require.resolve('../src/services/syncSchedule.js'), 'utf8').replace(/^export /gm, '');
const create = vm.runInNewContext(source + '\ncreateSyncSchedule', clock);

async function advance(ms) {
  const target = now + ms;
  for (;;) {
    const next = [...pending].sort((a, b) => a[1].at - b[1].at)[0];
    if (!next || next[1].at > target) break;
    pending.delete(next[0]);
    now = next[1].at;
    await next[1].run();
  }
  now = target;
}

(async () => {
  let passes = 0;
  let active = true;
  let nextOutcome;
  const scheduler = create(() => active, async () => { passes += 1; return nextOutcome; });
  scheduler.start('5m');
  await advance(240000);
  scheduler.request();
  await advance(59999);
  assert.equal(passes, 0, 'edits do not restart or run a fixed interval');
  await advance(1);
  assert.equal(passes, 1);

  scheduler.start('manual');
  scheduler.request();
  await advance(600000);
  assert.equal(passes, 1, 'manual mode ignores edits and polling');
  nextOutcome = { more: true };
  scheduler.request(true);
  await advance(100);
  assert.equal(passes, 2);
  nextOutcome = undefined;
  await advance(100);
  assert.equal(passes, 3, 'a manual sync can finish its pending pages');
  await advance(600000);
  assert.equal(passes, 3);

  scheduler.start('change');
  active = false;
  scheduler.pause();
  await advance(9000);
  assert.equal(passes, 3);
  active = true;
  scheduler.request();
  nextOutcome = { retryAfter: 16000 };
  await advance(0);
  assert.equal(passes, 4, 'resume catches up on foreground');
  await advance(15999);
  assert.equal(passes, 4);
  await advance(1);
  assert.equal(passes, 5, 'failed automatic passes use their retry interval');
  scheduler.stop();
  assert.equal(pending.size, 0);
  console.log('sync-schedule-check: fixed intervals, manual-only, pagination, foreground and retry passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
