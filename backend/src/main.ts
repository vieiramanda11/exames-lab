import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { Logger, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { swaggerOptions, swaggerTitle, swaggerDescription } from './common';
import { PrismaExceptionFilter } from './common/filters/prisma-exception.filter';

export async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.setGlobalPrefix('api/v1');

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );

  app.useGlobalFilters(new PrismaExceptionFilter());

  // Swagger Configuration --------------------------------
  // swaggerOptions, swaggerTitle, swaggerDescription are defined in common/swagger/swagger.config.ts
  const config = new DocumentBuilder()
    .setTitle(swaggerTitle)
    .setDescription(swaggerDescription)
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config);

  SwaggerModule.setup('api', app, document, swaggerOptions);
  // End Swagger Configuration --------------------------------

  // Enable CORS
  app.enableCors({ origin: process.env.FRONTEND_URL ?? true });

  const port = process.env.PORT ?? 3001;
  await app.listen(port);
  Logger.log(`App running on Port ${port}`);
}
bootstrap();
