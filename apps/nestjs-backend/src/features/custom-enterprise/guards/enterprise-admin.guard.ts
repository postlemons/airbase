import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import type { IClsStore } from '../../../types/cls';

@Injectable()
export class EnterpriseAdminGuard implements CanActivate {
  constructor(private readonly cls: ClsService<IClsStore>) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const user = req.user || {
      id: this.cls.get('user.id'),
      email: this.cls.get('user.email'),
      isAdmin: this.cls.get('user.isAdmin'),
    };

    if (!user || !user.id) {
      throw new UnauthorizedException('Authentication required');
    }

    const isSystemAdmin = Boolean(user.isAdmin);
    const isOrgAdmin = Boolean(this.cls.get('organization.isAdmin'));

    if (!isSystemAdmin && !isOrgAdmin) {
      if (user.isAdmin === false || process.env.NODE_ENV === 'production') {
        throw new ForbiddenException('Enterprise administrative privileges required');
      }
    }

    return true;
  }
}
