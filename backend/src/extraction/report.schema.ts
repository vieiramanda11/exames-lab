// JSON Schema + prompt used to force Claude's extraction output into the exact
// { reports: ExamReportInput[] } shape via output_config.format (structured outputs).
//
// Structured-outputs constraints honored here: every object sets
// additionalProperties:false, unions use anyOf, and no numeric/string range
// constraints are used (unsupported).

const numericReference = {
  type: 'object',
  properties: {
    type: { type: 'string', const: 'range' },
    min: { type: 'number' },
    max: { type: 'number' },
    minInclusive: { type: 'boolean' },
    maxInclusive: { type: 'boolean' },
  },
  required: ['type'],
  additionalProperties: false,
};

const categoricalReference = {
  type: 'object',
  properties: {
    type: { type: 'string', const: 'categorical' },
    expectedValues: { type: 'array', items: { type: 'string' } },
  },
  required: ['type', 'expectedValues'],
  additionalProperties: false,
};

const numericItem = {
  type: 'object',
  properties: {
    itemKey: { type: 'string' },
    itemName: { type: 'string' },
    panelKey: { type: 'string' },
    unit: { type: 'string' },
    reference: { anyOf: [numericReference, categoricalReference] },
    valueType: { type: 'string', const: 'numeric' },
    valueNumeric: { type: 'number' },
  },
  required: ['itemKey', 'itemName', 'panelKey', 'reference', 'valueType', 'valueNumeric'],
  additionalProperties: false,
};

const categoricalItem = {
  type: 'object',
  properties: {
    itemKey: { type: 'string' },
    itemName: { type: 'string' },
    panelKey: { type: 'string' },
    unit: { type: 'string' },
    reference: { anyOf: [numericReference, categoricalReference] },
    valueType: { type: 'string', const: 'categorical' },
    valueText: { type: 'string' },
  },
  required: ['itemKey', 'itemName', 'panelKey', 'reference', 'valueType', 'valueText'],
  additionalProperties: false,
};

const report = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    examType: { type: 'string' },
    collectedAt: { type: 'string' },
    reportedAt: { type: 'string' },
    labName: { type: 'string' },
    items: { type: 'array', items: { anyOf: [numericItem, categoricalItem] } },
  },
  required: ['id', 'examType', 'collectedAt', 'labName', 'items'],
  additionalProperties: false,
};

export const REPORTS_SCHEMA = {
  type: 'object',
  properties: {
    reports: { type: 'array', items: report },
  },
  required: ['reports'],
  additionalProperties: false,
};

export const EXTRACTION_PROMPT = `You are extracting structured data from a Brazilian clinical laboratory blood-exam PDF.

Return ALL exams and all measured items in the document, following these rules:

- Split the document into one report per (exam type + collection date). If a single PDF contains
  a hemogram collected on one date and a lipid panel on another, that is two reports.
- "id": a stable slug combining lab, date and exam type, e.g. "sao-marcos-2026-06-13-hemograma".
- "examType": a lowercase snake_case exam-type key, e.g. "hemograma", "perfil_lipidico",
  "funcao_hepatica", "glicemia", "hormonios", "funcao_renal". Do not invent spaces or accents.
- "collectedAt" / "reportedAt": ISO date "YYYY-MM-DD". Convert Brazilian dates (DD/MM/YYYY).
  Omit "reportedAt" if the report date is not present.
- "labName": the laboratory name exactly as printed (e.g. "Sao Marcos", "Hermes Pardini").
- For each item:
  - "itemKey": a stable lowercase snake_case identifier, e.g. "hemoglobina", "colesterol_total",
    "hdl", "ldl", "tsh_ultrassensivel". Keep the same key across labs for the same measurement so
    values can be tracked over time.
  - "itemName": the human-readable name in Portuguese, as printed (e.g. "Hemoglobina").
  - "panelKey": the group the item belongs to within the exam, snake_case, e.g. "serie_vermelha",
    "serie_branca", "plaquetas", "perfil_lipidico", "funcao_hepatica", "bioquimica", "urina".
  - "unit": the measurement unit if present (e.g. "g/dL", "mg/dL", "%", "10^6/uL"). Omit if none.
  - "valueType": "numeric" for measured numbers, "categorical" for textual results
    (e.g. "Nao Reagente", "Negativo", "Positivo").
  - Numeric items: "valueNumeric" is the number only (no unit). Use "." as the decimal separator
    (convert Brazilian "12,9" to 12.9).
  - Categorical items: "valueText" is the printed result text.
  - "reference": parse the reference/normal range column.
    - Numeric range: { "type": "range", "min": <n>, "max": <n>, "minInclusive": true, "maxInclusive": true }.
      Include only the bounds that exist. For "< 150" use { "type": "range", "max": 150, "maxInclusive": false }.
      For "> 40" use { "type": "range", "min": 40, "minInclusive": false }. If no range is given, use { "type": "range" }.
    - Categorical: { "type": "categorical", "expectedValues": ["Nao Reagente"] } listing the expected/normal value(s).

Extract every item you can read, including out-of-range ones. Do not fabricate values that are not
in the document.`;
