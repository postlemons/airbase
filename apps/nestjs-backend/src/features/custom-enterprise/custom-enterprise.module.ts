import { Module, Global } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { EnterpriseDocumentsController } from './controllers/enterprise-documents.controller';
import { EnterpriseImportController } from './controllers/enterprise-import.controller';
import { EnterpriseInterfacesController } from './controllers/enterprise-interfaces.controller';
import { EnterpriseLlmController } from './controllers/enterprise-llm.controller';
import { EnterprisePoliciesController } from './controllers/enterprise-policies.controller';
import { EnterpriseRevisionsController } from './controllers/enterprise-revisions.controller';
import { EnterpriseSnapshotsController } from './controllers/enterprise-snapshots.controller';
import { EnterpriseTeamsController } from './controllers/enterprise-teams.controller';
import { EnterpriseWorkflowsController } from './controllers/enterprise-workflows.controller';
import { EnterpriseDbService } from './database/enterprise-db.service';
import { EnterpriseMigrationService } from './enterprise-migration.service';
import { EnterpriseAdminGuard } from './guards/enterprise-admin.guard';
import { FieldSubtypeValidationInterceptor } from './interceptors/field-subtype-validation.interceptor';
import { RecordRevisionListener } from './listeners/record-revision.listener';
import { WorkflowTriggerListener } from './listeners/workflow-trigger.listener';
import { ActivepiecesWorkflowEngineService } from './services/activepieces-workflow-engine.service';
import { AirtableMigratorService } from './services/airtable-migrator.service';
import { BaseSnapshotService } from './services/base-snapshot.service';
import { DocumentsService } from './services/documents.service';
import { EnterpriseRlsService } from './services/enterprise-rls.service';
import { FieldValidationService } from './services/field-validation.service';
import { InterfacesService } from './services/interfaces.service';
import { LlmProvidersService } from './services/llm-providers.service';
import { RecordRevisionService } from './services/record-revision.service';
import { TeamsService } from './services/teams.service';

@Global()
@Module({
  controllers: [
    EnterpriseTeamsController,
    EnterprisePoliciesController,
    EnterpriseRevisionsController,
    EnterpriseSnapshotsController,
    EnterpriseImportController,
    EnterpriseWorkflowsController,
    EnterpriseInterfacesController,
    EnterpriseDocumentsController,
    EnterpriseLlmController,
  ],
  providers: [
    EnterpriseDbService,
    EnterpriseMigrationService,
    FieldValidationService,
    TeamsService,
    EnterpriseRlsService,
    RecordRevisionService,
    BaseSnapshotService,
    AirtableMigratorService,
    ActivepiecesWorkflowEngineService,
    InterfacesService,
    DocumentsService,
    LlmProvidersService,
    WorkflowTriggerListener,
    RecordRevisionListener,
    EnterpriseAdminGuard,
    {
      provide: APP_INTERCEPTOR,
      useClass: FieldSubtypeValidationInterceptor,
    },
  ],
  exports: [
    EnterpriseDbService,
    EnterpriseMigrationService,
    FieldValidationService,
    TeamsService,
    EnterpriseRlsService,
    RecordRevisionService,
    BaseSnapshotService,
    AirtableMigratorService,
    ActivepiecesWorkflowEngineService,
    InterfacesService,
    DocumentsService,
    LlmProvidersService,
    WorkflowTriggerListener,
    RecordRevisionListener,
    EnterpriseAdminGuard,
  ],
})
export class CustomEnterpriseModule {}
