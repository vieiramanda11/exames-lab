import { HeuristicExtractor } from './heuristic.extractor';
import type { ExamReportInput } from '../report.types';

// Mock pdf2json so parseBuffer synchronously emits a synthetic positioned-text
// layout resembling a small hemogram — exercises row reconstruction + parsing
// without a real PDF.
jest.mock('pdf2json', () => {
  const t = (x: number, y: number, text: string) => ({
    x,
    y,
    R: [{ T: encodeURIComponent(text) }],
  });
  const DATA = {
    Pages: [
      {
        Texts: [
          t(1, 1, 'Sao Marcos'),
          t(1, 2, 'Coleta: 13/06/2026'),
          t(1, 3, 'Hemograma'),
          // Hemoglobina | 12,9 | g/dL | 12,0 a 15,0
          t(1, 4, 'Hemoglobina'),
          t(5, 4, '12,9'),
          t(8, 4, 'g/dL'),
          t(11, 4, '12,0'),
          t(13, 4, 'a'),
          t(14, 4, '15,0'),
          // Triglicerides | 90 | mg/dL | < 150
          t(1, 5, 'Triglicerides'),
          t(5, 5, '90'),
          t(8, 5, 'mg/dL'),
          t(11, 5, '< 150'),
        ],
      },
    ],
  };
  return jest.fn().mockImplementation(() => {
    const handlers: Record<string, (arg: unknown) => void> = {};
    return {
      on: (evt: string, cb: (arg: unknown) => void) => {
        handlers[evt] = cb;
      },
      parseBuffer: () => handlers['pdfParser_dataReady'](DATA),
    };
  });
});

const file = {
  originalname: 'exam.pdf',
  mimetype: 'application/pdf',
  size: 100,
  buffer: Buffer.from('%PDF fake'),
} as Express.Multer.File;

describe('HeuristicExtractor (integration, mocked pdf2json)', () => {
  it('parses positioned text into a valid report', async () => {
    const extractor = new HeuristicExtractor();
    const { reports } = await extractor.extract(file);
    const report = (reports as ExamReportInput[])[0];

    expect(report.examType).toBe('hemograma');
    expect(report.labName).toBe('Sao Marcos');
    expect(report.collectedAt).toBe('2026-06-13');

    const hb = report.items.find((i) => i.itemKey === 'hemoglobina');
    expect(hb).toMatchObject({
      itemName: 'Hemoglobina',
      unit: 'g/dL',
      valueType: 'numeric',
      valueNumeric: 12.9,
      reference: { type: 'range', min: 12, max: 15, minInclusive: true, maxInclusive: true },
    });

    const tg = report.items.find((i) => i.itemKey === 'triglicerides');
    expect(tg).toMatchObject({
      valueType: 'numeric',
      valueNumeric: 90,
      unit: 'mg/dL',
      reference: { type: 'range', max: 150, maxInclusive: false },
    });
  });
});
