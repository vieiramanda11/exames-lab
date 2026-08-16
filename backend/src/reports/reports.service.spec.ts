import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from 'src/prisma/prisma.service';
import { ReportsService } from './reports.service';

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
      examAccess: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
      },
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

  it('returns no shared reports when user has no access grants', async () => {
    prisma.examAccess.findMany.mockResolvedValue([]);

    const result = await service.findShared('viewer-1');

    expect(prisma.examAccess.findMany).toHaveBeenCalledWith({
      where: { viewerId: 'viewer-1' },
      select: { ownerId: true },
    });
    expect(result).toEqual([]);
  });

  it('returns shared reports for granted owners', async () => {
    prisma.examAccess.findMany.mockResolvedValue([{ ownerId: 'owner-1' }]);
    prisma.examReport.findMany.mockResolvedValue([
      {
        ...dbReport,
        user: {
          id: 'owner-1',
          auth0Id: 'auth0|owner',
          email: 'owner@example.com',
          name: 'Owner',
          image: null,
          role: 'patient',
          crm: null,
          onboardedAt: null,
          createdAt: new Date('2026-06-01T00:00:00.000Z'),
          updatedAt: new Date('2026-06-01T00:00:00.000Z'),
        },
      },
    ]);

    const result = await service.findShared('viewer-1');

    expect(prisma.examReport.findMany).toHaveBeenCalledWith({
      where: { userId: { in: ['owner-1'] } },
      orderBy: { collectedAt: 'asc' },
      include: { items: true, user: true },
    });
    expect(result[0].owner.id).toBe('owner-1');
  });

  it('throws when requesting shared reports for non-granted owner', async () => {
    prisma.examAccess.findUnique.mockResolvedValue(null);

    await expect(service.findSharedByOwner('owner-1', 'viewer-1')).rejects.toThrow(NotFoundException);
  });

  it('returns shared reports for a specific granted owner', async () => {
    prisma.examAccess.findUnique.mockResolvedValue({
      id: 'a1',
      ownerId: 'owner-1',
      viewerId: 'viewer-1',
      inviteId: null,
      createdAt: new Date('2026-06-02T00:00:00.000Z'),
    });
    prisma.examReport.findMany.mockResolvedValue([
      {
        ...dbReport,
        userId: 'owner-1',
        user: {
          id: 'owner-1',
          auth0Id: 'auth0|owner',
          email: 'owner@example.com',
          name: 'Owner',
          image: null,
          role: 'patient',
          crm: null,
          onboardedAt: null,
          createdAt: new Date('2026-06-01T00:00:00.000Z'),
          updatedAt: new Date('2026-06-01T00:00:00.000Z'),
        },
      },
    ]);

    const result = await service.findSharedByOwner('owner-1', 'viewer-1');

    expect(prisma.examAccess.findUnique).toHaveBeenCalledWith({
      where: {
        ownerId_viewerId: {
          ownerId: 'owner-1',
          viewerId: 'viewer-1',
        },
      },
    });
    expect(result).toHaveLength(1);
    expect(result[0].owner.email).toBe('owner@example.com');
  });
});
