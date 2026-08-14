import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { AnthropicModule } from './anthropic/anthropic.module';
import { ExtractionModule } from './extraction/extraction.module';
import { ReportsModule } from './reports/reports.module';
import { validateConfig } from './common/config/env.config';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: (config) => validateConfig(config),
    }),
    PrismaModule,
    AuthModule,
    UsersModule,
    AnthropicModule,
    ExtractionModule,
    ReportsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
