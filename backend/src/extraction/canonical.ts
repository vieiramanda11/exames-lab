import type { ExamReportInput } from './report.types';

// Same analyte, different names across labs -> one canonical itemKey so trends
// line up in the dashboard (e.g. Hermes "hemacias" == Sao Marcos "eritrocitos").
const CANONICAL: Record<string, string> = {
  hemacias: 'eritrocitos',
  leucocitos_global: 'leucocitos',
  neutrofilos_segmentados: 'neutrofilos',
  contagem_de_plaquetas: 'plaquetas',
  // lipids: "<x>_colesterol" (Sao Marcos) -> "colesterol_<x>" (Hermes)
  hdl_colesterol: 'colesterol_hdl',
  ldl_colesterol: 'colesterol_ldl',
  vldl_colesterol: 'colesterol_vldl',
  nao_hdl_colesterol: 'colesterol_nao_hdl',
  nao_hdl: 'colesterol_nao_hdl',
  // liver enzymes
  transaminase_piruvica: 'tgp',
  transaminase_pir_vica: 'tgp',
  transaminase_oxalacetica: 'tgo',
  transaminase: 'tgo',
  gama_glutamil: 'gama_gt',
  gama_glutamil_transferase: 'gama_gt',
};

export function canonicalItemKey(key: string): string {
  return CANONICAL[key] ?? key;
}

/**
 * Convert "millions" units (e.g. eritrocitos "4,24 10^6/µL") to an absolute
 * count "/µL" so they line up with labs that report the raw count (/mm³ == /µL).
 */
function normalizeMillions(item: ExamReportInput['items'][number]): void {
  if (item.valueType !== 'numeric') return;
  if (!/10\^?6|milho/i.test(item.unit ?? '')) return;
  item.valueNumeric *= 1e6;
  item.unit = '/µL';
  if (item.reference.type === 'range') {
    if (typeof item.reference.min === 'number') item.reference.min *= 1e6;
    if (typeof item.reference.max === 'number') item.reference.max *= 1e6;
  }
}

/** Rewrite item keys to their canonical form, normalize units, dedupe within each report. */
export function canonicalizeReports(reports: ExamReportInput[]): ExamReportInput[] {
  for (const report of reports) {
    const seen = new Set<string>();
    report.items = report.items.filter((item) => {
      item.itemKey = canonicalItemKey(item.itemKey);
      normalizeMillions(item);
      if (seen.has(item.itemKey)) return false;
      seen.add(item.itemKey);
      return true;
    });
  }
  return reports;
}
