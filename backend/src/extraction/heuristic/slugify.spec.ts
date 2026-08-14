import { slugify } from './slugify';

describe('slugify', () => {
  it.each([
    ['Eritrocitos', 'eritrocitos'],
    ['Hemoglobina', 'hemoglobina'],
    ['VCM', 'vcm'],
    ['TGP (ALT)', 'tgp'],
    ['Acido Folico', 'acido_folico'],
    ['Anti-HBc Total (IgM+IgG)', 'anti_hbc_total'],
    ['Fezes - Sangue', 'fezes_sangue'],
    ['Capacidade de Fixacao Latente do Ferro', 'capacidade_de_fixacao_latente_do_ferro'],
    ['25 OH Vitamina D', '25_oh_vitamina_d'],
  ])('slugifies %s -> %s', (input, expected) => {
    expect(slugify(input)).toBe(expected);
  });

  it('strips accents', () => {
    expect(slugify('Colesterol Total')).toBe('colesterol_total');
    expect(slugify('Ureia')).toBe('ureia');
  });
});
