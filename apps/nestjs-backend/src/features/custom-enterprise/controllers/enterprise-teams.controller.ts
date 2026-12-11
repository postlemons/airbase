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
import { TeamsService } from '../services/teams.service';
import { EnterpriseAdminGuard } from '../guards/enterprise-admin.guard';
import { CreateTeamDto, UpdateTeamDto, AddTeamMemberDto } from './enterprise.dtos';

@Controller('api/enterprise/teams')
@UseGuards(EnterpriseAdminGuard)
@UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
export class EnterpriseTeamsController {
  constructor(private readonly teamsService: TeamsService) {}

  @Post()
  async createTeam(@Body() body: CreateTeamDto) {
    return this.teamsService.createTeam(body);
  }

  @Get()
  async getTeams(@Query('spaceId') spaceId?: string) {
    return this.teamsService.getTeams(spaceId);
  }

  @Get(':id')
  async getTeam(@Param('id') id: string) {
    return this.teamsService.getTeam(id);
  }

  @Patch(':id')
  async updateTeam(@Param('id') id: string, @Body() body: UpdateTeamDto) {
    return this.teamsService.updateTeam(id, body);
  }

  @Delete(':id')
  async deleteTeam(@Param('id') id: string) {
    await this.teamsService.deleteTeam(id);
    return { success: true };
  }

  @Post(':id/members')
  async addMember(@Param('id') id: string, @Body() body: AddTeamMemberDto) {
    await this.teamsService.addMember(id, body.userId, body.userEmail, body.role);
    return { success: true };
  }

  @Delete(':id/members/:userId')
  async removeMember(@Param('id') id: string, @Param('userId') userId: string) {
    await this.teamsService.removeMember(id, userId);
    return { success: true };
  }

  @Get(':id/members')
  async getMembers(@Param('id') id: string) {
    return this.teamsService.getMembers(id);
  }
}
