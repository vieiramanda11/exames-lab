import {
    BadRequestException,
    ConflictException,
    NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from 'src/prisma/prisma.service';
import { UsersService } from './users.service';

describe('UsersService', () => {
  let service: UsersService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      user: {
        update: jest.fn(),
        findUnique: jest.fn(),
      },
      $queryRaw: jest.fn(),
      $executeRaw: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [UsersService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  it('rejects self-follow', async () => {
    await expect(service.followUser('user-1', 'user-1')).rejects.toThrow(BadRequestException);
  });

  it('throws when target user does not exist', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(service.followUser('user-1', 'target-1')).rejects.toThrow(NotFoundException);
  });

  it('throws conflict when relation already exists', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'target-1',
      email: 'target@example.com',
      name: 'Target',
      image: null,
      role: 'doctor',
      crm: '123/MG',
      onboardedAt: null,
      auth0Id: 'auth0|target',
      createdAt: new Date('2026-08-01T00:00:00.000Z'),
      updatedAt: new Date('2026-08-01T00:00:00.000Z'),
    });
    prisma.$queryRaw.mockResolvedValue([]);

    await expect(service.followUser('user-1', 'target-1')).rejects.toThrow(ConflictException);
  });

  it('creates follow relation and returns followed user payload', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'target-1',
      email: 'target@example.com',
      name: 'Target',
      image: null,
      role: 'doctor',
      crm: '123/MG',
      onboardedAt: null,
      auth0Id: 'auth0|target',
      createdAt: new Date('2026-08-01T00:00:00.000Z'),
      updatedAt: new Date('2026-08-01T00:00:00.000Z'),
    });
    prisma.$queryRaw.mockResolvedValue([
      {
        id: 'follow-1',
        followedAt: new Date('2026-08-14T10:00:00.000Z'),
      },
    ]);

    const result = await service.followUser('user-1', 'target-1');

    expect(result).toEqual({
      id: 'target-1',
      email: 'target@example.com',
      name: 'Target',
      image: undefined,
      role: 'doctor',
      crm: '123/MG',
      followedAt: '2026-08-14T10:00:00.000Z',
    });
  });

  it('throws not found when unfollowing a missing relation', async () => {
    prisma.$executeRaw.mockResolvedValue(0);

    await expect(service.unfollowUser('user-1', 'target-1')).rejects.toThrow(NotFoundException);
  });

  it('lists followers and following scoped to user', async () => {
    prisma.$queryRaw
      .mockResolvedValueOnce([
        {
          id: 'follower-1',
          email: 'follower@example.com',
          name: 'Follower',
          image: null,
          role: 'patient',
          crm: null,
          followedAt: new Date('2026-08-14T10:00:00.000Z'),
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'following-1',
          email: 'following@example.com',
          name: 'Following',
          image: null,
          role: 'doctor',
          crm: '55/BR',
          followedAt: new Date('2026-08-14T11:00:00.000Z'),
        },
      ]);

    const result = await service.listFollows('user-1');

    expect(result.followers).toHaveLength(1);
    expect(result.following).toHaveLength(1);
    expect(result.followers[0].id).toBe('follower-1');
    expect(result.following[0].id).toBe('following-1');
  });

  it('updates profile fields for updateMe', async () => {
    prisma.user.update.mockResolvedValue({
      id: 'user-1',
      auth0Id: 'auth0|1',
      email: 'user@example.com',
      name: 'User Updated',
      image: null,
      role: 'doctor',
      crm: '1234/MG',
      onboardedAt: new Date('2026-08-14T00:00:00.000Z'),
      createdAt: new Date('2026-08-01T00:00:00.000Z'),
      updatedAt: new Date('2026-08-14T00:00:00.000Z'),
    });

    const result = await service.updateMe(
      {
        id: 'user-1',
        auth0Id: 'auth0|1',
        email: 'user@example.com',
        name: 'User',
        image: null,
        role: 'patient',
        crm: null,
        onboardedAt: null,
        createdAt: new Date('2026-08-01T00:00:00.000Z'),
        updatedAt: new Date('2026-08-01T00:00:00.000Z'),
      },
      { name: 'User Updated', role: 'doctor', crm: '1234/MG' },
    );

    expect(result.name).toBe('User Updated');
    expect(result.role).toBe('doctor');
  });
});
