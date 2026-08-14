import {
  BadRequestException,
  Body,
  Controller,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiConsumes,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Auth } from 'src/auth/decorators/auth.decorator';
import { GetUser } from 'src/auth/decorators/get-user.decorator';
import { ExtractionService } from './extraction.service';
import {
  isExtractorStrategy,
  type ExtractorStrategy,
} from './extractors/pdf-extractor.interface';
import { ReportEntity } from '../reports/report.entity';

const MAX_PDF_BYTES = 32 * 1024 * 1024; // 32MB — Anthropic document limit

function resolveStrategy(raw?: string): ExtractorStrategy {
  if (isExtractorStrategy(raw)) return raw;
  const fallback = process.env.DEFAULT_EXTRACTOR;
  return fallback === 'heuristic' ? 'heuristic' : 'ai';
}

@ApiTags('Uploads')
@Controller('uploads')
export class ExtractionController {
  constructor(private readonly extractionService: ExtractionService) {}

  @Post()
  @Auth()
  @ApiOperation({
    summary: 'UPLOAD LAB PDF',
    description:
      'Upload a single lab-report PDF. It is stored, extracted into structured ' +
      'exam reports, saved, and returned. Send one file per request. The optional ' +
      "'strategy' field selects the extractor: 'ai' (Claude) or 'heuristic' (rules-based).",
  })
  @ApiConsumes('multipart/form-data')
  @ApiResponse({ status: 201, description: 'Extracted reports', type: ReportEntity, isArray: true })
  @ApiResponse({ status: 400, description: 'Invalid file or extraction output' })
  @ApiResponse({ status: 422, description: 'Extraction failed' })
  @ApiResponse({ status: 503, description: 'Extraction service unavailable' })
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_PDF_BYTES } }),
  )
  async upload(
    @GetUser('id') userId: string,
    @UploadedFile() file?: Express.Multer.File,
    @Body('strategy') strategy?: string,
  ): Promise<ReportEntity[]> {
    if (!file) {
      throw new BadRequestException("Envie um arquivo no campo 'file'.");
    }
    if (file.mimetype !== 'application/pdf') {
      throw new BadRequestException('Apenas arquivos PDF sao aceitos.');
    }
    return this.extractionService.processPdf(file, resolveStrategy(strategy), userId);
  }
}
