import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from 'src/prisma/prisma.service';
import { SharingService } from './sharing.service';

describe('SharingService', () => {
  let service: SharingService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      shareInvite: {
        create: jest.fn(),
        findMany: jest.fn(),
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      examAccess: {
        upsert: jest.fn(),
        findMany: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [SharingService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = module.get<SharingService>(SharingService);
  });

  it('creates invite with a token and ~7 day expiration', async () => {
    const now = new Date('2026-08-14T00:00:00.000Z').getTime();
    jest.spyOn(Date, 'now').mockReturnValue(now);

    prisma.shareInvite.create.mockResolvedValue({
      id: 'invite-1',
      ownerId: 'owner-1',
      token: 'token-1',
      expiresAt: new Date(now + 7 * 24 * 60 * 60 * 1000),
      revokedAt: null,
      createdAt: new Date(now),
      _count: { accesses: 0 },
    });

    const result = await service.createInvite('owner-1');

    expect(prisma.shareInvite.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ ownerId: 'owner-1' }),
      }),
    );

    const createArgs = prisma.shareInvite.create.mock.calls[0][0];
    expect(createArgs.data.token).toEqual(expect.any(String));
    expect(createArgs.data.expiresAt.getTime()).toBe(now + 7 * 24 * 60 * 60 * 1000);
    expect(result.id).toBe('invite-1');
  });

  it('rejects accepting an invalid token', async () => {
    prisma.shareInvite.findUnique.mockResolvedValue(null);

    await expect(service.acceptInvite('viewer-1', 'bad-token')).rejects.toThrow(BadRequestException);
  });

  it('rejects accepting a revoked invite', async () => {
    prisma.shareInvite.findUnique.mockResolvedValue({
      id: 'invite-1',
      ownerId: 'owner-1',
      token: 'token-1',
      expiresAt: null,
      revokedAt: new Date('2026-08-14T12:00:00.000Z'),
      createdAt: new Date('2026-08-14T11:00:00.000Z'),
    });

    await expect(service.acceptInvite('viewer-1', 'token-1')).rejects.toThrow(BadRequestException);
  });

  it('rejects accepting own invite', async () => {
    prisma.shareInvite.findUnique.mockResolvedValue({
      id: 'invite-1',
      ownerId: 'viewer-1',
      token: 'token-1',
      expiresAt: null,
      revokedAt: null,
      createdAt: new Date('2026-08-14T11:00:00.000Z'),
    });

    await expect(service.acceptInvite('viewer-1', 'token-1')).rejects.toThrow(BadRequestException);
  });

  it('upserts access when accepting a valid invite', async () => {
    prisma.shareInvite.findUnique.mockResolvedValue({
      id: 'invite-1',
      ownerId: 'owner-1',
      token: 'token-1',
      expiresAt: new Date('2026-08-21T00:00:00.000Z'),
      revokedAt: null,
      createdAt: new Date('2026-08-14T11:00:00.000Z'),
    });

    prisma.examAccess.upsert.mockResolvedValue({
      id: 'access-1',
      ownerId: 'owner-1',
      viewerId: 'viewer-1',
      inviteId: 'invite-1',
      createdAt: new Date('2026-08-14T11:30:00.000Z'),
      owner: {
        id: 'owner-1',
        auth0Id: 'auth0|owner',
        email: 'owner@example.com',
        name: 'Owner',
        image: null,
        role: 'patient',
        crm: null,
        onboardedAt: null,
        createdAt: new Date('2026-08-01T00:00:00.000Z'),
        updatedAt: new Date('2026-08-01T00:00:00.000Z'),
      },
      viewer: {
        id: 'viewer-1',
        auth0Id: 'auth0|viewer',
        email: 'viewer@example.com',
        name: 'Viewer',
        image: null,
        role: 'doctor',
        crm: '1234/MG',
        onboardedAt: new Date('2026-08-10T00:00:00.000Z'),
        createdAt: new Date('2026-08-01T00:00:00.000Z'),
        updatedAt: new Date('2026-08-01T00:00:00.000Z'),
      },
    });

    const result = await service.acceptInvite('viewer-1', 'token-1');

    expect(prisma.examAccess.upsert).toHaveBeenCalledWith({
      where: {
        ownerId_viewerId: {
          ownerId: 'owner-1',
          viewerId: 'viewer-1',
        },
      },
      create: {
        ownerId: 'owner-1',
        viewerId: 'viewer-1',
        inviteId: 'invite-1',
      },
      update: {},
      include: {
        owner: true,
        viewer: true,
      },
    });
    expect(result.id).toBe('access-1');
  });

  it('throws not found when revoking an invite that is not owned by the user', async () => {
    prisma.shareInvite.findFirst.mockResolvedValue(null);

    await expect(service.revokeInvite('owner-1', 'invite-1')).rejects.toThrow(NotFoundException);
  });

  it('returns granted and received access lists scoped to the user', async () => {
    prisma.examAccess.findMany
      .mockResolvedValueOnce([
        {
          id: 'granted-1',
          ownerId: 'owner-1',
          viewerId: 'viewer-1',
          inviteId: null,
          createdAt: new Date('2026-08-10T00:00:00.000Z'),
          owner: {
            id: 'owner-1',
            auth0Id: 'auth0|owner',
            email: 'owner@example.com',
            name: 'Owner',
            image: null,
            role: 'patient',
            crm: null,
            onboardedAt: null,
            createdAt: new Date('2026-08-01T00:00:00.000Z'),
            updatedAt: new Date('2026-08-01T00:00:00.000Z'),
          },
          viewer: {
            id: 'viewer-1',
            auth0Id: 'auth0|viewer',
            email: 'viewer@example.com',
            name: 'Viewer',
            image: null,
            role: 'doctor',
            crm: '1234/MG',
            onboardedAt: null,
            createdAt: new Date('2026-08-01T00:00:00.000Z'),
            updatedAt: new Date('2026-08-01T00:00:00.000Z'),
          },
        },
      ])
      .mockResolvedValueOnce([]);

    const result = await service.listAccesses('owner-1');

    expect(prisma.examAccess.findMany).toHaveBeenNthCalledWith(1, {
      where: { ownerId: 'owner-1' },
      orderBy: { createdAt: 'desc' },
      include: { owner: true, viewer: true },
    });
    expect(prisma.examAccess.findMany).toHaveBeenNthCalledWith(2, {
      where: { viewerId: 'owner-1' },
      orderBy: { createdAt: 'desc' },
      include: { owner: true, viewer: true },
    });
    expect(result.granted).toHaveLength(1);
    expect(result.received).toHaveLength(0);
  });
});
