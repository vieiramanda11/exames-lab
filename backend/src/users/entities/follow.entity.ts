import type { UserRole } from '@generated/prisma/client';
import { ApiProperty } from '@nestjs/swagger';

export class FollowUserEntity {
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

  @ApiProperty({ example: '2026-08-14T18:12:00.000Z' })
  followedAt: string;
}

export class FollowListEntity {
  @ApiProperty({ type: FollowUserEntity, isArray: true })
  followers: FollowUserEntity[];

  @ApiProperty({ type: FollowUserEntity, isArray: true })
  following: FollowUserEntity[];
}

type FollowUserRow = {
  id: string;
  email: string;
  name: string;
  image: string | null;
  role: UserRole;
  crm: string | null;
  followedAt: Date;
};

export function toFollowUserEntity(row: FollowUserRow): FollowUserEntity {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    image: row.image ?? undefined,
    role: row.role,
    crm: row.crm ?? undefined,
    followedAt: row.followedAt.toISOString(),
  };
}
