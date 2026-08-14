import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { mkdir, writeFile } from 'fs/promises';
import { join, resolve } from 'path';
import { PrismaService } from 'src/prisma/prisma.service';
import { AiExtractor } from './extractors/ai.extractor';
import { HeuristicExtractor } from './heuristic/heuristic.extractor';
import type { ExtractorStrategy } from './extractors/pdf-extractor.interface';
import { parseExtractedReports } from './report-validation';
import { canonicalizeReports } from './canonical';
import type { ExamReportInput } from './report.types';
import { toReportEntity, type ReportEntity } from '../reports/report.entity';

@Injectable()
export class ExtractionService {
  private readonly logger = new Logger(ExtractionService.name);
  private readonly uploadsDir = resolve(process.env.UPLOADS_DIR || './uploads');

  constructor(
    private readonly prisma: PrismaService,
    private readonly aiExtractor: AiExtractor,
    private readonly heuristicExtractor: HeuristicExtractor,
  ) {}

  /**
   * Persist the uploaded PDF, extract its reports with the chosen strategy,
   * validate, and store them. Returns the created reports in ExamReportInput shape.
   */
  async processPdf(
    file: Express.Multer.File,
    strategy: ExtractorStrategy,
    userId: string,
  ): Promise<ReportEntity[]> {
    const storedPath = await this.storeFile(file);

    const upload = await this.prisma.upload.create({
      data: {
        userId,
        originalName: file.originalname,
        storedPath,
        mimeType: file.mimetype,
        sizeBytes: file.size,
        status: 'processing',
        strategy,
      },
    });

    try {
      const extractor =
        strategy === 'heuristic' ? this.heuristicExtractor : this.aiExtractor;
      const raw = await extractor.extract(file);

      const reports = canonicalizeReports(parseExtractedReports(raw));
      const created = await this.persistReports(upload.id, userId, reports);

      await this.prisma.upload.update({
        where: { id: upload.id },
        data: { status: 'done' },
      });

      return created;
    } catch (err) {
      const message = (err as Error).message ?? 'Unknown extraction error';
      this.logger.error(`Extraction failed for ${upload.id}: ${message}`);
      await this.prisma.upload.update({
        where: { id: upload.id },
        data: { status: 'failed', error: message.slice(0, 500) },
      });
      throw err;
    }
  }

  private async storeFile(file: Express.Multer.File): Promise<string> {
    await mkdir(this.uploadsDir, { recursive: true });
    const filename = `${randomUUID()}.pdf`;
    const fullPath = join(this.uploadsDir, filename);
    await writeFile(fullPath, file.buffer);
    return fullPath;
  }

  private async persistReports(
    uploadId: string,
    userId: string,
    reports: ExamReportInput[],
  ): Promise<ReportEntity[]> {
    return this.prisma.$transaction(async (tx) => {
      const results: ReportEntity[] = [];
      for (const report of reports) {
        const created = await tx.examReport.create({
          data: {
            uploadId,
            userId,
            examType: report.examType,
            collectedAt: new Date(report.collectedAt),
            reportedAt: report.reportedAt ? new Date(report.reportedAt) : null,
            labName: report.labName,
            items: {
              create: report.items.map((item) => ({
                itemKey: item.itemKey,
                itemName: item.itemName,
                panelKey: item.panelKey,
                unit: item.unit ?? null,
                valueType: item.valueType,
                valueNumeric:
                  item.valueType === 'numeric' ? item.valueNumeric : null,
                valueText:
                  item.valueType === 'categorical' ? item.valueText : null,
                reference: item.reference,
              })),
            },
          },
          include: { items: true },
        });
        results.push(toReportEntity(created));
      }
      return results;
    });
  }
}
