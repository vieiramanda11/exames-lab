import {
  ExecutionContext,
  InternalServerErrorException,
  createParamDecorator,
} from '@nestjs/common';
import type { User } from '@generated/prisma/client';

/** Extracts the User attached to the request by JwtStrategy. */
export const GetUser = createParamDecorator(
  (data: keyof User | undefined, ctx: ExecutionContext) => {
    const req = ctx.switchToHttp().getRequest<{ user?: User }>();
    const user = req.user;

    if (!user) throw new InternalServerErrorException('Missing user on request');

    return data ? user[data] : user;
  },
);
