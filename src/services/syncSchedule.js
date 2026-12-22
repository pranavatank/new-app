const intervals = { change: 8000, '5m': 300000, '15m': 900000, '30m': 1800000, manual: Infinity };
export const syncFrequencies = Object.keys(intervals);
export const syncIntervalFor = frequency => intervals[frequency] ?? intervals.change;

export function createSyncSchedule(canRun, run) {
  let mode = 'change';
  let automaticAt = Infinity;
  let manualAt = Infinity;
  let timer;
  let running = false;
  let generation = 0;

  const cancelTimer = () => clearTimeout(timer);

  const arm = () => {
    cancelTimer();
    const next = Math.min(manualAt, automaticAt);
    if (!running && Number.isFinite(next) && canRun()) timer = setTimeout(fire, Math.max(0, next - Date.now()));
  };

  async function fire() {
    if (!canRun() || running) return;
    const now = Date.now();
    const manual = manualAt <= now;
    if (!manual && automaticAt > now) { arm(); return; }
    if (manual) manualAt = Infinity;
    automaticAt = Infinity;
    running = true;
    const started = generation;
    let outcome;
    try { outcome = await run(); }
    finally {
      running = false;
      if (started === generation) {
        const next = Date.now();
        if (outcome?.more) {
          const continuation = next + (outcome.continueAfter ?? 100);
          if (manual) manualAt = Math.min(manualAt, continuation);
          else if (mode !== 'manual') automaticAt = Math.min(automaticAt, continuation);
        }
        const interval = mode === 'change' ? (outcome?.retryAfter ?? intervals.change) : intervals[mode];
        automaticAt = Math.min(automaticAt, next + interval);
      }
      arm();
    }
  }

  const request = (manual = false) => {
    const now = Date.now();
    if (manual) manualAt = Math.min(manualAt, now + 100);
    else if (mode === 'change') automaticAt = Math.min(automaticAt, now + 100);
    else if (automaticAt === Infinity && !running) automaticAt = now + intervals[mode];
    arm();
  };

  const stop = () => {
    generation += 1;
    automaticAt = Infinity;
    manualAt = Infinity;
    cancelTimer();
  };

  return {
    request,
    pause: cancelTimer,
    stop,
    start(frequency) {
      stop();
      mode = syncFrequencies.includes(frequency) ? frequency : 'change';
      // A previous request can still be finishing after a preference change.
      // Give the new interval its own deadline independently of that request.
      if (mode !== 'change') automaticAt = Date.now() + intervals[mode];
      request();
    },
  };
}
