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

  // Range: "X a Y" or "X - Y" or "X ate Y"
  const range = text.match(/(?:entre\s+)?(-?[\d.,]+)\s*(?:a|ate|-|–|até|à|e)\s*(-?[\d.,]+)/);
  if (range) {
    const min = parseBrazilianNumber(range[1]);
    const max = parseBrazilianNumber(range[2]);
    if (min !== null) {
      ref.min = min;
      ref.minInclusive = true;
    }
    if (max !== null) {
      ref.max = max;
      ref.maxInclusive = true;
    }
    if (ref.min !== undefined || ref.max !== undefined) return ref;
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
