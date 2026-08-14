/**
 * Parse a Brazilian-formatted number from lab text into a JS number.
 *
 * Handles: "12,9" -> 12.9 | "1.234,56" -> 1234.56 | "150.000" -> 150000 |
 * "3.800.000" -> 3800000 | "4.24" -> 4.24 (dot decimal) | "450000".
 * Returns null when the string has no parseable number.
 */
export function parseBrazilianNumber(raw: string): number | null {
  const match = raw.replace(/\s+/g, '').match(/-?[\d.,]+/);
  if (!match) return null;
  let token = match[0];

  const hasComma = token.includes(',');
  const dotCount = (token.match(/\./g) ?? []).length;

  if (hasComma) {
    // Comma is the decimal separator; any dots are thousands separators.
    token = token.replace(/\./g, '').replace(',', '.');
  } else if (dotCount > 1) {
    // Multiple dots, no comma: all dots are thousands separators. "3.800.000"
    token = token.replace(/\./g, '');
  } else if (dotCount === 1) {
    // Single dot, no comma: thousands if followed by exactly 3 digits
    // ("150.000" -> 150000), otherwise a decimal ("4.24" -> 4.24).
    const parts = token.split('.');
    if (/^\d{3}$/.test(parts[1])) token = token.replace('.', '');
  }

  const value = Number(token);
  return Number.isNaN(value) ? null : value;
}

/** True if the trimmed text is a parseable Brazilian number (and nothing else). */
export function isNumericToken(raw: string): boolean {
  const t = raw.trim();
  return t.length > 0 && /^-?[\d.,]+$/.test(t) && parseBrazilianNumber(t) !== null;
}

/**
 * Split a token that glues a number to a unit, e.g. "37,1%" -> { value: 37.1,
 * unit: "%" }, "4.190.000/mm3" -> { value: 4190000, unit: "/mm3" },
 * "13,1" -> { value: 13.1, unit: undefined }. Returns value null if it doesn't
 * start with a number.
 */
export function splitValueUnit(token: string): {
  value: number | null;
  unit?: string;
} {
  const m = token.trim().match(/^(-?[\d.,]+)(.*)$/);
  if (!m) return { value: null };
  const value = parseBrazilianNumber(m[1]);
  const unit = m[2].trim();
  return { value, unit: unit || undefined };
}
