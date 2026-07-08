import { Injectable } from '@nestjs/common';
import { AnthropicService } from 'src/anthropic/anthropic.service';
import { EXTRACTION_PROMPT, REPORTS_SCHEMA } from '../report.schema';
import type {
  ExtractorStrategy,
  PdfExtractor,
  RawExtraction,
} from './pdf-extractor.interface';

/** Extracts reports by sending the PDF to Claude with a forced JSON schema. */
@Injectable()
export class AiExtractor implements PdfExtractor {
  readonly strategy: ExtractorStrategy = 'ai';

  constructor(private readonly anthropic: AnthropicService) {}

  extract(file: Express.Multer.File): Promise<RawExtraction> {
    return this.anthropic.extractFromPdf<RawExtraction>({
      pdfBase64: file.buffer.toString('base64'),
      mediaType: file.mimetype,
      prompt: EXTRACTION_PROMPT,
      schema: REPORTS_SCHEMA,
    });
  }
}
