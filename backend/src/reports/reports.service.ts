import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import {
    toReportEntity,
    toSharedReportEntity,
    type ReportEntity,
    type SharedReportEntity,
} from './report.entity';

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async findShared(viewerId: string): Promise<SharedReportEntity[]> {
    const accesses = await this.prisma.examAccess.findMany({
      where: { viewerId },
      select: { ownerId: true },
    });

    const ownerIds = accesses.map((access) => access.ownerId);
    if (ownerIds.length === 0) return [];

    const reports = await this.prisma.examReport.findMany({
      where: { userId: { in: ownerIds } },
      orderBy: { collectedAt: 'asc' },
      include: { items: true, user: true },
    });

    return reports.map(toSharedReportEntity);
  }

  async findSharedByOwner(ownerId: string, viewerId: string): Promise<SharedReportEntity[]> {
    const access = await this.prisma.examAccess.findUnique({
      where: {
        ownerId_viewerId: {
          ownerId,
          viewerId,
        },
      },
    });

    if (!access) {
      throw new NotFoundException('Shared reports not found.');
    }

    const reports = await this.prisma.examReport.findMany({
      where: { userId: ownerId },
      orderBy: { collectedAt: 'asc' },
      include: { items: true, user: true },
    });

    return reports.map(toSharedReportEntity);
  }

  async findAll(userId: string): Promise<ReportEntity[]> {
    const reports = await this.prisma.examReport.findMany({
      where: { userId },
      orderBy: { collectedAt: 'asc' },
      include: { items: true },
    });
    return reports.map(toReportEntity);
  }

  async findOne(id: string, userId: string): Promise<ReportEntity> {
    const report = await this.prisma.examReport.findFirst({
      where: { id, userId },
      include: { items: true },
    });
    if (!report) throw new NotFoundException('Report not found.');
    return toReportEntity(report);
  }

  async remove(id: string, userId: string): Promise<ReportEntity> {
    const report = await this.prisma.examReport.findFirst({
      where: { id, userId },
      include: { items: true },
    });
    if (!report) throw new NotFoundException('Report not found.');
    await this.prisma.examReport.delete({ where: { id: report.id } });
    return toReportEntity(report);
  }
}
