import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CreateExamDto {
  @ApiProperty({ description: 'Exam display name', example: 'Hemograma' })
  @IsNotEmpty()
  @IsString()
  name: string;

  @ApiProperty({
    description: 'Short description of the exam',
    example: 'Complete blood count.',
    required: false,
  })
  @IsOptional()
  @IsString()
  description?: string;
}
