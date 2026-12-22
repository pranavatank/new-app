const assert = require('node:assert/strict');
const { getSmsAccountDetails, parseSmsTransaction } = require('../src/services/smsTransaction.js');
const { createSmsOverview, createSmsOverviewAsync, summarizeSmsAlerts } = require('../src/services/smsOverview.js');
const { prepareSmsCloudRecords, mergeSmsCloudRecords } = require('../src/services/smsCloudRecords.js');
const { createHash } = require('node:crypto');
const { formatRupees } = require('../src/utils/currency.js');

assert.equal(formatRupees(12345.5), '₹12,345.50');
assert.equal(formatRupees(12345), '₹12,345');
assert.equal(formatRupees(-42.5, 'gu'), '−₹42.50');

const fixtures = [
  ['A/c XX123 credited Rs 1234.50 on 06-12-26 07:00:00-CREDIT interest from 01-12-2026 to 05-12-2026. Bal: Rs 900000.00.',
    { amountPaise: 123450, direction: 'credit' }],
  ['Your A/c XX1234 debited by Rs. 380.00 on 06/12/26; Demo Store credited. RRN 123456789012. Available balance Rs. 15,000.00.',
    { amountPaise: 38000, direction: 'expense', reference: '123456789012' }],
  ['INR 315.50 debited from X-1234 via UPI -Ref:123456789012 to Demo Store on 06-12-26.Bal INR 1,00,000.00.',
    { amountPaise: 31550, direction: 'expense', counterparty: 'Demo Store', reference: '123456789012' }],
  ['INR 1,234.00 credited to a/c XX1234 towards interest on 06-12-2026. Avl bal is INR 10,000.00.',
    { amountPaise: 123400, direction: 'credit' }],
  ['Your A/c XX123456 is credited with INR 125.00 on 06/12/26. Your available balance is INR 15,000.00.',
    { amountPaise: 12500, direction: 'credit' }],
  ['Paid ₹25.50 to Demo Store via UPI. UPI Ref No. 123456789012. Never share your OTP.',
    { amountPaise: 2550, direction: 'expense', counterparty: 'Demo Store', reference: '123456789012' }],
  ['Your A/c XX1111 debited by INR 45.50 for an online payment to Zomato. UPI Ref 654321098765. Avl bal is INR 1,284.50.',
    { amountPaise: 4550, direction: 'expense', counterparty: 'Zomato', reference: '654321098765' }],
  ['Card ending 1234 was used for an online purchase of INR 449.00 at Demo Store on 06/12/26.',
    { amountPaise: 44900, direction: 'expense', counterparty: 'Demo Store' }],
  ['Refund of Rs 149.00 has been credited to your account.',
    { amountPaise: 14900, direction: 'refund' }],
  ['Cash withdrawal of INR 12,34,567.89 from A/c XX1234',
    { amountPaise: 123456789, direction: 'expense' }],
  ['Your payment of Rs. 1,099.00 towards your electricity bill was successful.',
    { amountPaise: 109900, direction: 'expense' }],
  ['Recharge of INR 199.00 is successful for your mobile.',
    { amountPaise: 19900, direction: 'expense' }],
  ['Interest of Rs. 52.00 on your savings A/c XX1234 has been credited to your account.',
    { amountPaise: 5200, direction: 'credit' }],
  ['Refund amount of Rs. 2000 for order TEST-0000 has been credited to your Account X0000.',
    { amountPaise: 200000, direction: 'refund' }],
  ['Your account was credited with Rs. 12,345,678.90 from Demo Sender. UTR ABCD123456789.',
    { amountPaise: 1234567890, direction: 'credit', counterparty: 'Demo Sender', reference: 'ABCD123456789' }],
  ['Your A/c was debited for Rs. 1,23.12', null],
  ['You spent Rs 120.123 using XX0000', null],
  ['OTP for a payment of INR 120.00 is 123456.', null],
  ['Your payment failed. Rs 120.00 was debited earlier.', null],
  ['Collect request: INR 120.00 will be debited if approved.', null],
  ['Refund of INR 149.00 initiated.', null],
  ['Get up to Rs 200 cashback on your next card purchase.', null],
  ['You spent USD 12.50 on Card XX1234.', null],
  ['Your A/c was credited with INR 0.00.', null],
  ['INR 120.00 debited and INR 500.00 credited.', null],
];

for (const [message, expected] of fixtures) {
  assert.deepEqual(parseSmsTransaction(message), expected, message);
}

const accountFixtures = [
  ['Your a/c XX1234 debited by Rs. 40.00 on 06/12/26; Demo Store credited. Available balance Rs. 15,000.00.', 'AB-IDFCFB-S',
    { bank: 'IDFC FIRST Bank', account: { kind: 'account', lastDigits: '1234' }, balances: [{ kind: 'available', amountPaise: 1500000 }] }],
  ['INR 315.50 debited from X-1234 via UPI -Ref:123456789012 to Demo Store. Bal INR 1,00,000.00.', 'AB-UJJIVN',
    { bank: 'Ujjivan Small Finance Bank', account: { kind: 'account', lastDigits: '1234' }, balances: [{ kind: 'reported', amountPaise: 10000000 }] }],
  ['Your a/c X123456 is credited with INR 0.50. Clear bal is INR 0.00.', 'AB-IDFCFB',
    { bank: 'IDFC FIRST Bank', account: { kind: 'account', lastDigits: '123456' }, balances: [{ kind: 'clear', amountPaise: 0 }] }],
  ['A/c XX123 credited Rs 21.00. Avl bal is INR -22.70. Ledger balance: Rs. 10,000.50.', 'AB-YESBNK',
    { bank: 'YES BANK', account: { kind: 'account', lastDigits: '123' }, balances: [{ kind: 'available', amountPaise: -2270 }, { kind: 'ledger', amountPaise: 1000050 }] }],
  ['Card ending in 4321 paid INR 1,200.00. Available credit limit: INR 5,000.00.', 'AB-HDFCBK',
    { bank: 'HDFC Bank', account: { kind: 'card', lastDigits: '4321' }, balances: [] }],
  ['Your debit card XXXX1234 spent INR 40 from account XXXX4321. Bank balance INR 2,000.', '',
    { bank: null, account: { kind: 'card', lastDigits: '1234' }, balances: [{ kind: 'reported', amountPaise: 200000 }] }],
  ['Sent INR 20 from account XX1234 to account XX4567 via Axis Bank and IDFC FIRST Bank.', 'AB-BHIMAP',
    { bank: null, account: null, balances: [] }],
];

for (const [message, sender, expected] of accountFixtures) {
  assert.deepEqual(getSmsAccountDetails(message, sender), expected, message);
}

const makeSms = (id, receivedAt, sender, body) => ({ id, receivedAt, sender, body });
const overview = createSmsOverview([
  makeSms('1', 1700000000100, 'AB-IDFCFB', 'Your A/c XX1234 debited by Rs. 990.00. RRN 123456789012.'),
  makeSms('2', 1700000000200, 'AB-IDFCFB', 'Your A/c XX1234 debited by Rs. 990.00. RRN 123456789012. Available balance INR 2,000.00.'),
  makeSms('3', 1700000000300, 'AB-UJJIVN', 'Your A/c XX9876 credited with INR 990.00. RRN 123456789012.'),
  makeSms('4', 1700000000400, 'AB-IDFCFB', 'Your A/c XX1234 debited by INR 5,990.00 at Demo Store.'),
  makeSms('5', 1700000000500, 'AB-UJJIVN', 'Your A/c XX9876 credited with INR 5,990.00.'),
  makeSms('6', 1700000000600, 'AB-IDFCFB', 'Your A/c XX1234 available balance is INR 900.00.'),
  makeSms('7', 1700000000700, 'EXAMPLE', 'Paid INR 70.00 to Demo Store.'),
  makeSms('8', 1700000000800, 'AB-IDFCFB', 'Your debit card XXXX1234 spent INR 10.00.'),
]);

assert.equal(overview.transactions, 6);
assert.equal(overview.debitPaise, 706000);
assert.equal(overview.creditPaise, 698000);
assert.equal(overview.accounts.length, 4);
assert.deepEqual(overview.accounts.map(group => group.items.filter(item => item.possibleTransfer).map(item => item.id)).flat().sort(), ['2', '3']);
const idfc = overview.accounts.find(group => group.account?.kind === 'account' && group.account.lastDigits === '1234');
assert.deepEqual(idfc.lastBalance, { kind: 'available', amountPaise: 90000, receivedAt: 1700000000600 });
assert.equal(overview.banks.find(group => group.bank === 'IDFC FIRST Bank').accountCount, 2);

const time = Date.UTC(2026, 11, 6, 8);
const sample = [
  makeSms('merchant', time, 'AB-IDFCFB-S', 'Your A/c XX1111 debited by INR149 at Zomato. UPI/DR/123456789012.'),
  makeSms('receipt', time, 'AB-GPAYIN-S', 'Paid INR149 to Zomato from your bank account XX1111. UPI Ref 123456789012.'),
  makeSms('second', time, 'AB-IDFCFB-S', 'Your A/c XX1111 debited by INR149 at Zomato. UPI/DR/987654321012.'),
  makeSms('unknown', time, 'AB-IDFCFB-S', 'INR500 debited from A/c XX1111 and sent to A/c XX2222.'),
  makeSms('withdrawal', time, 'AB-IDFCFB-S', 'Cash withdrawal of INR800 from your A/c XX1111.'),
  makeSms('wallet', time, 'AB-IDFCFB-S', 'Your A/c XX1111 debited by INR100 for FASTag recharge.'),
  makeSms('debit', time, 'AB-IDFCFB-S', 'Paid INR250 from A/c XX1111. UPI Ref 654321098765.'),
  makeSms('credit', time, 'AB-SBIUPI-S', 'Received INR250 in A/c XX1111. UPI Ref 654321098765.'),
  makeSms('reminder', time, 'AB-UGVCL-S', 'Electricity bill generated. INR900 due on 15/12/2026.'),
  makeSms('promo', time, 'AB-ZOMATO-P', 'Paid INR50 at Zomato.'),
  makeSms('reversed', time, 'AB-IDFCFB-S', 'Refund of INR49 has been credited to your account.'),
  makeSms('trade', time, 'AB-CDSLIN-S', 'Your securities credited to your demat account.'),
  makeSms('missing', time, 'AB-PHONPE-S', 'Paid INR100 to Zomato. UPI Ref 456789123456.'),
  makeSms('linkedBill', time, 'AB-UGVCL-S', 'Your electricity bill payment was successful. Amount INR500. UPI Ref 876543456789.'),
  makeSms('linkedDebit', time, 'AB-IDFCFB-S', 'Your A/c XX1111 debited by INR500. UPI Ref 876543456789.'),
];

const activity = createSmsOverview(sample);
const rows = new Map(activity.spending.map(row => [row.id, row]));
const classified = activity.spending.filter(row => row.kind === 'expense');
assert.equal(classified.length, 3);
assert.equal(classified.reduce((sum, row) => sum + row.amountPaise, 0), 79800);
assert.equal(rows.get('receipt').accountKey, rows.get('merchant').accountKey);
assert.equal(rows.get('unknown').kind, 'unclear');
assert.equal(rows.get('unknown').account.lastDigits, '1111');
for (const id of ['withdrawal', 'wallet', 'debit', 'credit']) assert.equal(rows.get(id).kind, 'movement');
assert.equal(rows.get('reminder').kind, 'billDue');
assert.equal(rows.get('reminder').dueDate, '2026-12-15');
assert.equal(rows.get('linkedBill').accountKey, rows.get('linkedDebit').accountKey);
assert.equal(rows.get('linkedDebit').category, 'utilities');
assert.equal(rows.get('reversed').kind, 'refund');
assert.equal(rows.get('trade').kind, 'tradingNotice');
assert.equal(rows.get('missing').kind, 'receipt');
assert.equal(rows.get('missing').accountKey, null);
assert.equal(rows.has('promo'), false);
assert.equal(parseSmsTransaction('Your A/c XX1111 was debited by INR105. Ref 123456781234@ybl.').reference, undefined);

const detailSamples = [
  ['Electricity bill payment of INR 850 was successful.', 'electricity'],
  ['Gas bill payment of INR 450 was successful.', 'gas'],
  ['Your payment of INR 850 towards electricity bill was successful.', 'electricity'],
  ['Your A/c XX1111 debited by INR 450 for gas bill.', 'gas'],
  ['Recharge of INR 199 is successful for your mobile. Mobile recharge completed.', 'mobileRecharge'],
  ['Your A/c XX1111 debited by INR 100 at Indian Oil petrol pump.', 'fuel'],
  ['Your A/c XX1111 debited by INR 9 for online payment.', 'onlinePayment'],
];
const { parseSmsActivity } = require('../src/services/smsActivity.js');
for (const [body, detail] of detailSamples) {
  const activity = parseSmsActivity(makeSms('detail', time, 'AB-IDFCFB-S', body));
  assert.equal(activity?.spendingDetail, detail, body);
}
assert.equal(parseSmsActivity(makeSms('otp', time, 'AB-IDFCFB-S', 'OTP for online payment INR 9 is 123456.')), null);

createSmsOverviewAsync(sample).then(async batched => {
  assert.deepEqual(batched, activity);
  const digest = value => createHash('sha256').update(value).digest('hex');
  const prepared = await prepareSmsCloudRecords(sample, digest);
  const sameInboxOnAnotherPhone = await prepareSmsCloudRecords(sample.map(message => ({ ...message, id: 'other-' + message.id })), digest);
  assert.deepEqual(prepared.map(row => row.sms_id), sameInboxOnAnotherPhone.map(row => row.sms_id));
  const cloudOnly = prepared.map(({ sms_id, activity }) => ({ sms_id, activity }));
  assert.equal(prepared.some(row => row.local.id === 'promo' || /\bOTP\b/.test(row.local.body || '')), false);
  assert.doesNotMatch(JSON.stringify(cloudOnly), /"body"|"sender"|"counterparty"|123456789012/);
  assert.equal(summarizeSmsAlerts(mergeSmsCloudRecords([], cloudOnly)).spending.filter(row => row.kind === 'expense').length, classified.length);
  assert.equal(summarizeSmsAlerts(mergeSmsCloudRecords(prepared, cloudOnly)).spending.length, activity.spending.length);
  assert.ok(mergeSmsCloudRecords([], cloudOnly).every(row => row.fromCloud && !row.body));
  console.log('SMS parser, reconciliation, spending, and asynchronous archive checks passed.');
}).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
