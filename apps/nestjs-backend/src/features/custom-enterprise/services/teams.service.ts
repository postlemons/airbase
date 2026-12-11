import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { EnterpriseDbService } from '../database/enterprise-db.service';

export interface ITeam {
  id: string;
  spaceId?: string;
  parentTeamId?: string;
  name: string;
  description?: string;
  scimExternalId?: string;
  createdAt: string;
}

export interface ITeamMember {
  teamId: string;
  userId: string;
  userEmail?: string;
  role: string;
  createdAt: string;
}

@Injectable()
export class TeamsService {
  private readonly logger = new Logger(TeamsService.name);

  constructor(private readonly enterpriseDb: EnterpriseDbService) {}

  async createTeam(data: {
    name: string;
    description?: string;
    parentTeamId?: string;
    spaceId?: string;
    scimExternalId?: string;
  }): Promise<ITeam> {
    const db = this.enterpriseDb.db;

    if (data.parentTeamId) {
      const parent = await db('custom_teams').where({ id: data.parentTeamId }).first();
      if (!parent) {
        throw new NotFoundException(`Parent team with ID ${data.parentTeamId} not found`);
      }
    }

    const [team] = await db('custom_teams')
      .insert({
        name: data.name,
        description: data.description || null,
        parent_team_id: data.parentTeamId || null,
        space_id: data.spaceId || null,
        scim_external_id: data.scimExternalId || null,
      })
      .returning('*');

    return this.mapTeam(team);
  }

  async getTeams(spaceId?: string): Promise<ITeam[]> {
    const db = this.enterpriseDb.db;
    const query = db('custom_teams').orderBy('name', 'asc');
    if (spaceId) {
      query.where({ space_id: spaceId });
    }
    const rows = await query;
    return rows.map((r) => this.mapTeam(r));
  }

  async getTeam(teamId: string): Promise<ITeam> {
    const db = this.enterpriseDb.db;
    const team = await db('custom_teams').where({ id: teamId }).first();
    if (!team) {
      throw new NotFoundException(`Team ${teamId} not found`);
    }
    return this.mapTeam(team);
  }

  async updateTeam(
    teamId: string,
    data: { name?: string; description?: string; parentTeamId?: string }
  ): Promise<ITeam> {
    const db = this.enterpriseDb.db;
    const existing = await db('custom_teams').where({ id: teamId }).first();
    if (!existing) {
      throw new NotFoundException(`Team ${teamId} not found`);
    }

    if (data.parentTeamId !== undefined) {
      if (data.parentTeamId === teamId) {
        throw new BadRequestException('A team cannot be its own parent');
      }

      if (data.parentTeamId !== null) {
        // 1. Verify target parent team exists
        const parent = await db('custom_teams').where({ id: data.parentTeamId }).first();
        if (!parent) {
          throw new NotFoundException(`Parent team with ID ${data.parentTeamId} not found`);
        }

        // 2. Prevent cycles by walking up the ancestor hierarchy of the proposed parent
        let currentParentId: string | null = data.parentTeamId;
        const visited = new Set<string>([teamId]);
        while (currentParentId) {
          if (visited.has(currentParentId)) {
            throw new BadRequestException(
              'Cyclic team hierarchy detected: team cannot be a descendant of itself'
            );
          }
          visited.add(currentParentId);
          const parentRow: { parent_team_id?: string | null } | undefined = await db(
            'custom_teams'
          )
            .where({ id: currentParentId })
            .select('parent_team_id')
            .first();
          currentParentId = parentRow?.parent_team_id || null;
        }
      }
    }

    const [updated] = await db('custom_teams')
      .where({ id: teamId })
      .update({
        ...(data.name != null ? { name: data.name } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.parentTeamId !== undefined ? { parent_team_id: data.parentTeamId } : {}),
      })
      .returning('*');

    return this.mapTeam(updated);
  }

  async deleteTeam(teamId: string): Promise<void> {
    const db = this.enterpriseDb.db;
    const count = await db('custom_teams').where({ id: teamId }).del();
    if (!count) {
      throw new NotFoundException(`Team ${teamId} not found`);
    }
  }

  async addMember(teamId: string, userId: string, userEmail?: string, role = 'member'): Promise<void> {
    const db = this.enterpriseDb.db;
    await this.getTeam(teamId); // verifies existence

    await db('custom_team_members')
      .insert({
        team_id: teamId,
        user_id: userId,
        user_email: userEmail || null,
        role,
      })
      .onConflict(['team_id', 'user_id'])
      .merge({
        role,
        ...(userEmail ? { user_email: userEmail } : {}),
      });
  }

  async removeMember(teamId: string, userId: string): Promise<void> {
    const db = this.enterpriseDb.db;
    await db('custom_team_members').where({ team_id: teamId, user_id: userId }).del();
  }

  async getMembers(teamId: string): Promise<ITeamMember[]> {
    const db = this.enterpriseDb.db;
    const rows = await db('custom_team_members').where({ team_id: teamId }).orderBy('created_at', 'asc');
    return rows.map((r) => ({
      teamId: r.team_id,
      userId: r.user_id,
      userEmail: r.user_email,
      role: r.role,
      createdAt: r.created_at,
    }));
  }

  async getEffectiveUserTeamIds(userId: string): Promise<string[]> {
    const db = this.enterpriseDb.db;
    const res = await db.raw(
      `
      WITH RECURSIVE user_teams AS (
          SELECT tm.team_id
          FROM custom_team_members tm
          WHERE tm.user_id = ?
          UNION
          SELECT child.id AS team_id
          FROM user_teams ut
          JOIN custom_teams child ON child.parent_team_id = ut.team_id
      )
      SELECT DISTINCT team_id FROM user_teams;
      `,
      [userId]
    );
    const rows = res.rows || res;
    return rows.map((r: any) => String(r.team_id));
  }

  private mapTeam(row: any): ITeam {
    return {
      id: row.id,
      spaceId: row.space_id,
      parentTeamId: row.parent_team_id,
      name: row.name,
      description: row.description,
      scimExternalId: row.scim_external_id,
      createdAt: row.created_at,
    };
  }
}
