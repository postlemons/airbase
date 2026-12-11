import { Injectable, Optional } from '@nestjs/common';
import type { Knex } from 'knex';
import { ClsService } from 'nestjs-cls';
import type { IClsStore } from '../../types/cls';
import { EnterpriseRlsService } from '../custom-enterprise/services/enterprise-rls.service';

export type IWrapViewQuery = {
  keepPrimaryKey?: boolean;
  viewId?: string;
};

export type IRecordReadQuerySource = {
  tableName: string;
  cteName: string;
  cteSql: string;
  enabledFieldIds?: string[];
};

@Injectable()
export class RecordPermissionService {
  constructor(
    @Optional()
    private readonly cls?: ClsService<IClsStore>,
    @Optional()
    private readonly enterpriseRls?: EnterpriseRlsService
  ) {}

  async getReadQuerySource(
    _tableId: string,
    _query?: IWrapViewQuery
  ): Promise<IRecordReadQuerySource | undefined> {
    return undefined;
  }

  async wrapView(
    tableId: string,
    builder: Knex.QueryBuilder,
    _query?: IWrapViewQuery
  ): Promise<{ viewCte?: string; builder: Knex.QueryBuilder; enabledFieldIds?: string[] }> {
    if (this.enterpriseRls) {
      const user = this.cls
        ? {
            id: this.cls.get('user.id'),
            email: this.cls.get('user.email'),
            isAdmin: Boolean(this.cls.get('user.isAdmin')),
          }
        : undefined;

      return this.enterpriseRls.wrapView(tableId, builder, user);
    }

    return {
      viewCte: undefined,
      builder,
    };
  }
}
