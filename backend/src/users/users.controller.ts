import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { User } from '@generated/prisma/client';
import { Auth } from 'src/auth/decorators/auth.decorator';
import { GetUser } from 'src/auth/decorators/get-user.decorator';
import { UsersService } from './users.service';
import { UpdateMeDto } from './dto/update-me.dto';
import { UserEntity, toUserEntity } from './entities/user.entity';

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
}
