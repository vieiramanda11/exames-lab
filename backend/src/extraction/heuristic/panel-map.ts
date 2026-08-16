// Map an item name (or its exam type) to a panelKey. panelKey is a semantic
// grouping that is usually NOT printed literally in the PDF, so we infer it from
// keywords in the item name and fall back to the exam type.

function stripAccents(text: string): string {
  return text.normalize('NFD').replace(new RegExp('[\\u0300-\\u036f]', 'g'), '');
}

const RULES: Array<[RegExp, string]> = [
  [/eritrocit|hemoglobin|hematocrit|vcm|hcm|chcm|rdw|hemacias/, 'serie_vermelha'],
  [/leucocit|neutrofil|linfocit|monocit|eosinofil|basofil|bastonet/, 'serie_branca'],
  [/plaqueta|vpm/, 'plaquetas'],
  [/colesterol|triglicer|hdl|ldl|vldl/, 'perfil_lipidico'],
  [/tgo|tgp|ast|alt|gama.?gt|ggt|bilirrubin|fosfatase alcalina|albumin/, 'funcao_hepatica'],
  [/creatinin|ureia|tfg|clearance|filtracao glomerular/, 'funcao_renal'],
  [/glicose|glicad|hba1c|insulin|hemoglobina glicada/, 'glicemia'],
  [/tsh|t3|t4|tireoid|cortisol|testosterona|estradiol|prolactin|fsh|lh/, 'hormonios'],
  [/amilase|lipase/, 'enzimas_pancreaticas'],
  [/ferro|ferritin|transferrin|saturacao/, 'metabolismo_ferro'],
  [/vitamina|b12|folico|folato/, 'vitaminas'],
  [/sodio|potassio|calcio|magnesio|fosforo|cloro/, 'minerais'],
  [/citolog|cervico|vaginal|colposcop|schiller|epitel|jec|flora bacteriana/, 'citologia'],
  [/pcr|proteina c reativa|vhs|hemossedimentacao/, 'inflamacao'],
  [/urina|urobilinogenio|leucocitos urina|densidade|ph /, 'urina'],
  [/reagente|anticorpo|anti.?h|hbs|hcv|hiv|sifilis|vdrl/, 'sorologia'],
];

export function inferPanelKey(itemName: string, examType: string): string {
  const name = stripAccents(itemName).toLowerCase();
  for (const [pattern, panel] of RULES) {
    if (pattern.test(name)) return panel;
  }
  return examType;
}
