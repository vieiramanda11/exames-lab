import {
  parseNumericReference,
  parseCategoricalReference,
} from './reference-parser';

describe('parseNumericReference', () => {
  it('parses "X a Y" as an inclusive min+max range', () => {
    expect(parseNumericReference('12,0 a 15,0')).toEqual({
      type: 'range',
      min: 12,
      max: 15,
      minInclusive: true,
      maxInclusive: true,
    });
  });

  it('parses "X - Y" ranges', () => {
    expect(parseNumericReference('3.8 - 4.8')).toEqual({
      type: 'range',
      min: 3.8,
      max: 4.8,
      minInclusive: true,
      maxInclusive: true,
    });
  });

  it('parses "< X" as an exclusive upper bound', () => {
    expect(parseNumericReference('< 150')).toEqual({
      type: 'range',
      max: 150,
      maxInclusive: false,
    });
  });

  it('parses "ate X" as an inclusive upper bound', () => {
    expect(parseNumericReference('Ate 200')).toEqual({
      type: 'range',
      max: 200,
      maxInclusive: true,
    });
  });

  it('parses "> X" and "superior a X" as an exclusive lower bound', () => {
    expect(parseNumericReference('> 40')).toEqual({
      type: 'range',
      min: 40,
      minInclusive: false,
    });
    expect(parseNumericReference('Superior a 40')).toEqual({
      type: 'range',
      min: 40,
      minInclusive: false,
    });
  });

  it('parses "inferior ou igual a X" as an inclusive upper bound', () => {
    expect(parseNumericReference('INFERIOR OU IGUAL A 0,4 mg/dL')).toEqual({
      type: 'range',
      max: 0.4,
      maxInclusive: true,
    });
  });

  it('parses comparator references even with full narrative text', () => {
    expect(parseNumericReference('COLESTEROL TOTAL (COM OU SEM JEJUM): INFERIOR A 190 mg/dL')).toEqual({
      type: 'range',
      max: 190,
      maxInclusive: false,
    });
  });

  it('parses ENTRE ranges used in some vitamin references', () => {
    expect(parseNumericReference('ENTRE 20,0 E 60,0 ng/mL')).toEqual({
      type: 'range',
      min: 20,
      max: 60,
      minInclusive: true,
      maxInclusive: true,
    });
  });

  it('parses "de X a Y mg/dL" ignoring the trailing unit', () => {
    expect(parseNumericReference('DE 0,3 A 1,2 mg/dL')).toEqual({
      type: 'range',
      min: 0.3,
      max: 1.2,
      minInclusive: true,
      maxInclusive: true,
    });
  });

  it('prefers the last explicit range when age ranges appear before lab bounds', () => {
    expect(parseNumericReference('ADULTOS DE 20 A 79 ANOS: DE 4,5 A 11,0')).toEqual({
      type: 'range',
      min: 4.5,
      max: 11,
      minInclusive: true,
      maxInclusive: true,
    });
  });

  it('parses plain two-number tabular bounds without connectors', () => {
    expect(parseNumericReference('4,11 milhoes/mm3 4,0 5,2')).toEqual({
      type: 'range',
      min: 4,
      max: 5.2,
      minInclusive: true,
      maxInclusive: true,
    });
  });

  it('returns a bare range when there is no parseable reference', () => {
    expect(parseNumericReference('')).toEqual({ type: 'range' });
    expect(parseNumericReference('N/A')).toEqual({ type: 'range' });
  });
});

describe('parseCategoricalReference', () => {
  it('uses the printed expected values', () => {
    expect(parseCategoricalReference('Nao Reagente', 'Nao Reagente')).toEqual({
      type: 'categorical',
      expectedValues: ['Nao Reagente'],
    });
  });

  it('splits multiple expected values', () => {
    expect(parseCategoricalReference('Amarelo Citrino / Amarelo Palha', 'Amarelo Palha')).toEqual({
      type: 'categorical',
      expectedValues: ['Amarelo Citrino', 'Amarelo Palha'],
    });
  });

  it('falls back to the measured value when no reference text', () => {
    expect(parseCategoricalReference('', 'Negativo')).toEqual({
      type: 'categorical',
      expectedValues: ['Negativo'],
    });
  });
});
