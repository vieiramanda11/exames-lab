import { Controller, Delete, Get, Param } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Auth } from 'src/auth/decorators/auth.decorator';
import { GetUser } from 'src/auth/decorators/get-user.decorator';
import { ReportEntity, SharedReportEntity } from './report.entity';
import { ReportsService } from './reports.service';

@ApiTags('Reports')
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get()
  @Auth()
  @ApiOperation({
    summary: 'LIST REPORTS',
    description:
      'Returns the authenticated user’s exam reports (oldest first), in the shape the dashboard consumes.',
  })
  @ApiResponse({ status: 200, description: 'Ok', type: ReportEntity, isArray: true })
  findAll(@GetUser('id') userId: string) {
    return this.reportsService.findAll(userId);
  }

  @Get('shared')
  @Auth()
  @ApiOperation({
    summary: 'LIST SHARED REPORTS',
    description: 'Returns reports from owners who granted access to the authenticated user.',
  })
  @ApiResponse({ status: 200, description: 'Ok', type: SharedReportEntity, isArray: true })
  findShared(@GetUser('id') userId: string) {
    return this.reportsService.findShared(userId);
  }

  @Get('shared/:ownerId')
  @Auth()
  @ApiOperation({ summary: 'LIST SHARED REPORTS BY OWNER' })
  @ApiResponse({ status: 200, description: 'Ok', type: SharedReportEntity, isArray: true })
  @ApiResponse({ status: 404, description: 'Shared reports not found' })
  findSharedByOwner(
    @Param('ownerId') ownerId: string,
    @GetUser('id') userId: string,
  ) {
    return this.reportsService.findSharedByOwner(ownerId, userId);
  }

  @Get(':id')
  @Auth()
  @ApiOperation({ summary: 'GET REPORT BY ID' })
  @ApiResponse({ status: 200, description: 'Ok', type: ReportEntity })
  @ApiResponse({ status: 404, description: 'Report not found' })
  findOne(@Param('id') id: string, @GetUser('id') userId: string) {
    return this.reportsService.findOne(id, userId);
  }

  @Delete(':id')
  @Auth()
  @ApiOperation({
    summary: 'DELETE REPORT',
    description: 'Deletes a report and its items.',
  })
  @ApiOkResponse({ description: 'Report deleted', type: ReportEntity })
  @ApiResponse({ status: 404, description: 'Report not found' })
  remove(@Param('id') id: string, @GetUser('id') userId: string) {
    return this.reportsService.remove(id, userId);
  }
}
