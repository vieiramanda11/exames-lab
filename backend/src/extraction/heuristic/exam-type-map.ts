// Infer a snake_case examType from a section title / header line in the PDF.
// Falls back to "exames_gerais" when nothing matches.

function stripAccents(text: string): string {
  return text.normalize('NFD').replace(new RegExp('[\\u0300-\\u036f]', 'g'), '');
}

const RULES: Array<[RegExp, string]> = [
  [/hemograma|eritrograma|leucograma/, 'hemograma'],
  [/lipidic|colesterol|triglicer/, 'perfil_lipidico'],
  [/hepatic|tgo|tgp|bilirrubin/, 'funcao_hepatica'],
  [/renal|creatinin|ureia/, 'funcao_renal'],
  [/glicem|glicose|diabetes|hba1c/, 'glicemia'],
  [/hormon|tireoid|tsh|cortisol/, 'hormonios'],
  [/amilase|lipase/, 'enzimas_pancreaticas'],
  [/ferro|ferritin/, 'metabolismo_ferro'],
  [/vitamina/, 'vitaminas'],
  [/mineral|sodio|potassio|calcio/, 'minerais'],
  [/urina|urinalise|eas/, 'urina_rotina'],
  [/fezes|parasitologic/, 'funcional_fezes'],
  [/citolog|cervico|vaginal|oncotica|colposcop|schiller/, 'citologia'],
  [/sorolog|reagente|anticorpo|hiv|hepatite|sifilis/, 'sorologias'],
  [/eletroforese/, 'eletroforese_proteinas'],
  [/inflamator|pcr|vhs/, 'marcadores_inflamatorios'],
];

const FALLBACK = 'exames_gerais';

export function inferExamType(text: string): string {
  const t = stripAccents(text).toLowerCase();
  for (const [pattern, type] of RULES) {
    if (pattern.test(t)) return type;
  }
  return FALLBACK;
}

export { FALLBACK as FALLBACK_EXAM_TYPE };
