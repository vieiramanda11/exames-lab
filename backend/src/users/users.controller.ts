import type { User } from '@generated/prisma/client';
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Auth } from 'src/auth/decorators/auth.decorator';
import { GetUser } from 'src/auth/decorators/get-user.decorator';
import { UpdateMeDto } from './dto/update-me.dto';
import { FollowListEntity, FollowUserEntity } from './entities/follow.entity';
import { UserEntity, toUserEntity } from './entities/user.entity';
import { UsersService } from './users.service';

@ApiTags('Users')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  @Auth()
  @ApiOperation({
    summary: 'GET CURRENT USER',
    description:
      'Returns the authenticated user. Created automatically on the first ' +
      'request with a valid Auth0 token.',
  })
  @ApiResponse({ status: 200, description: 'Ok', type: UserEntity })
  me(@GetUser() user: User): UserEntity {
    return toUserEntity(user);
  }

  @Patch('me')
  @Auth()
  @ApiOperation({
    summary: 'UPDATE CURRENT USER',
    description:
      'Updates profile fields. Sending a role (patient/doctor) completes onboarding.',
  })
  @ApiResponse({ status: 200, description: 'Updated', type: UserEntity })
  updateMe(@GetUser() user: User, @Body() dto: UpdateMeDto): Promise<UserEntity> {
    return this.usersService.updateMe(user, dto);
  }

  @Post('follows/:targetUserId')
  @Auth()
  @ApiOperation({
    summary: 'FOLLOW USER',
    description: 'Creates a social follow relation. This does NOT grant exam access.',
  })
  @ApiResponse({ status: 201, description: 'Now following target user', type: FollowUserEntity })
  @ApiResponse({ status: 404, description: 'Target user not found' })
  @ApiResponse({ status: 409, description: 'Already following target user' })
  follow(
    @GetUser('id') userId: string,
    @Param('targetUserId') targetUserId: string,
  ): Promise<FollowUserEntity> {
    return this.usersService.followUser(userId, targetUserId);
  }

  @Delete('follows/:targetUserId')
  @Auth()
  @HttpCode(204)
  @ApiOperation({ summary: 'UNFOLLOW USER' })
  @ApiResponse({ status: 204, description: 'Unfollowed successfully' })
  @ApiResponse({ status: 404, description: 'Follow relation not found' })
  async unfollow(
    @GetUser('id') userId: string,
    @Param('targetUserId') targetUserId: string,
  ): Promise<void> {
    await this.usersService.unfollowUser(userId, targetUserId);
  }

  @Get('follows')
  @Auth()
  @ApiOperation({ summary: 'LIST FOLLOWS' })
  @ApiResponse({ status: 200, description: 'Followers and following', type: FollowListEntity })
  listFollows(@GetUser('id') userId: string): Promise<FollowListEntity> {
    return this.usersService.listFollows(userId);
  }
}
