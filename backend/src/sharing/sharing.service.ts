import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { PrismaService } from 'src/prisma/prisma.service';
import {
    ShareInviteEntity,
    SharingAccessListEntity,
    toExamAccessEntity,
    toShareInviteEntity,
} from './entities/sharing.entity';

const INVITE_TTL_DAYS = 7;
const INVITE_TTL_MS = INVITE_TTL_DAYS * 24 * 60 * 60 * 1000;

@Injectable()
export class SharingService {
  constructor(private readonly prisma: PrismaService) {}

  async createInvite(ownerId: string): Promise<ShareInviteEntity> {
    const invite = await this.prisma.shareInvite.create({
      data: {
        ownerId,
        token: this.generateInviteToken(),
        expiresAt: new Date(Date.now() + INVITE_TTL_MS),
      },
      include: { _count: { select: { accesses: true } } },
    });

    return toShareInviteEntity(invite);
  }

  async listInvites(ownerId: string): Promise<ShareInviteEntity[]> {
    const invites = await this.prisma.shareInvite.findMany({
      where: { ownerId },
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { accesses: true } } },
    });

    return invites.map(toShareInviteEntity);
  }

  async revokeInvite(ownerId: string, inviteId: string): Promise<ShareInviteEntity> {
    const current = await this.prisma.shareInvite.findFirst({
      where: { id: inviteId, ownerId },
      include: { _count: { select: { accesses: true } } },
    });

    if (!current) {
      throw new NotFoundException('Invite not found.');
    }

    const invite = await this.prisma.shareInvite.update({
      where: { id: current.id },
      data: { revokedAt: current.revokedAt ?? new Date() },
      include: { _count: { select: { accesses: true } } },
    });

    return toShareInviteEntity(invite);
  }

  async acceptInvite(viewerId: string, token: string) {
    const invite = await this.prisma.shareInvite.findUnique({
      where: { token },
    });

    if (!invite || invite.revokedAt || this.isExpired(invite.expiresAt)) {
      throw new BadRequestException('Invite is invalid, expired, or revoked.');
    }

    if (invite.ownerId === viewerId) {
      throw new BadRequestException('You cannot accept your own invite.');
    }

    const access = await this.prisma.examAccess.upsert({
      where: {
        ownerId_viewerId: {
          ownerId: invite.ownerId,
          viewerId,
        },
      },
      create: {
        ownerId: invite.ownerId,
        viewerId,
        inviteId: invite.id,
      },
      update: {},
      include: {
        owner: true,
        viewer: true,
      },
    });

    return toExamAccessEntity(access);
  }

  async listAccesses(userId: string): Promise<SharingAccessListEntity> {
    const [granted, received] = await Promise.all([
      this.prisma.examAccess.findMany({
        where: { ownerId: userId },
        orderBy: { createdAt: 'desc' },
        include: { owner: true, viewer: true },
      }),
      this.prisma.examAccess.findMany({
        where: { viewerId: userId },
        orderBy: { createdAt: 'desc' },
        include: { owner: true, viewer: true },
      }),
    ]);

    return {
      granted: granted.map(toExamAccessEntity),
      received: received.map(toExamAccessEntity),
    };
  }

  private generateInviteToken(): string {
    return randomBytes(32).toString('base64url');
  }

  private isExpired(expiresAt: Date | null): boolean {
    if (!expiresAt) return false;
    return expiresAt.getTime() < Date.now();
  }
}
