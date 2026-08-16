import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AnthropicModule } from './anthropic/anthropic.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { validateConfig } from './common/config/env.config';
import { ExtractionModule } from './extraction/extraction.module';
import { PrismaModule } from './prisma/prisma.module';
import { ReportsModule } from './reports/reports.module';
import { SharingModule } from './sharing/sharing.module';
import { UsersModule } from './users/users.module';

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
    SharingModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
