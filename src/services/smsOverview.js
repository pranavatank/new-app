import { parseSmsActivity } from './smsActivity.js';

const dayMs = 24 * 60 * 60 * 1000;
const unassigned = 'unassigned';

function collectAlert(message) {
  const activity = parseSmsActivity(message);
  return activity ? { ...message, ...activity, possibleTransfer: false } : null;
}

const movementKinds = new Set(['expense', 'credit', 'refund', 'movement', 'unclear', 'balance']);

function deduplicate(alerts) {
  const latest = new Map();
  return alerts.filter(alert => {
    const { accountKey, transaction } = alert;
    if (!accountKey || !transaction?.reference) return true;
    const key = [accountKey, transaction.direction, transaction.amountPaise, transaction.reference.toUpperCase()].join('|');
    const previous = latest.get(key);
    if (previous && previous.receivedAt - alert.receivedAt <= dayMs) {
      if (!previous.balances.length && alert.balances.length) {
        alert.transaction = null;
        alert.kind = 'balance';
        return true;
      }
      return false;
    }
    latest.set(key, alert);
    return true;
  });
}

function markPossibleTransfers(alerts) {
  const groups = new Map();
  for (const alert of alerts) {
    const { transaction } = alert;
    if (!transaction?.reference || transaction.direction === 'refund') continue;
    const key = transaction.reference.toUpperCase() + ':' + transaction.amountPaise;
    const group = groups.get(key) ?? [];
    group.push(alert);
    groups.set(key, group);
  }

  for (const group of groups.values()) {
    if (group.length !== 2) continue;
    const [first, second] = group;
    if (!first.accountKey || !second.accountKey || first.accountKey === second.accountKey) continue;
    if (first.account.kind !== 'account' || second.account.kind !== 'account') continue;
    if (first.transaction.direction === second.transaction.direction) continue;
    if (Math.abs(first.receivedAt - second.receivedAt) > dayMs) continue;
    first.possibleTransfer = true;
    second.possibleTransfer = true;
  }
}

function summarize(items) {
  const totals = { debitPaise: 0, creditPaise: 0, transactions: 0 };
  for (const { transaction } of items) {
    if (!transaction) continue;
    const field = transaction.direction === 'expense' ? 'debitPaise' : 'creditPaise';
    totals[field] += transaction.amountPaise;
    totals.transactions++;
  }
  return totals;
}

function groupBy(alerts, view) {
  const groups = new Map();
  for (const alert of alerts) {
    const { bank, account, accountKey } = alert;
    const id = (view === 'banks' ? bank : accountKey) ?? unassigned;
    const group = groups.get(id) ?? {
      id, bank: view === 'banks' ? bank : accountKey ? bank : null,
      account: view === 'accounts' && accountKey ? account : null, items: [],
    };
    group.items.push(alert);
    groups.set(id, group);
  }
  return [...groups.values()].sort((a, b) => Number(a.id === unassigned) - Number(b.id === unassigned))
    .map(group => {
      const reported = group.account && group.items.find(item => item.balances.length);
      return {
        ...group,
        ...summarize(group.items),
        accountCount: new Set(group.items.map(item => item.accountKey).filter(Boolean)).size,
        lastBalance: reported ? {
          ...(reported.balances.find(balance => balance.kind === 'available') ?? reported.balances[0]),
          receivedAt: reported.receivedAt,
        } : null,
      };
    });
}

export function createSmsOverview(messages) {
  return summarizeSmsAlerts(messages.map(collectAlert).filter(Boolean));
}

export async function createSmsOverviewAsync(messages) {
  const alerts = [];
  for (let offset = 0; offset < messages.length; offset += 150) {
    await new Promise(resolve => setTimeout(resolve, 0));
    alerts.push(...messages.slice(offset, offset + 150).map(collectAlert).filter(Boolean));
  }
  return summarizeSmsAlerts(alerts);
}

export function summarizeSmsAlerts(allAlerts) {
  allAlerts.sort((a, b) => b.receivedAt - a.receivedAt);
  const alerts = deduplicate(allAlerts.filter(alert => movementKinds.has(alert.kind)));
  markPossibleTransfers(alerts);
  return {
    ...summarize(alerts),
    banks: groupBy(alerts, 'banks'),
    accounts: groupBy(alerts, 'accounts'),
    spending: spendingHistory(alerts, allAlerts.filter(alert => !movementKinds.has(alert.kind))),
  };
}

function spendingHistory(alerts, notices) {
  const postingsByReference = new Map();
  for (const alert of alerts) {
    const { reference, amountPaise, direction } = alert.transaction ?? {};
    if (!reference || !alert.accountKey || direction !== 'expense') continue;
    const key = reference.toUpperCase() + ':' + amountPaise;
    const matches = postingsByReference.get(key) ?? [];
    matches.push(alert);
    postingsByReference.set(key, matches);
  }
  const evidence = new Map();
  const linkedNotices = notices.map(notice => {
    const { reference, amountPaise } = notice;
    if (notice.kind !== 'receipt' || !reference || amountPaise === null) return notice;
    const key = reference.toUpperCase() + ':' + amountPaise;
    const nearby = (postingsByReference.get(key) ?? [])
      .filter(posting => Math.abs(notice.receivedAt - posting.receivedAt) <= dayMs);
    if (nearby.length !== 1) return notice;
    const [posting] = nearby;
    if (notice.party && notice.receiptCategory) {
      const match = evidence.get(posting) ?? new Map();
      match.set(notice.receiptCategory + ':' + notice.party.trim().toLowerCase(), notice);
      evidence.set(posting, match);
    }
    return { ...notice, account: posting.account, accountKey: posting.accountKey, bank: posting.bank };
  });
  for (const [posting, match] of evidence) {
    if (posting.kind !== 'unclear' || posting.possibleTransfer || match.size !== 1) continue;
    const [receipt] = match.values();
    posting.kind = 'expense';
    posting.category = receipt.receiptCategory;
    posting.party = receipt.party;
    posting.spendingDetail = receipt.spendingDetail ?? posting.spendingDetail;
  }
  return [
    ...alerts.filter(alert => alert.transaction).map(alert => alert.possibleTransfer ? { ...alert, kind: 'movement' } : alert),
    ...linkedNotices,
  ].sort((a, b) => b.date.localeCompare(a.date) || b.receivedAt - a.receivedAt);
}
