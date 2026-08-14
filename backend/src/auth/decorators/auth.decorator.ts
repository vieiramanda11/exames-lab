import { UseGuards, applyDecorators } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiUnauthorizedResponse } from '@nestjs/swagger';

/**
 * Requires a valid Auth0 access token. Patient/doctor is a profile attribute,
 * not a permission level, so there is no role check here.
 */
export function Auth() {
  return applyDecorators(
    UseGuards(AuthGuard()),
    ApiBearerAuth(),
    ApiUnauthorizedResponse({ description: 'Missing or invalid access token' }),
  );
}
