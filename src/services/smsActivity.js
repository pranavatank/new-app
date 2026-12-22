import { getSmsAccountDetails, parseSmsTransaction, smsReference, smsSenderBank, smsSenderCode } from './smsTransaction.js';

const authentication = /\b(?:otp|one[- ]time password|verification code|login code|upi pin)\b/i;
const promotion = /\b(?:pre[- ]approved|apply now|limited[- ]time offer|exclusive (?:offer|deal)|promo code|refer and earn|congratulations.{0,25}(?:won|eligible)|(?:get|claim|earn|win)\s+(?:up to\s+)?(?:₹|Rs\.?|INR)\s*\d)/i;
const movement = /\b(?:self transfer|own (?:bank )?accounts?|between (?:my|your) accounts|cash withdrawal|withdraw(?:n|al) (?:from|at) (?:an? )?atm|atm cash|(?:wallet|fastag)\s+(?:reload|recharge|top[- ]?up)|(?:reload|top[- ]?up).{0,40}(?:wallet|fastag)|(?:credit card|card ending.{0,16})\s+(?:bill\s+)?payment|payment\s+(?:received\s+)?(?:for|towards|on)\s+(?:your\s+)?credit card|(?:fixed|term|recurring) deposit|mutual fund|sip instalment|investment|trading account|demat)\b/i;
const receipt = /\b(?:(?:payment|recharge|bill|invoice|booking|purchase|order)\b.{0,110}\b(?:successful|succeeded|completed|confirmed|paid|placed|delivered)|payment received|successfully (?:paid|recharged|placed)|(?:has been|was) recharged)\b/i;
const purchase = /\b(?:card\b.{0,55}\b(?:used|spent)|purchase|pos\s+(?:txn|transaction)|upi[ -]+p2m|merchant\s*[:=])\b/i;
const networks = /^(?:GPAYIN|GPAYTX|GOOPAY|PHONPE|PHONEP|PAYTMM|PAYTMS|PAYTM|RAZPAY|RAZRPY|BHIMUP)$/;
const serviceBrands = {
  UGVCL: 'UGVCL', PGVCL: 'PGVCL', MGVCL: 'MGVCL', DGVCL: 'DGVCL',
  AIRTEL: 'Airtel', AIRINF: 'Airtel', AIRSLF: 'Airtel', BSNL: 'BSNL', BSNLIN: 'BSNL',
  JIOINF: 'Jio', JIONET: 'Jio', JIOSVC: 'Jio', MYJIO: 'Jio', JIOFBR: 'Jio',
  VODAFN: 'Vi', VIINFO: 'Vi', AMZIND: 'Amazon', AMAZON: 'Amazon', FLPKRT: 'Flipkart',
  MYNTRA: 'Myntra', IRCTCI: 'IRCTC', IRCTC: 'IRCTC',
  GPAYIN: 'Google Pay', GPAYTX: 'Google Pay', GOOPAY: 'Google Pay',
  PHONPE: 'PhonePe', PHONEP: 'PhonePe', PAYTMM: 'Paytm', PAYTMS: 'Paytm',
  RAZPAY: 'Razorpay', RAZRPY: 'Razorpay', BHIMUP: 'BHIM',
};
const merchants = [
  ['Swiggy Instamart', 'groceries', /\b(?:swiggy\s*instamart|instamart)\b/i],
  ['Zomato', 'food', /\bzomato\b/i, /^ZOMATO$/],
  ['Swiggy', 'food', /\bswiggy\b/i, /^SWIGGY$/],
  ['Food & dining', 'food', /\b(?:restaurant|cafe|cafeteria|food court)\b/i],
  ['Groceries', 'groceries', /\b(?:blinkit|zepto|big\s*basket|dmart|grocery|groceries)\b/i],
  ['Shopping', 'shopping', /\b(?:amazon(?:\.in|\s+(?:retail|marketplace|seller services))?|flipkart|myntra|meesho)\b/i, /^(?:AMAZON|AMZIND|FLPKRT|MYNTRA)$/],
  ['Travel', 'travel', /\b(?:irctc|redbus|rapido|uber\s+(?:ride|trip)|ola\s+(?:ride|cabs)|toll plaza|toll charge)\b/i, /^(?:IRCTCI|IRCTC)$/],
  ['Utilities', 'utilities', /\b(?:ugvcl|pgvcl|mgvcl|dgvcl|torrent power|electricity|(?:gas|water|broadband|mobile|dth) bill|airtel|bsnl|reliance jio|jio (?:fiber|recharge)|vodafone idea|mobile recharge)\b/i, /^(?:UGVCL|PGVCL|MGVCL|DGVCL|AIRTEL|AIRINF|AIRSLF|BSNL|BSNLIN|JIOINF|JIONET|JIOSVC|MYJIO|JIOFBR|VODAFN|VIINFO)$/],
  ['Health', 'health', /\b(?:apollo pharmacy|tata\s*1mg|pharmeasy|pharmacy|hospital)\b/i],
  ['Entertainment', 'entertainment', /\b(?:book\s*my\s*show|netflix|spotify|cinema)\b/i],
  ['Fuel', 'fuel', /\b(?:petrol pump|fuel station|fuel pump|indian oil|bharat petroleum|hindustan petroleum)\b/i],
  ['Insurance', 'insurance', /\b(?:insurance premium|lic premium)\b/i],
  ['Bank charges', 'charges', /\b(?:annual card fee|bank charges|service charges|maintenance fee)\b/i],
  ['Loan installment', 'loan', /\b(?:loan (?:emi|repayment)|emi (?:paid|debited|payment))\b/i],
  ['Education', 'education', /\b(?:school|college|tuition)\s+fees?\b/i],
  ['Tax payment', 'tax', /\b(?:income tax|advance tax|self[- ]assessment tax)\b/i],
];
const spendingDetails = [
  ['electricity', /\b(?:electricity|electric bill|power bill|ugvcl|pgvcl|mgvcl|dgvcl|torrent power)\b/i],
  ['gas', /\b(?:gas bill|piped gas|lpg|gas cylinder|indane|bharat gas|hp gas)\b/i],
  ['mobileRecharge', /\b(?:mobile recharge|mobile recharged|recharge of .{0,35}mobile|recharge of .{0,35}for your mobile|prepaid recharge|mobile top[- ]?up)\b/i],
  ['fuel', /\b(?:petrol|diesel|fuel station|fuel pump|indian oil|bharat petroleum|hindustan petroleum)\b/i],
  ['onlinePayment', /\b(?:online (?:purchase|payment|transaction)|e-commerce|ecommerce|internet purchase)\b/i],
];
const notices = [
  ['paymentStatus', /\b(?:payment|transaction|txn|debit|mandate|refund)\b.{0,85}\b(?:failed|declined|unsuccessful|pending|initiated|scheduled|cancelled)\b/i],
  ['billDue', /\b(?:amount due|payment due|due date|bill reminder|(?:invoice|bill)\b.{0,65}\b(?:generated|due|payable))\b/i],
  ['tradingNotice', /\b(?:trade(?:s|\s+executed|\s+confirmation)|contract note|demat|securities\s+(?:credited|debited)|mutual fund allotment|shares allotted)\b/i],
  ['vehicleNotice', /\b(?:fastag|vahan|e[- ]?challan|vehicle registration|vehicle\s+(?:no\.?|number)|toll plaza)\b/i],
  ['rechargeNotice', /\b(?:recharge|validity|data pack|plan expiry|plan expires)\b/i],
  ['accountNotice', /\b(?:kyc|nomination|statement (?:is|has been) (?:generated|ready|available)|(?:credit card|account|bank) statement|deposit\b.{0,35}(?:maturity|matures|renewal)|cheque returned|mandate (?:registered|revoked|cancelled)|interest rate (?:changed|revised)|account (?:blocked|frozen)|card (?:blocked|expired)|login (?:detected|attempt))\b/i],
];
const dateFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric',
});

function businessDay(message, receivedAt) {
  const [day, month, year] = dateFormat.format(new Date(receivedAt)).split('/');
  const receivedDay = `${year}-${month}-${day}`;
  const printed = message.match(/\b(?:on|dated)\s+(\d{1,2})[-/](\d{1,2})[-/](\d{4}|\d{2})(?!\d)/i);
  if (!printed) return receivedDay;
  const candidate = explicitDay(printed);
  const age = Date.parse(receivedDay) - Date.parse(candidate ?? '');
  return age >= 0 && age <= 31 * 86_400_000 ? candidate : receivedDay;
}

function explicitDay(match) {
  if (!match) return null;
  const [, day, month, year] = match;
  const date = new Date(Date.UTC(year.length === 2 ? 2000 + Number(year) : Number(year), Number(month) - 1, Number(day)));
  return date.getUTCDate() === Number(day) && date.getUTCMonth() === Number(month) - 1
    ? date.toISOString().slice(0, 10) : null;
}

export function parseSmsActivity({ body, sender, receivedAt }) {
  const message = (body ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim()
    .split(/\b(?:never share|don.t share|do not share|if (?:this was not you|not done by you))\b/i)[0];
  if (!message || authentication.test(message) || promotion.test(message) || /-P$/i.test(sender ?? '')) return null;

  const header = smsSenderCode(sender);
  const bank = smsSenderBank(sender);
  const transaction = parseSmsTransaction(message);
  const bankDetails = getSmsAccountDetails(message, sender, transaction);
  const account = bankDetails.account;
  const merchant = merchants.find(([, , pattern, code]) => code?.test(header ?? '')
    || pattern.test(transaction?.counterparty ?? '')
    || (purchase.test(message) || receipt.test(message) || !!transaction) && pattern.test(message));
  const isProcessor = networks.test(header ?? '');
  const status = notices.find(([, pattern]) => pattern.test(message))?.[0];
  const isReceipt = !bank && (receipt.test(message) || isProcessor && transaction?.direction === 'expense');
  const observedSender = !bank && header && !isProcessor && !isReceipt && account && transaction
    && /\b(?:debited|credited|spent|withdrawn|charged)\b/i.test(message)
    && (transaction.reference || bankDetails.balances.length) ? header : null;
  const issuer = bank || observedSender;
  const accountKey = issuer && account ? [issuer, account.kind, account.lastDigits].join(':') : null;
  const trustedNotice = bank || isProcessor || merchant || serviceBrands[header] || /^(?:CDSL|CDSLIN|NSDL|NSDLDP|ZERDHA|GROWW|VAAHAN|VAHAN|ECHALN)$/.test(header ?? '')
    || /\b(?:electricity bill|mobile recharge|e[- ]?challan|toll plaza)\b/i.test(message);
  const supportsPosting = !!issuer;
  let kind;
  let category = null;
  if (isReceipt && status !== 'paymentStatus') {
    kind = 'receipt';
  } else if (transaction && supportsPosting && status !== 'paymentStatus'
    && !(!bank && ['tradingNotice', 'vehicleNotice'].includes(status))) {
    kind = transaction.direction;
    if (kind === 'expense') {
      if (movement.test(message)) kind = 'movement';
      else if (merchant) category = merchant[1];
      else if (/\b(?:gas bill|lpg|mobile recharged|prepaid recharge|mobile top[- ]?up)\b/i.test(message)) category = 'utilities';
      else if (purchase.test(message) || /\b(?:online (?:purchase|payment|transaction)|e-commerce|ecommerce|internet purchase)\b/i.test(message)) category = 'purchases';
      else kind = 'unclear';
    } else if (kind === 'credit') {
      if (/\b(?:fixed deposit|term deposit|fd) interest\b/i.test(message)) category = 'depositInterest';
      else if (/\b(?:interest|int\.)\b.{0,80}\b(?:savings|credit)|\b(?:savings|credited)\b.{0,80}\binterest\b/i.test(message)) category = 'interest';
      else if (/\b(?:salary|payroll)\b/i.test(message) && !/\bsalary\s+(?:a\/c|account)\b/i.test(message)) category = 'salary';
    }
  } else if (status && trustedNotice) {
    kind = status;
  } else if (transaction?.direction === 'expense') {
    kind = 'unclear';
  } else if (accountKey && bankDetails.balances.length) {
    kind = 'balance';
  } else {
    return null;
  }

  return {
    account: accountKey ? account : null, accountKey, bank: issuer, kind, category,
    balances: accountKey && kind !== 'receipt' && kind !== 'paymentStatus' ? bankDetails.balances : [],
    transaction,
    reference: transaction?.reference ?? (kind === 'receipt' ? smsReference(message) : null),
    receiptCategory: kind === 'receipt' ? merchant?.[1] ?? null : null,
    spendingDetail: spendingDetails.find(([, pattern]) => pattern.test(message))?.[0] ?? null,
    amountPaise: transaction?.amountPaise ?? noticeAmount(message),
    provider: serviceBrands[header] ?? (merchant?.[3]?.test(header ?? '') ? merchant[0] : null),
    party: transaction?.counterparty || (merchant?.[3]?.test(header ?? '') ? serviceBrands[header] || merchant[0] : null),
    date: businessDay(transaction || kind === 'receipt' ? message : '', receivedAt),
    dueDate: kind === 'billDue' ? explicitDay(message.match(
      /\b(?:due(?:\s+(?:date|on|by|is)){0,3}|pay by)\s*[:=-]?\s*(\d{1,2})[-/](\d{1,2})[-/](\d{4}|\d{2})(?!\d)/i,
    )) : null,
  };
}

function noticeAmount(message) {
  const amounts = new Set([...message.matchAll(/(?:₹|\bINR(?![a-z])|\bRs\.?(?![a-z]))\s*(\d[\d,]*(?:\.\d{1,2})?)(?![\d,]|\.\d)/gi)]
    .map(match => Math.round(Number(match[1].replace(/,/g, '')) * 100))
    .filter(Number.isSafeInteger));
  return amounts.size === 1 ? amounts.values().next().value : null;
}
