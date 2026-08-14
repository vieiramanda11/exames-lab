import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ConfigService } from '@nestjs/config';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { passportJwtSecret } from 'jwks-rsa';
import { PrismaService } from 'src/prisma/prisma.service';
import { EnvironmentVariables } from 'src/common/config/env.config';
import type { User } from '@generated/prisma/client';

interface Auth0Payload {
  sub: string;
  email?: string;
  name?: string;
  picture?: string;
}

/**
 * Validates Auth0 access tokens (RS256, signed with the tenant's JWKS) and
 * resolves the local User. Signup is open: the first request with a valid
 * token creates the User row (unlike feature-track's invite gate).
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private readonly prisma: PrismaService,
    configService: ConfigService<EnvironmentVariables>,
  ) {
    const domain = configService.get<string>('AUTH0_DOMAIN') || '';
    const audience = configService.get<string>('AUTH0_AUDIENCE') || '';

    super({
      secretOrKeyProvider: passportJwtSecret({
        cache: true,
        rateLimit: true,
        jwksUri: `https://${domain}/.well-known/jwks.json`,
      }),
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      audience,
      issuer: `https://${domain}/`,
      algorithms: ['RS256'],
    });
  }

  async validate(payload: Auth0Payload): Promise<User> {
    try {
      return await this.prisma.user.upsert({
        where: { auth0Id: payload.sub },
        update: {},
        create: {
          auth0Id: payload.sub,
          email: payload.email ?? '',
          name: payload.name ?? payload.email ?? 'Sem nome',
          image: payload.picture ?? null,
        },
      });
    } catch {
      throw new UnauthorizedException('Invalid token');
    }
  }
}
