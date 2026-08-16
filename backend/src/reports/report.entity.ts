import type { ExamItem, ExamReport, User } from '@generated/prisma/client';
import { ApiProperty } from '@nestjs/swagger';
import type { Reference } from '../extraction/report.types';

type ReportWithItems = ExamReport & { items: ExamItem[] };
type ReportWithItemsAndUser = ExamReport & { items: ExamItem[]; user: User };

export class ExamItemEntity {
  @ApiProperty({ example: 'hemoglobina' })
  itemKey: string;

  @ApiProperty({ example: 'Hemoglobina' })
  itemName: string;

  @ApiProperty({ example: 'serie_vermelha' })
  panelKey: string;

  @ApiProperty({ example: 'g/dL', required: false })
  unit?: string;

  @ApiProperty({ enum: ['numeric', 'categorical'], example: 'numeric' })
  valueType: 'numeric' | 'categorical';

  @ApiProperty({ example: 12.9, required: false })
  valueNumeric?: number;

  @ApiProperty({ example: 'Nao Reagente', required: false })
  valueText?: string;

  @ApiProperty({
    description: 'Numeric range or categorical reference',
    example: { type: 'range', min: 12, max: 15, minInclusive: true, maxInclusive: true },
  })
  reference: Reference;
}

export class ReportEntity {
  @ApiProperty({ example: '0962efbb-d7c4-47df-b4e0-7ef559b594d3' })
  id: string;

  @ApiProperty({ example: 'hemograma' })
  examType: string;

  @ApiProperty({ example: '2026-06-13' })
  collectedAt: string;

  @ApiProperty({ example: '2026-06-15', required: false })
  reportedAt?: string;

  @ApiProperty({ example: 'Sao Marcos' })
  labName: string;

  @ApiProperty({ type: ExamItemEntity, isArray: true })
  items: ExamItemEntity[];
}

export class ReportOwnerEntity {
  @ApiProperty({ example: '0962efbb-d7c4-47df-b4e0-7ef559b594d3' })
  id: string;

  @ApiProperty({ example: 'amanda@example.com' })
  email: string;

  @ApiProperty({ example: 'Amanda Vieira' })
  name: string;
}

export class SharedReportEntity extends ReportEntity {
  @ApiProperty({ type: ReportOwnerEntity })
  owner: ReportOwnerEntity;
}

const isoDate = (date: Date): string => date.toISOString().slice(0, 10);

/** Serialize a Prisma report (+items) into the ExamReportInput shape the frontend expects. */
export function toReportEntity(report: ReportWithItems): ReportEntity {
  return {
    id: report.id,
    examType: report.examType,
    collectedAt: isoDate(report.collectedAt),
    reportedAt: report.reportedAt ? isoDate(report.reportedAt) : undefined,
    labName: report.labName,
    items: report.items.map((item) => ({
      itemKey: item.itemKey,
      itemName: item.itemName,
      panelKey: item.panelKey,
      unit: item.unit ?? undefined,
      valueType: item.valueType,
      valueNumeric: item.valueNumeric ?? undefined,
      valueText: item.valueText ?? undefined,
      reference: item.reference as unknown as Reference,
    })),
  };
}

export function toSharedReportEntity(report: ReportWithItemsAndUser): SharedReportEntity {
  return {
    ...toReportEntity(report),
    owner: {
      id: report.user.id,
      email: report.user.email,
      name: report.user.name,
    },
  };
}
