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
  Req,
} from '@nestjs/common';
import { InterfacesService } from '../services/interfaces.service';
import { EnterpriseAdminGuard } from '../guards/enterprise-admin.guard';
import {
  CreateInterfaceDto,
  UpdateInterfaceDto,
  UpdateDraftSchemaDto,
} from './enterprise.dtos';

@Controller('api/enterprise/interfaces')
@UseGuards(EnterpriseAdminGuard)
@UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
export class EnterpriseInterfacesController {
  constructor(private readonly interfacesService: InterfacesService) {}

  @Post()
  async createInterface(@Body() body: CreateInterfaceDto, @Req() req?: any) {
    const user = req?.user;
    return this.interfacesService.createInterface({
      baseId: body.baseId,
      slug: body.slug,
      name: body.name,
      description: body.description,
      icon: body.icon,
      spaceId: body.spaceId,
      draftSchema: body.draftSchema,
      createdBy: user?.id,
    });
  }

  @Get()
  async listInterfaces(@Query('baseId') baseId: string) {
    return this.interfacesService.listInterfaces(baseId);
  }

  @Get('slug/:slug')
  async getPublishedBySlug(@Param('slug') slug: string) {
    return this.interfacesService.getPublishedInterfaceBySlug(slug);
  }

  @Get(':id')
  async getInterface(@Param('id') id: string) {
    return this.interfacesService.getInterfaceById(id);
  }

  @Put(':id')
  async updateInterface(@Param('id') id: string, @Body() body: UpdateInterfaceDto) {
    return this.interfacesService.updateInterface(id, body);
  }

  @Put(':id/draft')
  async updateDraft(@Param('id') id: string, @Body() body: UpdateDraftSchemaDto) {
    return this.interfacesService.updateDraftSchema(id, body.draftSchema);
  }

  @Post(':id/publish')
  async publishInterface(@Param('id') id: string) {
    return this.interfacesService.publishInterface(id);
  }

  @Post(':id/discard')
  async discardDraft(@Param('id') id: string) {
    return this.interfacesService.discardDraft(id);
  }

  @Delete(':id')
  async deleteInterface(@Param('id') id: string) {
    return this.interfacesService.deleteInterface(id);
  }
}
