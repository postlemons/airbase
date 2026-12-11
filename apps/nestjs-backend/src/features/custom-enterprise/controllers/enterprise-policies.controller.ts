import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { EnterpriseRlsService } from '../services/enterprise-rls.service';
import { EnterpriseAdminGuard } from '../guards/enterprise-admin.guard';
import { CreatePolicyDto } from './enterprise.dtos';

@Controller('api/enterprise/policies')
@UseGuards(EnterpriseAdminGuard)
@UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
export class EnterprisePoliciesController {
  constructor(private readonly rlsService: EnterpriseRlsService) {}

  @Post()
  async createPolicy(@Body() body: CreatePolicyDto) {
    return this.rlsService.createPolicy(body);
  }

  @Get()
  async getPolicies(
    @Query('baseId') baseId: string,
    @Query('targetType') targetType?: string,
    @Query('targetId') targetId?: string
  ) {
    return this.rlsService.getPolicies(baseId, targetType, targetId);
  }

  @Delete(':id')
  async deletePolicy(@Param('id') id: string) {
    await this.rlsService.deletePolicy(id);
    return { success: true };
  }
}
