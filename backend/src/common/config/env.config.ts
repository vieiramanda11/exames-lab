import * as v from 'class-validator';
import { plainToInstance } from 'class-transformer';

export class EnvironmentVariables {
  @v.IsNotEmpty()
  @v.IsString()
  DATABASE_URL: string;

  @v.IsOptional()
  @v.IsNumber()
  PORT: number;

  @v.IsNotEmpty()
  @v.IsString()
  FRONTEND_URL: string;

  @v.IsNotEmpty()
  @v.IsString()
  AUTH0_DOMAIN: string;

  @v.IsNotEmpty()
  @v.IsString()
  AUTH0_AUDIENCE: string;

  @v.IsOptional()
  @v.IsString()
  ANTHROPIC_API_KEY: string;

  @v.IsOptional()
  @v.IsString()
  ANTHROPIC_MODEL: string;

  @v.IsOptional()
  @v.IsString()
  UPLOADS_DIR: string;

  @v.IsOptional()
  @v.IsIn(['ai', 'heuristic'])
  DEFAULT_EXTRACTOR: string;
}

export function validateConfig(config: Record<string, unknown>) {
  const validatedConfig = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });
  const errors = v.validateSync(validatedConfig, {
    skipMissingProperties: false,
  });
  if (errors.length > 0) {
    console.error('Invalid environment variables');
    throw new Error(errors.toString());
  }
  return validatedConfig;
}
