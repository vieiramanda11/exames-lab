import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { toReportEntity, type ReportEntity } from './report.entity';

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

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
