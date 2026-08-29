import { HeuristicExtractor } from './heuristic.extractor';
import type { ExamReportInput } from '../report.types';
import { deflateSync } from 'zlib';

type MockPdfData = {
  Pages: Array<{ Texts: Array<{ x: number; y: number; R: Array<{ T: string }> }> }>;
};

// Mock pdf2json so parseBuffer synchronously emits a synthetic positioned-text
// layout resembling a small hemogram — exercises row reconstruction + parsing
// without a real PDF.
let mockPdfData: MockPdfData;

jest.mock('pdf2json', () => {
  const t = (x: number, y: number, text: string) => ({
    x,
    y,
    R: [{ T: encodeURIComponent(text) }],
  });
  mockPdfData = {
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
          // Hermes narrative style with sub-analyte in RESULTADO
          t(1, 6, 'COLESTEROL TOTAL E FRAÇÕES'),
          t(1, 7, 'RESULTADO: COLESTEROL TOTAL : 145 mg/dL (%BFFAPPCLIENTE).'),
          t(1, 8, 'VALORES REFERENCIAIS DESEJÁVEIS:'),
          t(1, 9, 'PARA ADULTOS ACIMA 20 ANOS:'),
          t(1, 10, 'COLESTEROL TOTAL (COM OU SEM JEJUM): INFERIOR A 190 mg/dL'),
          // Hormone section with multiline references (adult line should win)
          t(1, 11, 'TSH ULTRA SENSÍVEL'),
          t(1, 12, 'RESULTADO: 2,42 microUI/mL'),
          t(1, 13, 'VALORES DE REFERÊNCIA:'),
          t(1, 14, 'CRIANÇAS : DE 1 A 23 MESES : DE 0,69 A 8,55 microUI/mL'),
          t(1, 15, 'ADULTOS : DE 0,48 A 5,60 microUI/mL'),
          t(1, 15.5, 'RESULTADOS ANTERIORES 29/02/24 10:18 19/06/23 08:46'),
          t(1, 16, 'TSH BASAL 4,33 2,97'),
          // Pancreatic enzymes should not fall into lipid profile.
          t(1, 17, 'AMILASE'),
          t(1, 18, 'RESULTADO: 94 U/L'),
          t(1, 19, 'VALOR DE REFERÊNCIA: DE 32 A 130 U/L'),
          t(1, 20, 'LIPASE'),
          t(1, 21, 'RESULTADO: 95 U/L'),
          t(1, 22, 'VALOR DE REFERÊNCIA: ADULTOS: INFERIOR OU IGUAL A 68 U/L'),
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
      parseBuffer: () => handlers['pdfParser_dataReady'](mockPdfData),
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
  const t = (x: number, y: number, text: string) => ({
    x,
    y,
    R: [{ T: encodeURIComponent(text) }],
  });

  beforeEach(() => {
    mockPdfData = {
      Pages: [
        {
          Texts: [
            t(1, 1, 'Sao Marcos'),
            t(1, 2, 'Coleta: 13/06/2026'),
            t(1, 3, 'Hemograma'),
            t(1, 4, 'Hemoglobina'),
            t(5, 4, '12,9'),
            t(8, 4, 'g/dL'),
            t(11, 4, '12,0'),
            t(13, 4, 'a'),
            t(14, 4, '15,0'),
            t(1, 5, 'Triglicerides'),
            t(5, 5, '90'),
            t(8, 5, 'mg/dL'),
            t(11, 5, '< 150'),
            t(1, 6, 'COLESTEROL TOTAL E FRAÇÕES'),
            t(1, 7, 'RESULTADO: COLESTEROL TOTAL : 145 mg/dL (%BFFAPPCLIENTE).'),
            t(1, 8, 'VALORES REFERENCIAIS DESEJÁVEIS:'),
            t(1, 9, 'PARA ADULTOS ACIMA 20 ANOS:'),
            t(1, 10, 'COLESTEROL TOTAL (COM OU SEM JEJUM): INFERIOR A 190 mg/dL'),
            t(1, 11, 'TSH ULTRA SENSÍVEL'),
            t(1, 12, 'RESULTADO: 2,42 microUI/mL'),
            t(1, 13, 'VALORES DE REFERÊNCIA:'),
            t(1, 14, 'CRIANÇAS : DE 1 A 23 MESES : DE 0,69 A 8,55 microUI/mL'),
            t(1, 15, 'ADULTOS : DE 0,48 A 5,60 microUI/mL'),
            t(1, 15.5, 'RESULTADOS ANTERIORES 29/02/24 10:18 19/06/23 08:46'),
            t(1, 16, 'TSH BASAL 4,33 2,97'),
            t(1, 17, 'AMILASE'),
            t(1, 18, 'RESULTADO: 94 U/L'),
            t(1, 19, 'VALOR DE REFERÊNCIA: DE 32 A 130 U/L'),
            t(1, 20, 'LIPASE'),
            t(1, 21, 'RESULTADO: 95 U/L'),
            t(1, 22, 'VALOR DE REFERÊNCIA: ADULTOS: INFERIOR OU IGUAL A 68 U/L'),
          ],
        },
      ],
    };
  });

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

    const lipidReport = reports.find((r) => r.examType === 'perfil_lipidico');
    const colesterolTotal = lipidReport?.items.find((i) => i.itemKey === 'colesterol_total');
    expect(colesterolTotal).toMatchObject({
      valueType: 'numeric',
      valueNumeric: 145,
      unit: 'mg/dL',
      reference: { type: 'range', max: 190, maxInclusive: false },
    });
    expect(lipidReport?.items.some((i) => i.itemKey === 'colesterol_total_e_fracoes')).toBe(false);

    const hormoneReport = reports.find((r) => r.examType === 'hormonios');
    const tsh = hormoneReport?.items.find((i) => i.itemKey === 'tsh_ultra_sensivel');
    expect(tsh).toMatchObject({
      valueType: 'numeric',
      valueNumeric: 2.42,
      unit: 'microUI/mL',
      reference: {
        type: 'range',
        min: 0.48,
        max: 5.6,
        minInclusive: true,
        maxInclusive: true,
      },
    });

    expect(hormoneReport?.items.some((i) => i.itemKey.includes('_historico_'))).toBe(false);

    const enzimasReport = reports.find((r) => r.examType === 'enzimas_pancreaticas');
    const amilase = enzimasReport?.items.find((i) => i.itemKey === 'amilase');
    const lipase = enzimasReport?.items.find((i) => i.itemKey === 'lipase');
    expect(amilase).toMatchObject({
      valueType: 'numeric',
      valueNumeric: 94,
      unit: 'U/L',
      panelKey: 'enzimas_pancreaticas',
      reference: {
        type: 'range',
        min: 32,
        max: 130,
        minInclusive: true,
        maxInclusive: true,
      },
    });
    expect(lipase).toMatchObject({
      valueType: 'numeric',
      valueNumeric: 95,
      unit: 'U/L',
      panelKey: 'enzimas_pancreaticas',
      reference: {
        type: 'range',
        max: 68,
        maxInclusive: true,
      },
    });
  });

  it('parses Sao Marcos style where title and method share the same line and uses cadastro date', async () => {
    mockPdfData = {
      Pages: [
        {
          Texts: [
            t(1, 1, 'Sao Marcos Medicina e Saude Diagnostica S/A'),
            t(1, 2, 'Data Nasc......: 23/09/1963'),
            t(1, 3, 'Cadastro: 04/06/2022 as 11:02 Emissao.: 08/06/2022 as 16:30'),
            t(1, 4, 'TRANSAMINASE GLUTAMICO - PIRUVICA (ALT) Metodo: Enzimatico Material: Soro'),
            t(1, 5, 'Valor(es) de referencia :'),
            t(1, 6, 'Resultado: 16 U/L 10 a 49 U/L'),
          ],
        },
      ],
    };

    const extractor = new HeuristicExtractor();
    const { reports } = await extractor.extract(file);
    const report = reports[0];

    expect(report.collectedAt).toBe('2022-06-04');
    expect(report.reportedAt).toBe('2022-06-08');

    const alt = report.items.find((i) => i.itemKey.includes('transaminase_glutamico_piruvica'));
    expect(alt).toMatchObject({
      valueType: 'numeric',
      valueNumeric: 16,
      unit: 'U/L',
    });
  });

  it('recovers hemogram references when they are listed in separate reference lines', async () => {
    mockPdfData = {
      Pages: [
        {
          Texts: [
            t(1, 1, 'Sao Marcos'),
            t(1, 2, 'Coleta: 02/02/2021'),
            t(1, 3, 'Hemograma'),
            t(1, 4, 'Hemacias 3,76 milhoes/mm3'),
            t(1, 5, 'Hemoglobina 11,9 g/dL'),
            t(1, 6, 'Hematocrito 35 %'),
            t(1, 7, 'VALORES DE REFERENCIA'),
            t(1, 8, 'Hemacias: 4,0 a 5,2 milhoes/mm3'),
            t(1, 9, 'Hemoglobina: 12,0 a 16,0 g/dL'),
            t(1, 10, 'Hematocrito: 36 a 46 %'),
          ],
        },
      ],
    };

    const extractor = new HeuristicExtractor();
    const { reports } = await extractor.extract(file);
    const report = reports.find((r) => r.examType === 'hemograma') ?? reports[0];

    const hemacias = report.items.find((i) => i.itemKey === 'hemacias');
    const hemoglobina = report.items.find((i) => i.itemKey === 'hemoglobina');
    const hematocrito = report.items.find((i) => i.itemKey === 'hematocrito');

    expect(hemacias).toMatchObject({
      valueType: 'numeric',
      valueNumeric: 3.76,
      reference: {
        type: 'range',
        min: 4,
        max: 5.2,
        minInclusive: true,
        maxInclusive: true,
      },
    });

    expect(hemoglobina).toMatchObject({
      valueType: 'numeric',
      valueNumeric: 11.9,
      reference: {
        type: 'range',
        min: 12,
        max: 16,
        minInclusive: true,
        maxInclusive: true,
      },
    });

    expect(hematocrito).toMatchObject({
      valueType: 'numeric',
      valueNumeric: 35,
      reference: {
        type: 'range',
        min: 36,
        max: 46,
        minInclusive: true,
        maxInclusive: true,
      },
    });
  });

  it('accepts cytology report with categorical findings', async () => {
    mockPdfData = {
      Pages: [
        {
          Texts: [
            t(1, 1, 'LABORATORIO SALOME'),
            t(1, 2, 'Admissao: 03/06/2022 Emissao do Laudo: 08/06/2022'),
            t(1, 3, 'Citologia cervico-vaginal'),
            t(1, 4, 'T.Schiller: negativo'),
            t(1, 5, 'Agentes especificos: Ausentes'),
            t(1, 6, 'Conclusao: Negativo para lesao intraepitelial ou malignidade'),
          ],
        },
      ],
    };

    const extractor = new HeuristicExtractor();
    const { reports } = await extractor.extract(file);
    const report = reports[0];

    expect(report.examType).toBe('citologia');
    expect(report.collectedAt).toBe('2022-06-03');
    expect(report.items.length).toBeGreaterThan(0);
    expect(report.items.some((i) => i.valueType === 'categorical')).toBe(true);
  });

  it('falls back to Flate stream extraction when pdf2json returns no text', async () => {
    mockPdfData = {
      Pages: [{ Texts: [] }],
    };

    const streamText = [
      'BT',
      '(Sao Marcos Medicina e Saude Diagnostica S/A) Tj',
      '(Cadastro: 04/06/2022 as 11:02 Emissao.: 08/06/2022 as 16:30) Tj',
      '(TRANSAMINASE GLUTAMICO - PIRUVICA \(ALT\)) Tj',
      '(Resultado: 16 U/L 10 a 49 U/L) Tj',
      'ET',
    ].join('\n');

    const compressed = deflateSync(Buffer.from(streamText, 'latin1'));
    const pdfBuffer = Buffer.concat([
      Buffer.from('%PDF-1.4\n1 0 obj\n<< /Length 0 /Filter /FlateDecode >>\nstream\n', 'latin1'),
      compressed,
      Buffer.from('\nendstream\nendobj\ntrailer\n<<>>\n%%EOF', 'latin1'),
    ]);

    const localFile = {
      ...file,
      buffer: pdfBuffer,
    } as Express.Multer.File;

    const extractor = new HeuristicExtractor();
    const { reports } = await extractor.extract(localFile);
    expect(reports.length).toBeGreaterThan(0);

    const first = reports[0];
    expect(first.collectedAt).toBe('2022-06-04');
    expect(first.items.length).toBeGreaterThan(0);
  });

  it('salvages items from loose lines when strict parsing cannot classify sections', async () => {
    mockPdfData = {
      Pages: [
        {
          Texts: [
            t(1, 1, 'Sao Marcos Medicina e Saude Diagnostica S/A'),
            t(1, 1.5, 'Rua Para de Minas, no 1035, complemento no 1059'),
            t(1, 2, 'Cadastro: 04/06/2022 as 11:02 Emissao.: 08/06/2022 as 16:30'),
            t(1, 3, 'TRANSAMINASE GLUTAMICO - PIRUVICA (ALT) Metodo: Enzimatico Material: Soro'),
            t(1, 4, 'Resultado: 16 U/L 10 a 49 U/L'),
            t(1, 5, 'COLESTEROL TOTAL : 247 mg/dL'),
          ],
        },
      ],
    };

    const extractor = new HeuristicExtractor();
    const { reports } = await extractor.extract(file);

    expect(reports.length).toBeGreaterThan(0);
    const allItems = reports.flatMap((r) => r.items);
    expect(allItems.some((i) => i.itemKey.includes('transaminase_glutamico_piruvica'))).toBe(true);
    expect(allItems.some((i) => i.itemKey === 'colesterol_total')).toBe(true);
    expect(allItems.some((i) => i.itemKey.includes('rua_para_de_minas'))).toBe(false);
  });
});
