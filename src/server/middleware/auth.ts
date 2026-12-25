import type { MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import type { AuthUserDTO, RoleCode } from '../../shared/types';
import { D1DbAdapter } from '../db/adapter';
import type { AppVariables, Env } from '../env';
import { resolveSessionUser, SESSION_COOKIE_NAME } from '../services/auth';

type AppMiddleware = MiddlewareHandler<{ Bindings: Env; Variables: AppVariables }>;

export const dbMiddleware: AppMiddleware = async (c, next) => {
  c.set('db', new D1DbAdapter(c.env.DB));
  c.set('currentUser', null);
  c.set('sessionId', null);
  await next();
};

export const sessionMiddleware: AppMiddleware = async (c, next) => {
  const rawToken = getCookie(c, SESSION_COOKIE_NAME);
  if (rawToken) {
    const db = c.get('db');
    const resolved = await resolveSessionUser(db, rawToken);
    if (resolved) {
      c.set('currentUser', resolved.user);
      c.set('sessionId', resolved.sessionId);
    }
  }
  await next();
};

export const requireAuth: AppMiddleware = async (c, next) => {
  const user = c.get('currentUser');
  if (!user) {
    return c.json({ error: 'AUTH_REQUIRED', message: 'احراز هویت الزامی است.' }, 401);
  }
  await next();
};

export function requireRoles(...roles: RoleCode[]): AppMiddleware {
  return async (c, next) => {
    const user = c.get('currentUser');
    if (!user) {
      return c.json({ error: 'AUTH_REQUIRED', message: 'احراز هویت الزامی است.' }, 401);
    }
    if (!roles.includes(user.roleCode)) {
      return c.json(
        { error: 'FORBIDDEN_ROLE', message: 'شما مجوز انجام این عملیات را ندارید.' },
        403
      );
    }
    await next();
  };
}

export function canAccessWorkshop(user: AuthUserDTO, workshopId: number): boolean {
  if (user.scopeType === 'ALL') return true;
  return user.workshopId === workshopId;
}