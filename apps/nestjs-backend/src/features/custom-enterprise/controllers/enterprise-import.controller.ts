import {
  Controller,
  Post,
  Body,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { AirtableMigratorService } from '../services/airtable-migrator.service';
import { EnterpriseAdminGuard } from '../guards/enterprise-admin.guard';
import { AirtableImportDto } from './enterprise.dtos';

@Controller('api/enterprise/import')
@UseGuards(EnterpriseAdminGuard)
@UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
export class EnterpriseImportController {
  constructor(private readonly airtableMigrator: AirtableMigratorService) {}

  @Post('airtable')
  async importAirtable(@Body() body: AirtableImportDto) {
    return this.airtableMigrator.importAirtableBase(body);
  }
}
