import { parseBrazilianNumber, isNumericToken, splitValueUnit } from './number';

describe('parseBrazilianNumber', () => {
  it.each([
    ['12,9', 12.9],
    ['1.234,56', 1234.56],
    ['150.000', 150000],
    ['3.800.000', 3800000],
    ['11.000', 11000],
    ['4.24', 4.24],
    ['450000', 450000],
    ['0,5', 0.5],
    ['-1,5', -1.5],
  ])('parses %s -> %s', (input, expected) => {
    expect(parseBrazilianNumber(input)).toBe(expected);
  });

  it('returns null for non-numeric text', () => {
    expect(parseBrazilianNumber('Nao Reagente')).toBeNull();
    expect(parseBrazilianNumber('')).toBeNull();
  });
});

describe('splitValueUnit', () => {
  it.each([
    ['37,1%', 37.1, '%'],
    ['4.190.000/mm3', 4190000, '/mm3'],
    ['13,1', 13.1, undefined],
    ['7.680/mm3', 7680, '/mm3'],
  ])('splits %s', (input, value, unit) => {
    expect(splitValueUnit(input)).toEqual({ value, unit });
  });

  it('returns null value for non-numeric leading token', () => {
    expect(splitValueUnit('Reagente').value).toBeNull();
  });
});

describe('isNumericToken', () => {
  it('accepts numbers only', () => {
    expect(isNumericToken('12,9')).toBe(true);
    expect(isNumericToken('150.000')).toBe(true);
    expect(isNumericToken('g/dL')).toBe(false);
    expect(isNumericToken('12,9 g/dL')).toBe(false);
  });
});
