import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import type { User } from '@generated/prisma/client';
import { UpdateMeDto } from './dto/update-me.dto';
import { toUserEntity, type UserEntity } from './entities/user.entity';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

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
