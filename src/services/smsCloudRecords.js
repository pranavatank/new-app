import { parseSmsActivity } from './smsActivity.js';

const normalize = value => (value || '').normalize('NFKC').trim().replace(/\s+/g, ' ');
const cleanLabel = value => typeof value === 'string' && /\p{L}/u.test(value)
  && !/\d{7,}/.test(value) && /^[\p{L}\d &.'()+-]{1,64}$/u.test(value) ? value : null;

export async function prepareSmsCloudRecords(messages, digest) {
  const rows = new Map();
  for (let start = 0; start < messages.length; start += 32) {
    if (start % 128 === 0) await new Promise(resolve => setTimeout(resolve, 0));
    await Promise.all(messages.slice(start, start + 32).map(async message => {
      if (!Number.isSafeInteger(message.receivedAt) || message.receivedAt <= 0) return;
      const parsed = parseSmsActivity(message);
      if (!parsed) return;
      const { account, balances, bank, transaction, reference } = parsed;
      const [id, referenceKey] = await Promise.all([
        digest(JSON.stringify([message.receivedAt, normalize(message.sender).toUpperCase(), normalize(message.body)])),
        reference ? digest(reference.toUpperCase()) : null,
      ]);
      const safeAccount = account && /^\d{2,}$/.test(account.lastDigits)
        ? { kind: account.kind, lastDigits: account.lastDigits.slice(-4) } : null;
      const activity = {
        receivedAt: message.receivedAt,
        date: parsed.date,
        dueDate: parsed.dueDate,
        kind: parsed.kind,
        category: parsed.category,
        receiptCategory: parsed.receiptCategory,
        spendingDetail: parsed.spendingDetail,
        amountPaise: parsed.amountPaise,
        bank: cleanLabel(bank),
        provider: cleanLabel(parsed.provider),
        party: cleanLabel(parsed.party),
        account: safeAccount,
        balances: balances.map(({ kind, amountPaise }) => ({ kind, amountPaise })),
        transaction: transaction ? { amountPaise: transaction.amountPaise, direction: transaction.direction, reference: referenceKey } : null,
        reference: referenceKey,
      };
      rows.set(id, {
        sms_id: id, activity,
        local: {
          ...message, ...parsed, id, reference: referenceKey, displayReference: reference,
          account: safeAccount, accountKey: bank && safeAccount ? [bank, safeAccount.kind, safeAccount.lastDigits].join(':') : null,
          transaction: parsed.transaction ? { ...parsed.transaction, reference: referenceKey } : null,
        },
      });
    }));
  }
  return [...rows.values()];
}

export function mergeSmsCloudRecords(local, downloaded) {
  const alerts = new Map(downloaded.map(({ sms_id, activity }) => {
    const { bank, account } = activity;
    const accountKey = bank && account ? [bank, account.kind, account.lastDigits].join(':') : null;
    return [sms_id, { ...activity, id: sms_id, accountKey, fromCloud: true }];
  }));
  for (const item of local) alerts.set(item.sms_id, { ...item.local });
  return [...alerts.values()].map(alert => ({ ...alert, possibleTransfer: false }));
}
