import type { ExamAccess, ShareInvite, User, UserRole } from '@generated/prisma/client';
import { ApiProperty } from '@nestjs/swagger';

export class SharingUserEntity {
  @ApiProperty({ example: '0962efbb-d7c4-47df-b4e0-7ef559b594d3' })
  id: string;

  @ApiProperty({ example: 'amanda@example.com' })
  email: string;

  @ApiProperty({ example: 'Amanda Vieira' })
  name: string;

  @ApiProperty({ example: 'https://s.gravatar.com/avatar/...', required: false })
  image?: string;

  @ApiProperty({ enum: ['patient', 'doctor'], example: 'patient' })
  role: UserRole;

  @ApiProperty({ example: '123456/SP', required: false })
  crm?: string;
}

export class ShareInviteEntity {
  @ApiProperty({ example: 'e3f4c798-b42c-4de0-8af8-20a63ca8e65d' })
  id: string;

  @ApiProperty({
    example: 'Qb4vY5f2kE2R8WlQfL4nI2fX2j6hN4uV8tA3zM1dP7k',
    description: 'Opaque token to be shared via invite link.',
  })
  token: string;

  @ApiProperty({ example: '2026-08-21T17:00:00.000Z', required: false })
  expiresAt?: string;

  @ApiProperty({ example: '2026-08-20T10:15:00.000Z', required: false })
  revokedAt?: string;

  @ApiProperty({ example: '2026-08-14T17:00:00.000Z' })
  createdAt: string;

  @ApiProperty({ example: 1, description: 'How many viewers accepted this invite.' })
  acceptedCount: number;
}

export class ExamAccessEntity {
  @ApiProperty({ example: '2ddf4717-a7c5-453f-b2fd-31f8bb0d4764' })
  id: string;

  @ApiProperty({ type: SharingUserEntity })
  owner: SharingUserEntity;

  @ApiProperty({ type: SharingUserEntity })
  viewer: SharingUserEntity;

  @ApiProperty({ example: 'e3f4c798-b42c-4de0-8af8-20a63ca8e65d', required: false })
  inviteId?: string;

  @ApiProperty({ example: '2026-08-14T18:00:00.000Z' })
  createdAt: string;
}

export class SharingAccessListEntity {
  @ApiProperty({ type: ExamAccessEntity, isArray: true })
  granted: ExamAccessEntity[];

  @ApiProperty({ type: ExamAccessEntity, isArray: true })
  received: ExamAccessEntity[];
}

type InviteWithCount = ShareInvite & { _count?: { accesses: number } };
type AccessWithUsers = ExamAccess & { owner: User; viewer: User };

function toSharingUserEntity(user: User): SharingUserEntity {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    image: user.image ?? undefined,
    role: user.role,
    crm: user.crm ?? undefined,
  };
}

export function toShareInviteEntity(invite: InviteWithCount): ShareInviteEntity {
  return {
    id: invite.id,
    token: invite.token,
    expiresAt: invite.expiresAt?.toISOString(),
    revokedAt: invite.revokedAt?.toISOString(),
    createdAt: invite.createdAt.toISOString(),
    acceptedCount: invite._count?.accesses ?? 0,
  };
}

export function toExamAccessEntity(access: AccessWithUsers): ExamAccessEntity {
  return {
    id: access.id,
    owner: toSharingUserEntity(access.owner),
    viewer: toSharingUserEntity(access.viewer),
    inviteId: access.inviteId ?? undefined,
    createdAt: access.createdAt.toISOString(),
  };
}
