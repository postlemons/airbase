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
import { DocumentsService } from '../services/documents.service';
import { EnterpriseAdminGuard } from '../guards/enterprise-admin.guard';
import {
  CreateDocumentDto,
  UpdateDocumentDto,
  CreateCommentDto,
} from './enterprise.dtos';

@Controller('api/enterprise/documents')
@UseGuards(EnterpriseAdminGuard)
@UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
export class EnterpriseDocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Post()
  async createDocument(@Body() body: CreateDocumentDto, @Req() req?: any) {
    const user = req?.user;
    return this.documentsService.createDocument({
      baseId: body.baseId,
      title: body.title,
      folderId: body.folderId,
      icon: body.icon,
      coverImageUrl: body.coverImageUrl,
      contentJson: body.contentJson,
      contentMarkdown: body.contentMarkdown,
      userId: user?.id,
    });
  }

  @Get()
  async listDocuments(
    @Query('baseId') baseId: string,
    @Query('folderId') folderId?: string
  ) {
    return this.documentsService.listDocuments(baseId, folderId);
  }

  @Get(':id')
  async getDocument(@Param('id') id: string) {
    return this.documentsService.getDocumentById(id);
  }

  @Put(':id')
  async updateDocument(
    @Param('id') id: string,
    @Body() body: UpdateDocumentDto,
    @Req() req?: any
  ) {
    const user = req?.user;
    return this.documentsService.updateDocument(id, body, user?.id);
  }

  @Delete(':id')
  async deleteDocument(@Param('id') id: string) {
    return this.documentsService.deleteDocument(id);
  }

  // Revision History Endpoints
  @Get(':id/revisions')
  async listRevisions(@Param('id') id: string) {
    return this.documentsService.listRevisions(id);
  }

  @Post(':id/revisions/:revisionId/revert')
  async revertRevision(
    @Param('id') id: string,
    @Param('revisionId') revisionId: string,
    @Req() req?: any
  ) {
    const user = req?.user;
    return this.documentsService.revertRevision(id, revisionId, user?.id);
  }

  // Comments Endpoints
  @Get(':id/comments')
  async listComments(@Param('id') id: string) {
    return this.documentsService.listComments(id);
  }

  @Post(':id/comments')
  async addComment(
    @Param('id') id: string,
    @Body() body: CreateCommentDto,
    @Req() req?: any
  ) {
    const userId = req?.user?.id || req?.id || 'usr_anonymous';
    const userEmail = req?.user?.email || req?.email;
    return this.documentsService.addComment(
      id,
      body,
      userId,
      userEmail
    );
  }

  @Post('comments/:commentId/resolve')
  async resolveComment(@Param('commentId') commentId: string, @Req() req?: any) {
    const userId = req?.user?.id || req?.id || 'usr_anonymous';
    return this.documentsService.resolveComment(commentId, userId);
  }
}
