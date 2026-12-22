export function formatRupees(value, language = 'en') {
  const numeric = Number(value || 0);
  const rounded = Number.isFinite(numeric) ? Math.round(numeric * 100) / 100 : 0;
  const locale = language === 'gu' ? 'gu-IN-u-nu-latn' : 'en-IN';
  const digits = Number.isInteger(rounded) ? 0 : 2;
  return (rounded < 0 ? '−₹' : '₹') + Math.abs(rounded).toLocaleString(locale, {
    minimumFractionDigits: digits, maximumFractionDigits: 2,
  });
}
