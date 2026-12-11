import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { ActivepiecesWorkflowEngineService } from '../services/activepieces-workflow-engine.service';
import { EnterpriseAdminGuard } from '../guards/enterprise-admin.guard';
import {
  CreateWorkflowDto,
  UpdateWorkflowDto,
  TriggerWorkflowDto,
} from './enterprise.dtos';

@Controller('api/enterprise/workflows')
@UseGuards(EnterpriseAdminGuard)
@UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
export class EnterpriseWorkflowsController {
  constructor(private readonly workflowEngine: ActivepiecesWorkflowEngineService) {}

  @Post()
  async createWorkflow(@Body() body: CreateWorkflowDto) {
    return this.workflowEngine.createWorkflow({
      baseId: body.baseId,
      tableId: body.tableId,
      name: body.name,
      description: body.description,
      triggerType: body.triggerType,
      triggerConfig: body.triggerConfig,
      flowActionRoot: body.flowActionRoot as any,
    });
  }

  @Get()
  async getWorkflows(@Query('baseId') baseId: string) {
    return this.workflowEngine.getWorkflows(baseId);
  }

  @Get(':id')
  async getWorkflow(@Param('id') id: string) {
    return this.workflowEngine.getWorkflowById(id);
  }

  @Patch(':id')
  async updateWorkflow(@Param('id') id: string, @Body() body: UpdateWorkflowDto) {
    return this.workflowEngine.updateWorkflow(id, body as any);
  }

  @Delete(':id')
  async deleteWorkflow(@Param('id') id: string) {
    await this.workflowEngine.deleteWorkflow(id);
    return { success: true };
  }

  @Post(':id/trigger')
  async triggerWorkflow(@Param('id') id: string, @Body() body: TriggerWorkflowDto) {
    const workflow = await this.workflowEngine.getWorkflowById(id);
    await this.workflowEngine.enqueueWorkflowTrigger(
      workflow.baseId,
      workflow.tableId || 'default',
      workflow.triggerType,
      body.payload || {}
    );
    // Process queue immediately
    await this.workflowEngine.processNextPendingJobs(1);
    return { triggered: true };
  }

  @Get(':id/logs')
  async getWorkflowLogs(@Param('id') id: string, @Query('limit') limit?: string) {
    return this.workflowEngine.getAutomationLogs(id, limit ? parseInt(limit, 10) : 50);
  }
}
