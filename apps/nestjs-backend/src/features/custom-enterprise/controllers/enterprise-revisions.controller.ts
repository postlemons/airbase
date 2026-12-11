import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Query,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { RecordRevisionService } from '../services/record-revision.service';
import { EnterpriseAdminGuard } from '../guards/enterprise-admin.guard';
import { RevertRevisionDto } from './enterprise.dtos';

@Controller('api/enterprise/revisions')
@UseGuards(EnterpriseAdminGuard)
@UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
export class EnterpriseRevisionsController {
  constructor(private readonly revisionService: RecordRevisionService) {}

  @Get()
  async getRevisions(
    @Query('tableId') tableId: string,
    @Query('recordId') recordId: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string
  ) {
    return this.revisionService.getRevisions(
      tableId,
      recordId,
      limit ? parseInt(limit, 10) : 50,
      offset ? parseInt(offset, 10) : 0
    );
  }

  @Get(':id')
  async getRevision(@Param('id') id: string) {
    return this.revisionService.getRevisionById(id);
  }

  @Post(':id/revert')
  async revertRevision(@Param('id') id: string, @Body() body: RevertRevisionDto) {
    return this.revisionService.revertRecord(id, body.actingUserId, body.actingUserEmail);
  }
}
