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
import { ClsService } from 'nestjs-cls';
import type { IClsStore } from '../../../types/cls';
import { BaseSnapshotService } from '../services/base-snapshot.service';
import { EnterpriseAdminGuard } from '../guards/enterprise-admin.guard';
import { CreateSnapshotDto } from './enterprise.dtos';

@Controller('api/enterprise/snapshots')
@UseGuards(EnterpriseAdminGuard)
@UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
export class EnterpriseSnapshotsController {
  constructor(
    private readonly snapshotService: BaseSnapshotService,
    private readonly cls: ClsService<IClsStore>
  ) {}

  @Post()
  async createSnapshot(@Body() body: CreateSnapshotDto) {
    const userId = this.cls.get('user.id');
    return this.snapshotService.createBaseSnapshot(
      body.baseId,
      body.name,
      body.description,
      userId
    );
  }

  @Get()
  async listSnapshots(@Query('baseId') baseId: string) {
    return this.snapshotService.listSnapshots(baseId);
  }

  @Get(':id')
  async getSnapshot(@Param('id') id: string) {
    return this.snapshotService.getSnapshotById(id);
  }

  @Post(':id/restore')
  async restoreSnapshot(@Param('id') id: string) {
    return this.snapshotService.restoreBaseSnapshot(id);
  }
}
