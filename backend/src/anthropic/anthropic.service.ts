import {
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';

const DEFAULT_MODEL = 'claude-opus-4-8';

export interface PdfExtractionParams {
  pdfBase64: string;
  mediaType: string;
  prompt: string;
  schema: Record<string, unknown>;
}

/**
 * Thin wrapper around the Anthropic SDK for extracting structured JSON from a
 * PDF. The API key is read from ANTHROPIC_API_KEY (never sent to the client).
 */
@Injectable()
export class AnthropicService {
  private readonly logger = new Logger(AnthropicService.name);
  private readonly model = process.env.ANTHROPIC_MODEL || DEFAULT_MODEL;
  private client?: Anthropic;

  // Lazily construct the client so the app boots (and the heuristic extractor
  // works) without an API key. The key is only required for AI extraction.
  private getClient(): Anthropic {
    if (!process.env.ANTHROPIC_API_KEY) {
      throw new ServiceUnavailableException(
        'ANTHROPIC_API_KEY nao configurada. Configure a chave ou use o modo "Sem IA (regras)".',
      );
    }
    if (!this.client) this.client = new Anthropic();
    return this.client;
  }

  async extractFromPdf<T>(params: PdfExtractionParams): Promise<T> {
    const client = this.getClient();
    let response: Anthropic.Message;
    try {
      response = await client.messages.create({
        model: this.model,
        max_tokens: 16000,
        output_config: {
          format: { type: 'json_schema', schema: params.schema },
        },
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'document',
                source: {
                  type: 'base64',
                  media_type: 'application/pdf',
                  data: params.pdfBase64,
                },
              },
              { type: 'text', text: params.prompt },
            ],
          },
        ],
      } as Anthropic.MessageCreateParamsNonStreaming);
    } catch (err) {
      this.logger.error(`Anthropic request failed: ${(err as Error).message}`);
      throw new ServiceUnavailableException(
        'Failed to reach the extraction service.',
      );
    }

    if (response.stop_reason === 'refusal') {
      throw new UnprocessableEntityException(
        'The document could not be processed (declined by the model).',
      );
    }
    if (response.stop_reason === 'max_tokens') {
      throw new UnprocessableEntityException(
        'The document is too large to extract in a single pass.',
      );
    }

    const text = response.content.find((block) => block.type === 'text');
    if (!text || text.type !== 'text') {
      throw new UnprocessableEntityException(
        'The extraction service returned no data.',
      );
    }

    try {
      return JSON.parse(text.text) as T;
    } catch {
      throw new UnprocessableEntityException(
        'The extraction service returned malformed data.',
      );
    }
  }
}
