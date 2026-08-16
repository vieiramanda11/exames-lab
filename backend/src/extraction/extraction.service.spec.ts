import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from 'src/prisma/prisma.service';
import { ExtractionService } from './extraction.service';
import { AiExtractor } from './extractors/ai.extractor';
import { HeuristicExtractor } from './heuristic/heuristic.extractor';

jest.mock('fs/promises', () => ({
  mkdir: jest.fn().mockResolvedValue(undefined),
  writeFile: jest.fn().mockResolvedValue(undefined),
}));

const file = {
  originalname: 'exam.pdf',
  mimetype: 'application/pdf',
  size: 1234,
  buffer: Buffer.from('%PDF-1.4 fake'),
} as Express.Multer.File;

const extracted = {
  reports: [
    {
      id: 'sao-marcos-2026-06-13-hemograma',
      examType: 'hemograma',
      collectedAt: '2026-06-13',
      labName: 'Sao Marcos',
      items: [
        {
          itemKey: 'hemoglobina',
          itemName: 'Hemoglobina',
          panelKey: 'serie_vermelha',
          unit: 'g/dL',
          valueType: 'numeric',
          valueNumeric: 12.9,
          reference: { type: 'range', min: 12, max: 15 },
        },
      ],
    },
  ],
};

describe('ExtractionService', () => {
  let service: ExtractionService;
  let prisma: any;
  let ai: { strategy: string; extract: jest.Mock };
  let heuristic: { strategy: string; extract: jest.Mock };

  beforeEach(async () => {
    prisma = {
      upload: {
        create: jest.fn().mockResolvedValue({ id: 'u1' }),
        update: jest.fn().mockResolvedValue({ id: 'u1' }),
      },
      examReport: {
        create: jest.fn().mockResolvedValue({
          id: 'r1',
          examType: 'hemograma',
          collectedAt: new Date('2026-06-13T00:00:00.000Z'),
          reportedAt: null,
          labName: 'Sao Marcos',
          items: [
            {
              itemKey: 'hemoglobina',
              itemName: 'Hemoglobina',
              panelKey: 'serie_vermelha',
              unit: 'g/dL',
              valueType: 'numeric',
              valueNumeric: 12.9,
              valueText: null,
              reference: { type: 'range', min: 12, max: 15 },
            },
          ],
        }),
      },
    };
    prisma.$transaction = jest.fn((cb: any) => cb(prisma));
    ai = { strategy: 'ai', extract: jest.fn().mockResolvedValue(extracted) };
    heuristic = {
      strategy: 'heuristic',
      extract: jest.fn().mockResolvedValue(extracted),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ExtractionService,
        { provide: PrismaService, useValue: prisma },
        { provide: AiExtractor, useValue: ai },
        { provide: HeuristicExtractor, useValue: heuristic },
      ],
    }).compile();
    service = module.get<ExtractionService>(ExtractionService);
  });

  it('uses the AI extractor and records the strategy on the upload', async () => {
    const result = await service.processPdf(file, 'ai', 'user-1');

    expect(ai.extract).toHaveBeenCalledTimes(1);
    expect(heuristic.extract).not.toHaveBeenCalled();
    expect(prisma.upload.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ strategy: 'ai', userId: 'user-1' }),
      }),
    );
    expect(prisma.upload.update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: { status: 'done' },
    });
    expect(result[0].examType).toBe('hemograma');
  });

  it('uses the heuristic extractor when selected', async () => {
    await service.processPdf(file, 'heuristic', 'user-1');
    expect(heuristic.extract).toHaveBeenCalledTimes(1);
    expect(ai.extract).not.toHaveBeenCalled();
  });

  it('marks the upload failed and rethrows when extraction errors', async () => {
    ai.extract.mockRejectedValue(new Error('model down'));

    await expect(service.processPdf(file, 'ai', 'user-1')).rejects.toThrow('model down');
    expect(prisma.upload.update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: { status: 'failed', error: 'model down' },
    });
  });
});
