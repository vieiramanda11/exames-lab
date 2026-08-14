export type ExtractorStrategy = 'ai' | 'heuristic';

export interface RawExtraction {
  reports: unknown[];
}

/** A strategy for turning a PDF into the raw { reports: [...] } shape. */
export interface PdfExtractor {
  readonly strategy: ExtractorStrategy;
  extract(file: Express.Multer.File): Promise<RawExtraction>;
}

export function isExtractorStrategy(value: unknown): value is ExtractorStrategy {
  return value === 'ai' || value === 'heuristic';
}
