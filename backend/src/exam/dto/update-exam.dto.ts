import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class UpdateExamDto {
  @ApiProperty({ description: 'New exam display name', example: 'Hemograma completo', required: false })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiProperty({ description: 'New exam description', example: 'Updated description.', required: false })
  @IsOptional()
  @IsString()
  description?: string;
}
