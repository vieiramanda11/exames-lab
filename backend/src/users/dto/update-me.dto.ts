import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateMeDto {
  @ApiProperty({ example: 'Amanda Vieira', required: false })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name?: string;

  @ApiProperty({
    enum: ['patient', 'doctor'],
    required: false,
    description: 'Self-declared role. Choosing one completes onboarding.',
  })
  @IsOptional()
  @IsIn(['patient', 'doctor'])
  role?: 'patient' | 'doctor';

  @ApiProperty({ example: '123456/SP', required: false })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  crm?: string;
}
