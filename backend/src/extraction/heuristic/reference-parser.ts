import type {
  CategoricalReference,
  NumericReference,
  Reference,
} from '../report.types';
import { parseBrazilianNumber } from './number';

function stripAccents(text: string): string {
  return text.normalize('NFD').replace(new RegExp('[\\u0300-\\u036f]', 'g'), '');
}

/**
 * Parse the reference/normal-range text of a NUMERIC item into a NumericReference.
 * Recognizes Brazilian lab phrasings:
 *   "12,0 a 15,0" / "12 - 15"        -> min+max (inclusive)
 *   "< 150" / "menor que 150"        -> max, exclusive
 *   "ate 200" / "<= 200"             -> max, inclusive
 *   "> 40" / "superior a 40"         -> min, exclusive
 *   ">= 40" / "acima de 40"          -> min, inclusive
 *   anything else / empty            -> { type: 'range' } (no bounds)
 */
export function parseNumericReference(rawText: string): NumericReference {
  const text = stripAccents(rawText).toLowerCase().trim();
  const ref: NumericReference = { type: 'range' };
  if (!text) return ref;

  // Range: "X a Y" or "X - Y" or "X ate Y".
  // Some references contain age ranges before the actual lab range, so prefer
  // the LAST explicit range found in the line.
  const ranges = [
    ...text.matchAll(
      /(?:entre\s+|de\s+)?(-?[\d.,]+)\s*(?:a|ate|-|–|até|à|e)\s*(-?[\d.,]+)/g,
    ),
  ];
  for (let i = ranges.length - 1; i >= 0; i--) {
    const min = parseBrazilianNumber(ranges[i][1]);
    const max = parseBrazilianNumber(ranges[i][2]);
    if (min !== null || max !== null) {
      if (min !== null) {
        ref.min = min;
        ref.minInclusive = true;
      }
      if (max !== null) {
        ref.max = max;
        ref.maxInclusive = true;
      }
      return ref;
    }
  }

  const firstNumber = () => {
    const m = text.match(/-?[\d.,]+/);
    return m ? parseBrazilianNumber(m[0]) : null;
  };

  // Upper bounds (inclusive variants first)
  if (/(<=|≤|no maximo|no máximo|inferior ou igual|menor ou igual)/.test(text)) {
    const v = firstNumber();
    if (v !== null) return { type: 'range', max: v, maxInclusive: true };
  }
  if (/(<|menor que|inferior a|abaixo de|ate |até )/.test(text)) {
    const v = firstNumber();
    if (v !== null) {
      const inclusive = /ate |até /.test(text); // "ate X" is inclusive
      return { type: 'range', max: v, maxInclusive: inclusive };
    }
  }

  // Lower bounds (inclusive variants first)
  if (/(>=|≥|no minimo|no mínimo|superior ou igual|maior ou igual)/.test(text)) {
    const v = firstNumber();
    if (v !== null) return { type: 'range', min: v, minInclusive: true };
  }
  if (/(>|maior que|superior a|acima de)/.test(text)) {
    const v = firstNumber();
    if (v !== null) {
      const inclusive = /acima de/.test(text);
      return { type: 'range', min: v, minInclusive: inclusive };
    }
  }

  // Fallback for tabular labs that print bounds as two plain numbers
  // (e.g. "4,0 5,2"), without connectors.
  const bounds = [...text.matchAll(/-?[\d.,]+/g)]
    .map((m) => parseBrazilianNumber(m[0]))
    .filter((n): n is number => n !== null);
  if (bounds.length >= 2) {
    const min = bounds[bounds.length - 2];
    const max = bounds[bounds.length - 1];
    if (min <= max) {
      return {
        type: 'range',
        min,
        minInclusive: true,
        max,
        maxInclusive: true,
      };
    }
  }

  return ref;
}

/**
 * Build a CategoricalReference for a categorical item. Uses the expected values
 * printed in the reference text (split on separators), falling back to the
 * measured value itself when no reference text is present.
 */
export function parseCategoricalReference(
  rawText: string,
  value: string,
): CategoricalReference {
  const cleaned = rawText.trim();
  const expected = cleaned
    ? cleaned
        .split(/\s*(?:\/|,| ou |;)\s*/i)
        .map((s) => s.trim())
        .filter(Boolean)
    : [value.trim()];
  return {
    type: 'categorical',
    expectedValues: expected.length > 0 ? expected : [value.trim()],
  };
}

export function parseReference(
  rawText: string,
  valueType: 'numeric' | 'categorical',
  value: string,
): Reference {
  return valueType === 'numeric'
    ? parseNumericReference(rawText)
    : parseCategoricalReference(rawText, value);
}
