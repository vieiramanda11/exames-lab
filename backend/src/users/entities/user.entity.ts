import { ApiProperty } from '@nestjs/swagger';
import type { User, UserRole } from '@generated/prisma/client';

export class UserEntity {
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

  @ApiProperty({
    example: '2026-07-07T12:00:00.000Z',
    required: false,
    description: 'Null until the user picks a role in the onboarding screen.',
  })
  onboardedAt?: string;

  @ApiProperty({ example: '2026-07-07T12:00:00.000Z' })
  createdAt: string;
}

/** Serialize a Prisma User for the API (drops auth0Id and updatedAt). */
export function toUserEntity(user: User): UserEntity {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    image: user.image ?? undefined,
    role: user.role,
    crm: user.crm ?? undefined,
    onboardedAt: user.onboardedAt?.toISOString(),
    createdAt: user.createdAt.toISOString(),
  };
}
