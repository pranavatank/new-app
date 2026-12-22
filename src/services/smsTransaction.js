const rupeeCode = /(?:\bINR(?![a-z])|\bRs\.?(?![a-z])|\brupees?\b|₹)/i.source;
const rupeeDigits = /(\d(?:[\d,]*\d)?(?:\.\d{1,2})?)(?![\d,.]\d|\d)/.source;
const currencyAmount = rupeeCode + /\s*/.source + rupeeDigits;
const action = /\b(debit(?:ed)?|spent|paid|sent|charged|deducted|withdrawn|withdrawal|credit(?:ed)?|received|refund(?:ed)?|reversed|reversal)\b/i.source;
const completion = /(?:(?:was|is|has been|have been|successfully)\s+){0,2}/i.source;
const actionBeforeAmount = new RegExp(
  action + /\s+(?:(?:by|with|for|of|an amount of)\s+)?/.source + completion + currencyAmount,
  'gi',
);
const amountBeforeAction = new RegExp(
  currencyAmount + /(?:\s*\/-)?\s+/.source + completion + action,
  'gi',
);
const cardPurchase = new RegExp(
  /\bcard\b[^.;]{0,50}\bused\s+(?:for|to make)\s+(?:an?\s+)?(?:online\s+)?(?:purchase|payment|transaction)\s+(?:of\s+)?/.source + currencyAmount,
  'gi',
);
const paymentReceipt = new RegExp(
  /\b(?:your\s+payment|recharge)\s+of\s+/.source + currencyAmount
  + /\s+[^;\n]{0,120}?\b(?:(?:was|is)\s+successful|has\s+been\s+(?:successfully\s+)?paid)\b/i.source,
  'gi',
);
const billPaymentReceipt = new RegExp(
  /\b(?:electricity|gas|mobile|water|broadband)\s+(?:bill\s+payment|recharge|payment)\s+of\s+/i.source
  + currencyAmount + /\s+(?:was|is|has been)\s+(?:successful|completed|paid)\b/i.source, 'gi',
);
const confirmedCredit = new RegExp(
  /\b(interest|refund)(?:\s+amount)?\s+of\s+/.source + currencyAmount
  + /\s+[^;\n]{0,120}?\b(?:has\s+been|was|is)\s+credited\b/i.source,
  'gi',
);
const nonTransaction = /\b(?:otp|one[ -]time password|verification code|security code|payment request|collect request|mandate (?:request|registration|registered)|payment declined|amount due|overdue|failed|declined|unsuccessful|pending|scheduled|initiated|cancelled|canceled)\b|\b(?:will|may|would|shall|not) (?:be )?(?:debited|credited|refunded|charged|deducted)\b|\b(?:get|earn|win|claim)\s+(?:up to\s+)?(?:₹|rs\.?|inr)\s*\d/i;
const explicitPosting = new RegExp(
  /\b(debit(?:ed)?|credit(?:ed)?|spent|withdrawn|charged|received|paid)\s+(?:from|to|on|using|into)\s+[^.;\n]{0,65}?\s+(?:with|by|for|of|amount[:=]?)\s*/i.source + currencyAmount,
  'gi',
);
const disclaimer = /\b(?:never\s+(?:share|disclose)|do not\s+(?:share|disclose)|don't\s+(?:share|disclose)|if\s+(?:this\s+was\s+not\s+you|not\s+(?:you|done\s+by\s+you)|you\s+(?:have not|did not|didn't)\s+(?:initiate|authorize)))\b/i;
const referencePattern = /\b(?:UPI\s+(?:(?:txn|transaction)\s+)?(?:ref(?:erence)?\s*(?:no\.?|number)?|id|rrn)|RRN|UTR|(?:txn|transaction)\s*(?:id|ref(?:erence)?|no\.?)|ref(?:erence)?\s*(?:no\.?|number)?)\s*[:#-]?\s*(?=[a-z0-9]*\d)([a-z0-9]{8,24})\b(?![@.-][a-z0-9@])/gi;
const networkReference = /\b(?:UPI\s*[-:/]+(?:(?:DR|CR|P2M|P2P)[-/\s]+)?\(?([0-9]{12})\b(?!@)|(?:NEFT|RTGS|IMPS)\s*[-:/]\s*(?=[A-Z0-9]*\d)([A-Z0-9]{8,24})\b(?!@))/gi;
const validAmount = /^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.\d{1,2})?$/;
const partyBoundary = /[;|]|\s+(?=(?:on\s+\d|at\s+\d{1,2}:|(?:available|avl)\.?\s+bal(?:ance)?\b|bal(?:ance)?\s*[:.]))/i;
const partySuffix = /[,;|]|\s+(?=(?:via\b|using\b|by\s+upi\b|credited\b|debited\b|(?:upi\s+)?ref(?:erence)?(?:\s+no\.?)?(?:\s*[:#]|\s+(?=[a-z0-9-]{6,}\b))|rrn\b|utr\b))/i;
const accountLabel = /^(?:(?:your|the|my|bank)\s+)?(?:a\/c\b|acc(?:ount|t)?\b|card\b|wallet\b|bank\b|x+[- ]*\d|[*x]{2,})/i;
const bankSenders = {
  IDFCFB: 'IDFC FIRST Bank',
  UJJIVN: 'Ujjivan Small Finance Bank',
  YESBNK: 'YES BANK',
  SBIUPI: 'State Bank of India',
  SBIPSG: 'State Bank of India',
  SBIBNK: 'State Bank of India',
  HDFCBK: 'HDFC Bank',
  INDUSB: 'IndusInd Bank',
  AUBANK: 'AU Small Finance Bank',
  HDFCBN: 'HDFC Bank', HDFCIN: 'HDFC Bank', SBIINB: 'State Bank of India',
  SBIYNO: 'State Bank of India', SBIALR: 'State Bank of India', SBMSMS: 'State Bank of India',
  IDFCBK: 'IDFC FIRST Bank', IDFCFR: 'IDFC FIRST Bank', UJJIVB: 'Ujjivan Small Finance Bank',
  UJJIVS: 'Ujjivan Small Finance Bank', YESBKC: 'YES BANK', YESBK: 'YES BANK',
  AXISBK: 'Axis Bank', AXISMR: 'Axis Bank', ICICIB: 'ICICI Bank', ICICIT: 'ICICI Bank',
  ICICIP: 'ICICI Bank', ICICIC: 'ICICI Bank', INDUSI: 'IndusInd Bank', AUSFBK: 'AU Small Finance Bank',
  EQUITB: 'Equitas Small Finance Bank', EQUITAS: 'Equitas Small Finance Bank', EQTSFB: 'Equitas Small Finance Bank',
  JANASB: 'Jana Small Finance Bank', JANABK: 'Jana Small Finance Bank', JANASFB: 'Jana Small Finance Bank',
  KOTAKB: 'Kotak Mahindra Bank', KOTAKM: 'Kotak Mahindra Bank', BOBTXN: 'Bank of Baroda',
  BOBSMS: 'Bank of Baroda', BARODA: 'Bank of Baroda', PNBSMS: 'Punjab National Bank',
  PNBANK: 'Punjab National Bank', UNIONB: 'Union Bank', UBOIIN: 'Union Bank',
  FEDBNK: 'Federal Bank', FEDSMS: 'Federal Bank', CANBNK: 'Canara Bank', CANARA: 'Canara Bank',
  IOBSMS: 'Indian Overseas Bank', IOBANK: 'Indian Overseas Bank', INDBNK: 'Indian Bank',
  INDIAN: 'Indian Bank', PAYTMB: 'Paytm Payments Bank', PAYTMBK: 'Paytm Payments Bank', JIOPBK: 'Jio Payments Bank',
};
const bankNames = [
  [/\bIDFC\s*FIRST\s*BANK\b/i, 'IDFC FIRST Bank'],
  [/\bUJJIVAN\s*(?:SMALL FINANCE BANK|SFB)\b/i, 'Ujjivan Small Finance Bank'],
  [/\bYES\s*BANK\b/i, 'YES BANK'],
  [/\bSTATE\s+BANK\s+OF\s+INDIA\b/i, 'State Bank of India'],
  [/\bHDFC\s*BANK\b/i, 'HDFC Bank'],
  [/\bINDUSIND\s*BANK\b/i, 'IndusInd Bank'],
  [/\bAU\s*SMALL FINANCE BANK\b/i, 'AU Small Finance Bank'],
  [/\bAXIS\s*BANK\b/i, 'Axis Bank'],
  [/\bICICI\s*BANK\b/i, 'ICICI Bank'],
];
const maskedAccount = /\b(your\s+)?((?:(?:debit|credit)\s+)?card|a\s*\/\s*c|acct|account)\b\s*(?:no\.?\s*|number\s*)?[:#-]?\s*(?:(?:ending\s+(?:(?:in|with)\s+)?)?(?:\d{1,4}-)?[x*•]+[- ]*(\d{2,6})|ending\s+(?:(?:in|with)\s+)?(\d{4}))(?!\d)/gi;
const transferAccount = /\b(?:debited\s+from|credited\s+to)\s+(?:(?:your\s+)?(?:bank\s+)?(?:a\s*\/\s*c|acct|account)\s*)?[x*•]+[- ]*(\d{2,6})(?!\d)/gi;
const reportedBalance = new RegExp(
  /\b(?:(available|avl|avail|clear|ledger|closing)\.?\s+)?bal(?:ance)?\.?\s*(?:(?:is|of)\s+)?\s*[:=]?\s*(-?)\s*/i.source
  + rupeeCode + /\s*(-?)\s*/.source + rupeeDigits, 'gi',
);

function directionFor(verb) {
  if (/^(?:refund(?:ed)?|reversed|reversal)$/i.test(verb)) return 'refund';
  if (/^(?:credit(?:ed)?|received)$/i.test(verb)) return 'credit';
  return 'expense';
}

function toPaise(amount, minimum = 1) {
  if (!validAmount.test(amount)) return null;
  const [whole, fraction = ''] = amount.replace(/,/g, '').split('.');
  const amountPaise = Number(whole + fraction.padEnd(2, '0'));
  return Number.isSafeInteger(amountPaise) && amountPaise >= minimum ? amountPaise : null;
}

export function smsSenderCode(sender) {
  return sender?.trim().toUpperCase().match(/^(?:[A-Z]{2}-)?([A-Z][A-Z0-9]{3,8})(?:-[A-Z])?$/)?.[1] ?? null;
}

export function smsSenderBank(sender) {
  return bankSenders[smsSenderCode(sender)] ?? null;
}

function issuerFor(message, sender) {
  const issuer = smsSenderBank(sender);
  if (issuer) return issuer;
  const mentioned = bankNames.filter(([pattern]) => pattern.test(message));
  return mentioned.length === 1 ? mentioned[0][1] : null;
}

function accountFor(message, sender, transaction) {
  const matches = [...message.matchAll(maskedAccount)];
  const direction = transaction?.direction;
  const recognizedIssuer = smsSenderBank(sender);
  const candidatesByRole = matches.map(match => {
    const left = message.slice(Math.max(0, match.index - 50), match.index).trimEnd();
    const right = message.slice(match.index + match[0].length);
    const role = left.match(/\b(from|to|into)\b(?:\s+(?:your|bank|savings|current|linked)){0,4}$/i)?.[1]?.toLowerCase();
    const party = /\b(?:beneficiary|remitter|payee|recipient|payer|destination|sender)(?:['’]s)?(?:\s+bank)?$/i.test(left);
    const otherSide = role && direction && (direction === 'expense' ? role !== 'from' : role === 'from');
    const ownsLeg = !otherSide && (role && direction || /^\s*(?:(?:has been|was|is)\s+)?(?:debited|credited|available balance|bal(?:ance)?\b)/i.test(right));
    return { match, own: !!match[1], party, otherSide, ownsLeg };
  });
  const possible = candidatesByRole.filter(row => !row.party && !(recognizedIssuer && row.otherSide && !row.own));
  const own = possible.filter(row => row.own);
  const booked = recognizedIssuer ? possible.filter(row => row.ownsLeg) : [];
  const labelled = (own.length ? own : booked.length ? booked : possible).map(({ match }) => ({
    kind: /card/i.test(match[2]) ? 'card' : 'account',
    lastDigits: match[3] || match[4],
  }));
  const candidates = labelled.length ? labelled : [...message.matchAll(transferAccount)].map(match => ({
    kind: 'account',
    lastDigits: match[1],
  }));
  const unique = new Map(candidates.map(value => [value.kind + ':' + value.lastDigits, value]));
  return unique.size === 1 ? unique.values().next().value : null;
}

export function getSmsAccountDetails(body, sender = '', transaction = parseSmsTransaction(body)) {
  if (typeof body !== 'string') return { bank: null, account: null, balances: [] };
  const message = body.normalize('NFKC').replace(/\s+/g, ' ').trim().split(disclaimer)[0];
  const balances = new Map();
  for (const match of message.matchAll(reportedBalance)) {
    const prefix = message.slice(Math.max(0, match.index - 38), match.index);
    if (/\b(?:minimum|average|expected|projected|opening|required|credit card)(?:\s+\w+){0,2}\s+$/i.test(prefix)) continue;
    const amount = toPaise(match[4], 0);
    if (amount === null) continue;
    const label = match[1]?.toLowerCase() || '';
    const kind = /^(?:available|avl|avail)$/.test(label) ? 'available' : label || 'reported';
    const amountPaise = match[2] || match[3] ? -amount : amount;
    balances.set(kind + ':' + amountPaise, { kind, amountPaise });
  }
  return { bank: issuerFor(message, sender), account: accountFor(message, sender, transaction), balances: [...balances.values()] };
}

function counterpartyFor(message, match, direction) {
  const context = message.slice(match.index + match[0].length).split(partyBoundary)[0];
  const pattern = direction === 'expense' ? /\b(?:paid\s+to|to|at|towards)\s+(.+)/i : /\bfrom\s+(.+)/i;
  const name = context.match(pattern)?.[1]?.split(partySuffix)[0]
    .replace(/^[\s:*-]+|[\s.,-]+$/g, '').trim();

  if (!name || name.length > 80 || !/\p{L}/u.test(name) || accountLabel.test(name)) return null;
  if (/^(?:be\s+\w+|your\b|a\s+new\b|(?:axis|hdfc|icici|sbi)\s+(?:bank\s+)?a\/c\b)/i.test(name)) return null;
  return name;
}

export function parseSmsTransaction(body) {
  if (typeof body !== 'string') return null;
  const message = body.normalize('NFKC').replace(/\s+/g, ' ').trim().split(disclaimer)[0];
  if (!message || nonTransaction.test(message)) return null;

  const candidates = [
    ...Array.from(message.matchAll(actionBeforeAmount), match => ({ match, amount: match[2], verb: match[1] })),
    ...Array.from(message.matchAll(amountBeforeAction), match => ({ match, amount: match[1], verb: match[2] })),
    ...Array.from(message.matchAll(cardPurchase), match => ({ match, amount: match[1], verb: 'paid' })),
    ...Array.from(message.matchAll(paymentReceipt), match => ({ match, amount: match[1], verb: 'paid' })),
    ...Array.from(message.matchAll(billPaymentReceipt), match => ({ match, amount: match[1], verb: 'paid' })),
    ...Array.from(message.matchAll(confirmedCredit), match => ({ match, amount: match[2], verb: /refund/i.test(match[1]) ? 'refund' : 'credited' })),
    ...Array.from(message.matchAll(explicitPosting), match => ({ match, amount: match[2], verb: match[1] })),
  ];
  const suggestions = new Map();

  for (const { match, amount, verb } of candidates) {
    const amountPaise = toPaise(amount);
    if (amountPaise === null) continue;

    const direction = directionFor(verb);
    const counterparty = counterpartyFor(message, match, direction);
    const key = direction + ':' + amountPaise;
    if (!suggestions.has(key) || counterparty) {
      suggestions.set(key, { amountPaise, direction, ...(counterparty ? { counterparty } : {}) });
    }
  }

  const matches = [...suggestions.values()];
  const [first, second] = matches;
  const refund = matches.find(candidate => candidate.direction === 'refund');
  const sameAmountRefund = matches.length === 2 && first.amountPaise === second.amountPaise
    && refund && matches.some(candidate => candidate.direction === 'credit');
  if (matches.length !== 1 && !sameAmountRefund) return null;

  const suggestion = sameAmountRefund ? refund : first;
  const reference = smsReference(message);
  return reference ? { ...suggestion, reference } : suggestion;
}

export function smsReference(message) {
  const references = new Set([
    ...Array.from(message.matchAll(referencePattern), match => match[1]),
    ...Array.from(message.matchAll(networkReference), match => match[1] || match[2]),
  ].map(value => value.toUpperCase()).filter(value => new Set(value).size > 2));
  const paymentReferences = [...references].filter(value => /^\d{12}$/.test(value));
  return paymentReferences.length === 1 ? paymentReferences[0]
    : references.size === 1 ? references.values().next().value : null;
}
