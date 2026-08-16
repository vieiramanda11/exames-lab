import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Auth } from 'src/auth/decorators/auth.decorator';
import { GetUser } from 'src/auth/decorators/get-user.decorator';
import { AcceptInviteDto } from './dto/accept-invite.dto';
import { ExamAccessEntity, ShareInviteEntity, SharingAccessListEntity } from './entities/sharing.entity';
import { SharingService } from './sharing.service';

@ApiTags('Sharing')
@Controller('sharing')
export class SharingController {
  constructor(private readonly sharingService: SharingService) {}

  @Post('invites')
  @Auth()
  @ApiOperation({
    summary: 'CREATE INVITE',
    description: 'Creates an invite token that grants read access to all owner exams when accepted.',
  })
  @ApiResponse({ status: 201, description: 'Invite created', type: ShareInviteEntity })
  createInvite(@GetUser('id') ownerId: string): Promise<ShareInviteEntity> {
    return this.sharingService.createInvite(ownerId);
  }

  @Get('invites')
  @Auth()
  @ApiOperation({ summary: 'LIST OWNER INVITES' })
  @ApiResponse({ status: 200, description: 'Owner invites', type: ShareInviteEntity, isArray: true })
  listInvites(@GetUser('id') ownerId: string): Promise<ShareInviteEntity[]> {
    return this.sharingService.listInvites(ownerId);
  }

  @Delete('invites/:id')
  @Auth()
  @ApiOperation({ summary: 'REVOKE INVITE' })
  @ApiResponse({ status: 200, description: 'Invite revoked', type: ShareInviteEntity })
  @ApiResponse({ status: 404, description: 'Invite not found' })
  revokeInvite(
    @GetUser('id') ownerId: string,
    @Param('id') inviteId: string,
  ): Promise<ShareInviteEntity> {
    return this.sharingService.revokeInvite(ownerId, inviteId);
  }

  @Post('invites/accept')
  @Auth()
  @ApiOperation({ summary: 'ACCEPT INVITE' })
  @ApiResponse({ status: 201, description: 'Access granted', type: ExamAccessEntity })
  @ApiResponse({ status: 400, description: 'Invalid invite token, expired invite, or revoked invite' })
  acceptInvite(
    @GetUser('id') viewerId: string,
    @Body() dto: AcceptInviteDto,
  ): Promise<ExamAccessEntity> {
    return this.sharingService.acceptInvite(viewerId, dto.token);
  }

  @Get('accesses')
  @Auth()
  @ApiOperation({
    summary: 'LIST ACCESSES',
    description: 'Returns accesses granted by me and accesses I have received.',
  })
  @ApiResponse({ status: 200, description: 'Access lists', type: SharingAccessListEntity })
  listAccesses(@GetUser('id') userId: string): Promise<SharingAccessListEntity> {
    return this.sharingService.listAccesses(userId);
  }
}
