const inrWholeFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const inrDecimalFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const inrNumberFormatter = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 2,
});

/**
 * Formats an amount in Indian Rupees with Indian numbering system (e.g. ₹1,25,000).
 * Keeps decimals only when non-zero (unless forceDecimals is true).
 */
export function formatINR(amount: number, forceDecimals = false): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const hasPaise = Math.abs(safe % 1) > 0.001;
  if (forceDecimals || hasPaise) {
    return inrDecimalFormatter.format(safe);
  }
  return inrWholeFormatter.format(Math.round(safe));
}

/**
 * Formats a compact Indian currency label for chart axes (e.g. ₹5k, ₹1.2L).
 */
export function formatINRCompact(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 10000000) {
    return `${sign}₹${(abs / 10000000).toFixed(abs % 10000000 === 0 ? 0 : 1)}Cr`;
  }
  if (abs >= 100000) {
    return `${sign}₹${(abs / 100000).toFixed(abs % 100000 === 0 ? 0 : 1)}L`;
  }
  if (abs >= 1000) {
    return `${sign}₹${(abs / 1000).toFixed(abs >= 10000 || abs % 1000 === 0 ? 0 : 1)}k`;
  }
  return `${sign}₹${Math.round(abs)}`;
}

/**
 * Formats raw keypad input string in Indian grouping while preserving trailing decimal/zeros.
 */
export function formatKeypadDisplay(raw: string): string {
  if (!raw) return '0';
  const [intPartRaw, decPart] = raw.split('.');
  const intNum = Number(intPartRaw || '0');
  const formattedInt = inrNumberFormatter.format(Number.isFinite(intNum) ? intNum : 0);
  if (decPart !== undefined) {
    return `${formattedInt}.${decPart}`;
  }
  return formattedInt;
}
