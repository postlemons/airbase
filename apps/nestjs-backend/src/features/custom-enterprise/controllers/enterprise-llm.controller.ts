import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { LlmProvidersService } from '../services/llm-providers.service';
import { EnterpriseAdminGuard } from '../guards/enterprise-admin.guard';
import {
  CreateLlmProviderDto,
  UpdateLlmProviderDto,
  LlmCompletionDto,
} from './enterprise.dtos';

@Controller('api/enterprise/llm')
@UseGuards(EnterpriseAdminGuard)
@UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
export class EnterpriseLlmController {
  constructor(private readonly llmService: LlmProvidersService) {}

  @Get('providers/supported')
  getSupportedProviders() {
    return { supportedProviders: this.llmService.getSupportedProviders() };
  }

  @Post('providers')
  async createProvider(@Body() body: CreateLlmProviderDto) {
    return this.llmService.createProvider(body);
  }

  @Get('providers')
  async listProviders(
    @Query('baseId') baseId?: string,
    @Query('spaceId') spaceId?: string
  ) {
    return this.llmService.listProviders(baseId, spaceId);
  }

  @Get('providers/:id')
  async getProvider(@Param('id') id: string) {
    return this.llmService.getProviderById(id, false);
  }

  @Put('providers/:id')
  async updateProvider(
    @Param('id') id: string,
    @Body() body: UpdateLlmProviderDto
  ) {
    return this.llmService.updateProvider(id, body);
  }

  @Delete('providers/:id')
  async deleteProvider(@Param('id') id: string) {
    return this.llmService.deleteProvider(id);
  }

  @Post('providers/:id/generate')
  async generateCompletion(
    @Param('id') id: string,
    @Body() body: LlmCompletionDto
  ) {
    return this.llmService.generateCompletion(id, body);
  }
}
