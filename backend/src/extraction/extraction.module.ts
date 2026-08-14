import { Module } from '@nestjs/common';
import { PrismaModule } from 'src/prisma/prisma.module';
import { AuthModule } from 'src/auth/auth.module';
import { AnthropicModule } from 'src/anthropic/anthropic.module';
import { ExtractionController } from './extraction.controller';
import { ExtractionService } from './extraction.service';
import { AiExtractor } from './extractors/ai.extractor';
import { HeuristicExtractor } from './heuristic/heuristic.extractor';

@Module({
  imports: [PrismaModule, AuthModule, AnthropicModule],
  controllers: [ExtractionController],
  providers: [ExtractionService, AiExtractor, HeuristicExtractor],
})
export class ExtractionModule {}
