import { ApiProperty } from '@nestjs/swagger';
import { Exam } from '@generated/prisma/client';

export class ExamEntity implements Exam {
  @ApiProperty({ description: 'Exam ID', example: '0962efbb-d7c4-47df-b4e0-7ef559b594d3', type: 'string' })
  id: string;

  @ApiProperty({ description: 'Exam display name', example: 'Hemograma', type: 'string' })
  name: string;

  @ApiProperty({ description: 'Exam description', example: 'Complete blood count.', type: 'string' })
  description: string;

  @ApiProperty({ description: 'Creation date', example: '2026-07-01T00:00:00.000Z', type: 'string' })
  createdAt: Date;

  @ApiProperty({ description: 'Last update date', example: '2026-07-01T00:00:00.000Z', type: 'string' })
  updatedAt: Date;
}
