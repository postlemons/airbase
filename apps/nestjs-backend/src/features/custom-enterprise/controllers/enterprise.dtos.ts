import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsBoolean,
  IsUUID,
  IsEnum,
  IsObject,
  IsNumber,
} from 'class-validator';

export class CreateTeamDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsUUID()
  @IsOptional()
  parentTeamId?: string;

  @IsString()
  @IsOptional()
  spaceId?: string;
}

export class UpdateTeamDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsUUID()
  @IsOptional()
  parentTeamId?: string;
}

export class AddTeamMemberDto {
  @IsString()
  @IsNotEmpty()
  userId!: string;

  @IsString()
  @IsOptional()
  userEmail?: string;

  @IsString()
  @IsOptional()
  role?: string;
}

export class CreatePolicyDto {
  @IsString()
  @IsNotEmpty()
  baseId!: string;

  @IsString()
  @IsNotEmpty()
  targetType!: 'base' | 'table' | 'field' | 'dashboard' | 'interface' | 'interface_page';

  @IsString()
  @IsNotEmpty()
  targetId!: string;

  @IsString()
  @IsNotEmpty()
  principalType!: 'user' | 'team' | 'role';

  @IsString()
  @IsNotEmpty()
  principalId!: string;

  @IsBoolean()
  @IsOptional()
  canView?: boolean;

  @IsBoolean()
  @IsOptional()
  canCreate?: boolean;

  @IsBoolean()
  @IsOptional()
  canEdit?: boolean;

  @IsBoolean()
  @IsOptional()
  canDelete?: boolean;

  @IsObject()
  @IsOptional()
  rlsFilter?: Record<string, any>;
}

export class CreateSnapshotDto {
  @IsString()
  @IsNotEmpty()
  baseId!: string;

  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsString()
  @IsOptional()
  description?: string;
}

export class RevertRevisionDto {
  @IsString()
  @IsOptional()
  actingUserId?: string;

  @IsString()
  @IsOptional()
  actingUserEmail?: string;
}

export class AirtableImportDto {
  @IsString()
  @IsNotEmpty()
  airtablePat!: string;

  @IsString()
  @IsNotEmpty()
  airtableBaseId!: string;

  @IsString()
  @IsNotEmpty()
  targetBaseId!: string;
}

export class CreateWorkflowDto {
  @IsString()
  @IsNotEmpty()
  baseId!: string;

  @IsString()
  @IsOptional()
  tableId?: string;

  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsString()
  @IsNotEmpty()
  triggerType!: string;

  @IsObject()
  @IsOptional()
  triggerConfig?: Record<string, any>;

  @IsObject()
  @IsNotEmpty()
  flowActionRoot!: Record<string, any>;
}

export class UpdateWorkflowDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsBoolean()
  @IsOptional()
  isEnabled?: boolean;

  @IsString()
  @IsOptional()
  triggerType?: string;

  @IsObject()
  @IsOptional()
  triggerConfig?: Record<string, any>;

  @IsObject()
  @IsOptional()
  flowActionRoot?: Record<string, any>;
}

export class TriggerWorkflowDto {
  @IsObject()
  @IsOptional()
  payload?: Record<string, any>;
}

// ============================================================================
// INTERFACE DESIGNER DTOs
// ============================================================================
export class CreateInterfaceDto {
  @IsString()
  @IsNotEmpty()
  baseId!: string;

  @IsString()
  @IsNotEmpty()
  slug!: string;

  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsString()
  @IsOptional()
  icon?: string;

  @IsString()
  @IsOptional()
  spaceId?: string;

  @IsObject()
  @IsOptional()
  draftSchema?: Record<string, any>;
}

export class UpdateInterfaceDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsString()
  @IsOptional()
  icon?: string;

  @IsString()
  @IsOptional()
  slug?: string;
}

export class UpdateDraftSchemaDto {
  @IsObject()
  @IsNotEmpty()
  draftSchema!: Record<string, any>;
}

// ============================================================================
// DOCUMENTS WIKI DTOs
// ============================================================================
export class CreateDocumentDto {
  @IsString()
  @IsNotEmpty()
  baseId!: string;

  @IsString()
  @IsNotEmpty()
  title!: string;

  @IsString()
  @IsOptional()
  folderId?: string;

  @IsString()
  @IsOptional()
  icon?: string;

  @IsString()
  @IsOptional()
  coverImageUrl?: string;

  @IsObject()
  @IsOptional()
  contentJson?: Record<string, any>;

  @IsString()
  @IsOptional()
  contentMarkdown?: string;
}

export class UpdateDocumentDto {
  @IsString()
  @IsOptional()
  title?: string;

  @IsString()
  @IsOptional()
  folderId?: string;

  @IsString()
  @IsOptional()
  icon?: string;

  @IsString()
  @IsOptional()
  coverImageUrl?: string;

  @IsObject()
  @IsOptional()
  contentJson?: Record<string, any>;

  @IsString()
  @IsOptional()
  contentMarkdown?: string;
}

export class CreateCommentDto {
  @IsString()
  @IsNotEmpty()
  body!: string;

  @IsString()
  @IsOptional()
  inlineSelectionId?: string;

  @IsString()
  @IsOptional()
  quotedText?: string;

  @IsString()
  @IsOptional()
  parentCommentId?: string;
}

// ============================================================================
// BYOK LLM PROVIDERS DTOs
// ============================================================================
export class CreateLlmProviderDto {
  @IsString()
  @IsNotEmpty()
  provider!: string;

  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsString()
  @IsNotEmpty()
  defaultModel!: string;

  @IsString()
  @IsOptional()
  baseUrl?: string;

  @IsString()
  @IsOptional()
  apiKey?: string;

  @IsString()
  @IsOptional()
  spaceId?: string;

  @IsString()
  @IsOptional()
  baseId?: string;
}

export class UpdateLlmProviderDto {
  @IsString()
  @IsOptional()
  provider?: string;

  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  defaultModel?: string;

  @IsString()
  @IsOptional()
  baseUrl?: string;

  @IsString()
  @IsOptional()
  apiKey?: string;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}

export class LlmCompletionDto {
  @IsString()
  @IsNotEmpty()
  prompt!: string;

  @IsString()
  @IsOptional()
  systemPrompt?: string;

  @IsNumber()
  @IsOptional()
  temperature?: number;

  @IsNumber()
  @IsOptional()
  maxTokens?: number;
}

