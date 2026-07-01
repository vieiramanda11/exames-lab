import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ExamService } from './exam.service';
import { CreateExamDto } from './dto/create-exam.dto';
import { UpdateExamDto } from './dto/update-exam.dto';
import { ExamEntity } from './entities/exam.entity';

@ApiTags('Exams')
@Controller('exams')
export class ExamController {
  constructor(private readonly examService: ExamService) {}

  @Post()
  @ApiOperation({
    summary: 'CREATE EXAM',
    description: 'Creates an exam record.',
  })
  @ApiResponse({ status: 201, description: 'Exam created', type: ExamEntity })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 500, description: 'Server error' })
  create(@Body() dto: CreateExamDto) {
    return this.examService.createExam(dto);
  }

  @Get()
  @ApiOperation({
    summary: 'LIST EXAMS',
    description: 'Returns all exams.',
  })
  @ApiResponse({ status: 200, description: 'Ok', type: ExamEntity, isArray: true })
  @ApiResponse({ status: 500, description: 'Server error' })
  findAll() {
    return this.examService.findAll();
  }

  @Get(':id')
  @ApiOperation({
    summary: 'GET EXAM BY ID',
    description: 'Returns a single exam.',
  })
  @ApiResponse({ status: 200, description: 'Ok', type: ExamEntity })
  @ApiResponse({ status: 404, description: 'Exam not found' })
  @ApiResponse({ status: 500, description: 'Server error' })
  findOne(@Param('id') id: string) {
    return this.examService.findOne(id);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'UPDATE EXAM',
    description: "Updates an exam's name or description.",
  })
  @ApiResponse({ status: 200, description: 'Ok', type: ExamEntity })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 404, description: 'Exam not found' })
  @ApiResponse({ status: 500, description: 'Server error' })
  update(@Param('id') id: string, @Body() dto: UpdateExamDto) {
    return this.examService.updateExam(id, dto);
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'DELETE EXAM',
    description: 'Permanently deletes an exam.',
  })
  @ApiOkResponse({ description: 'Exam deleted', type: ExamEntity })
  @ApiResponse({ status: 404, description: 'Exam not found' })
  @ApiResponse({ status: 500, description: 'Server error' })
  remove(@Param('id') id: string) {
    return this.examService.remove(id);
  }
}
