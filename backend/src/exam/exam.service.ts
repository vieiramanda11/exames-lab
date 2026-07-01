import { Injectable } from '@nestjs/common';
import {
  BaseCrudService,
  CrudDelegate,
} from 'src/common/base/base-crud.service';
import { PrismaService } from 'src/prisma/prisma.service';
import { ExamEntity } from './entities/exam.entity';
import { CreateExamDto } from './dto/create-exam.dto';
import { UpdateExamDto } from './dto/update-exam.dto';

@Injectable()
export class ExamService extends BaseCrudService<ExamEntity> {
  constructor(private readonly prisma: PrismaService) {
    super(prisma.exam as unknown as CrudDelegate, 'Exam');
  }

  createExam(dto: CreateExamDto): Promise<ExamEntity> {
    return this.create({ name: dto.name, description: dto.description ?? '' });
  }

  updateExam(id: string, dto: UpdateExamDto): Promise<ExamEntity> {
    return this.update(id, { ...dto });
  }
}
