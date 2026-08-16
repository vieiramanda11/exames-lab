import { Prisma, type User } from '@generated/prisma/client';
import {
    BadRequestException,
    ConflictException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from 'src/prisma/prisma.service';
import { UpdateMeDto } from './dto/update-me.dto';
import {
    FollowListEntity,
    FollowUserEntity,
    toFollowUserEntity,
} from './entities/follow.entity';
import { toUserEntity, type UserEntity } from './entities/user.entity';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async followUser(userId: string, targetUserId: string): Promise<FollowUserEntity> {
    if (userId === targetUserId) {
      throw new BadRequestException('You cannot follow yourself.');
    }

    const target = await this.prisma.user.findUnique({ where: { id: targetUserId } });
    if (!target) {
      throw new NotFoundException('Target user not found.');
    }

    const created = await this.prisma.$queryRaw<
      Array<{ id: string; followedAt: Date }>
    >(Prisma.sql`
      INSERT INTO "UserFollow" ("id", "followerId", "followedId")
      VALUES (${randomUUID()}, ${userId}, ${targetUserId})
      ON CONFLICT ("followerId", "followedId") DO NOTHING
      RETURNING "id", "createdAt" AS "followedAt"
    `);

    if (created.length === 0) {
      throw new ConflictException('You already follow this user.');
    }

    return toFollowUserEntity({
      id: target.id,
      email: target.email,
      name: target.name,
      image: target.image,
      role: target.role,
      crm: target.crm,
      followedAt: created[0].followedAt,
    });
  }

  async unfollowUser(userId: string, targetUserId: string): Promise<void> {
    const deleted = await this.prisma.$executeRaw<number>(Prisma.sql`
      DELETE FROM "UserFollow"
      WHERE "followerId" = ${userId} AND "followedId" = ${targetUserId}
    `);

    if (deleted === 0) {
      throw new NotFoundException('Follow relation not found.');
    }
  }

  async listFollows(userId: string): Promise<FollowListEntity> {
    const [followers, following] = await Promise.all([
      this.prisma.$queryRaw<
        Array<{
          id: string;
          email: string;
          name: string;
          image: string | null;
          role: 'patient' | 'doctor';
          crm: string | null;
          followedAt: Date;
        }>
      >(Prisma.sql`
        SELECT
          u."id",
          u."email",
          u."name",
          u."image",
          u."role",
          u."crm",
          f."createdAt" AS "followedAt"
        FROM "UserFollow" f
        INNER JOIN "User" u ON u."id" = f."followerId"
        WHERE f."followedId" = ${userId}
        ORDER BY f."createdAt" DESC
      `),
      this.prisma.$queryRaw<
        Array<{
          id: string;
          email: string;
          name: string;
          image: string | null;
          role: 'patient' | 'doctor';
          crm: string | null;
          followedAt: Date;
        }>
      >(Prisma.sql`
        SELECT
          u."id",
          u."email",
          u."name",
          u."image",
          u."role",
          u."crm",
          f."createdAt" AS "followedAt"
        FROM "UserFollow" f
        INNER JOIN "User" u ON u."id" = f."followedId"
        WHERE f."followerId" = ${userId}
        ORDER BY f."createdAt" DESC
      `),
    ]);

    return {
      followers: followers.map(toFollowUserEntity),
      following: following.map(toFollowUserEntity),
    };
  }

  async updateMe(user: User, dto: UpdateMeDto): Promise<UserEntity> {
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.role !== undefined && {
          role: dto.role,
          // Doctors keep the CRM they sent; switching to patient clears it.
          crm: dto.role === 'doctor' ? (dto.crm ?? user.crm) : null,
          onboardedAt: user.onboardedAt ?? new Date(),
        }),
        ...(dto.role === undefined && dto.crm !== undefined && { crm: dto.crm }),
      },
    });
    return toUserEntity(updated);
  }
}
