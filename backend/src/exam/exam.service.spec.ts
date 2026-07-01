import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { ExamService } from './exam.service';
import { PrismaService } from 'src/prisma/prisma.service';

describe('ExamService', () => {
  let service: ExamService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      exam: {
        findFirst: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [ExamService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = module.get<ExamService>(ExamService);
  });

  describe('createExam', () => {
    it('creates an exam with a defaulted description', async () => {
      prisma.exam.create.mockResolvedValue({ id: 'e1', name: 'Hemograma' });

      const result = await service.createExam({ name: 'Hemograma' });

      expect(prisma.exam.create).toHaveBeenCalledWith({
        data: { name: 'Hemograma', description: '' },
      });
      expect(result).toEqual({ id: 'e1', name: 'Hemograma' });
    });
  });

  describe('findAll', () => {
    it('returns exams ordered by creation date', async () => {
      prisma.exam.findMany.mockResolvedValue([{ id: 'e1' }]);

      const result = await service.findAll();

      expect(prisma.exam.findMany).toHaveBeenCalledWith({
        orderBy: { createdAt: 'desc' },
      });
      expect(result).toEqual([{ id: 'e1' }]);
    });
  });

  describe('findOne', () => {
    it('throws NotFoundException when the exam does not exist', async () => {
      prisma.exam.findFirst.mockResolvedValue(null);

      await expect(service.findOne('missing')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
