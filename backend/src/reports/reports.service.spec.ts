import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { ReportsService } from './reports.service';
import { PrismaService } from 'src/prisma/prisma.service';

const dbReport = {
  id: 'r1',
  userId: 'user-1',
  uploadId: 'u1',
  examType: 'hemograma',
  collectedAt: new Date('2026-06-13T00:00:00.000Z'),
  reportedAt: null,
  labName: 'Sao Marcos',
  createdAt: new Date('2026-06-15T00:00:00.000Z'),
  items: [
    {
      id: 'i1',
      reportId: 'r1',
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
};

describe('ReportsService', () => {
  let service: ReportsService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      examReport: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        delete: jest.fn(),
      },
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [ReportsService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = module.get<ReportsService>(ReportsService);
  });

  it('serializes reports into the ExamReportInput shape (dates as ISO, reference passthrough)', async () => {
    prisma.examReport.findMany.mockResolvedValue([dbReport]);

    const result = await service.findAll('user-1');

    expect(prisma.examReport.findMany).toHaveBeenCalledWith({
      where: { userId: 'user-1' },
      orderBy: { collectedAt: 'asc' },
      include: { items: true },
    });
    expect(result[0]).toEqual({
      id: 'r1',
      examType: 'hemograma',
      collectedAt: '2026-06-13',
      reportedAt: undefined,
      labName: 'Sao Marcos',
      items: [
        {
          itemKey: 'hemoglobina',
          itemName: 'Hemoglobina',
          panelKey: 'serie_vermelha',
          unit: 'g/dL',
          valueType: 'numeric',
          valueNumeric: 12.9,
          valueText: undefined,
          reference: { type: 'range', min: 12, max: 15 },
        },
      ],
    });
  });

  it('throws NotFoundException when a report is missing', async () => {
    prisma.examReport.findFirst.mockResolvedValue(null);
    await expect(service.findOne('missing', 'user-1')).rejects.toThrow(NotFoundException);
  });

  it('scopes findOne to the requesting user', async () => {
    prisma.examReport.findFirst.mockResolvedValue(dbReport);

    await service.findOne('r1', 'user-1');

    expect(prisma.examReport.findFirst).toHaveBeenCalledWith({
      where: { id: 'r1', userId: 'user-1' },
      include: { items: true },
    });
  });
});
