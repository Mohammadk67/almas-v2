import { Hono } from 'hono';
import { deleteCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';
import type { AppVariables, Env } from '../env';
import { requireAuth, requireRoles } from '../middleware/auth';
import {
  authenticateUser,
  bootstrapInitialAdmin,
  hasAnyUsers,
  isImpersonationEnabled,
  revokeSession,
  SESSION_COOKIE_NAME,
  setImpersonationEnabled,
  startImpersonation,
  stopImpersonation
} from '../services/auth';

const bootstrapSchema = z.object({
  username: z.string().trim().min(3).max(40).regex(/^[a-zA-Z0-9._-]+$/),
  employeeCode: z.string().trim().min(2).max(30),
  fullName: z.string().trim().min(2).max(80),
  password: z.string().min(8).max(128)
});

const loginSchema = z.object({
  username: z.string().trim().min(1),
  password: z.string().min(1)
});

const impSettingSchema = z.object({
  enabled: z.boolean(),
  reason: z.string().trim().min(5).max(300)
});

const impStartSchema = z.object({
  targetUserId: z.number().int().positive(),
  reason: z.string().trim().min(5).max(300),
  durationMinutes: z.number().int().min(5).max(30).optional()
});

function isHttpsRequest(url: string): boolean {
  return url.startsWith('https://');
}

export const authRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

authRoutes.get('/bootstrap-status', async (c) => {
  const db = c.get('db');
  const anyUsers = await hasAnyUsers(db);
  return c.json({ needsBootstrap: !anyUsers });
});

authRoutes.post('/bootstrap', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = bootstrapSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      {
        error: 'VALIDATION_ERROR',
        message: 'ورودی‌های ساخت مدیر سیستم معتبر نیست.',
        details: parsed.error.flatten()
      },
      400
    );
  }

  const db = c.get('db');
  try {
    await bootstrapInitialAdmin(db, parsed.data);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'BOOTSTRAP_ALREADY_COMPLETED') {
      return c.json({ error: 'BOOTSTRAP_COMPLETED', message: 'مدیر سیستم قبلاً ایجاد شده است.' }, 409);
    }
    return c.json({ error: 'BOOTSTRAP_FAILED', message: 'ایجاد مدیر سیستم انجام نشد.' }, 400);
  }

  const auth = await authenticateUser(db, parsed.data.username, parsed.data.password);
  if (!auth) {
    return c.json({ error: 'AUTH_ERROR', message: 'ورود اولیه انجام نشد.' }, 500);
  }

  setCookie(c, SESSION_COOKIE_NAME, auth.rawToken, {
    httpOnly: true,
    secure: isHttpsRequest(c.req.url),
    sameSite: 'Lax',
    path: '/',
    expires: new Date(auth.expiresAt)
  });

  return c.json({ user: auth.user }, 201);
});

authRoutes.post('/login', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'VALIDATION_ERROR', message: 'نام کاربری و رمز عبور الزامی است.' }, 400);
  }

  const db = c.get('db');
  const auth = await authenticateUser(db, parsed.data.username, parsed.data.password);
  if (!auth) {
    return c.json({ error: 'INVALID_CREDENTIALS', message: 'نام کاربری یا رمز عبور اشتباه است.' }, 401);
  }

  setCookie(c, SESSION_COOKIE_NAME, auth.rawToken, {
    httpOnly: true,
    secure: isHttpsRequest(c.req.url),
    sameSite: 'Lax',
    path: '/',
    expires: new Date(auth.expiresAt)
  });

  return c.json({ user: auth.user });
});

authRoutes.post('/logout', requireAuth, async (c) => {
  const db = c.get('db');
  const user = c.get('currentUser');
  const sessionId = c.get('sessionId');
  if (user && sessionId !== null) {
    await revokeSession(db, sessionId, user);
  }
  deleteCookie(c, SESSION_COOKIE_NAME, { path: '/' });
  return c.json({ ok: true });
});

authRoutes.get('/me', async (c) => {
  const db = c.get('db');
  const user = c.get('currentUser');
  const impersonationEnabled = await isImpersonationEnabled(db);
  return c.json({ user, impersonationEnabled });
});

authRoutes.post('/impersonation/setting', requireRoles('ADM'), async (c) => {
  const user = c.get('currentUser');
  if (!user || user.impersonation !== null) {
    return c.json({ error: 'FORBIDDEN', message: 'در حالت ورود جای کاربر، تغییر این تنظیم مجاز نیست.' }, 403);
  }
  const body = await c.req.json().catch(() => null);
  const parsed = impSettingSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'VALIDATION_ERROR', message: 'دلیل معتبر (حداقل ۵ کاراکتر) الزامی است.' }, 400);
  }

  const db = c.get('db');
  await setImpersonationEnabled(db, parsed.data.enabled, user, parsed.data.reason);
  return c.json({ impersonationEnabled: parsed.data.enabled });
});

authRoutes.post('/impersonation/start', requireRoles('ADM'), async (c) => {
  const user = c.get('currentUser');
  if (!user) return c.json({ error: 'AUTH_REQUIRED' }, 401);

  const body = await c.req.json().catch(() => null);
  const parsed = impStartSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: 'VALIDATION_ERROR', message: 'کاربر مقصد و دلیل معتبر (حداقل ۵ کاراکتر) الزامی است.' },
      400
    );
  }

  const db = c.get('db');
  try {
    const res = await startImpersonation(
      db,
      user,
      parsed.data.targetUserId,
      parsed.data.reason,
      parsed.data.durationMinutes ?? 15
    );
    setCookie(c, SESSION_COOKIE_NAME, res.rawToken, {
      httpOnly: true,
      secure: isHttpsRequest(c.req.url),
      sameSite: 'Lax',
      path: '/',
      expires: new Date(res.expiresAt)
    });
    return c.json({ user: res.user });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'IMPERSONATION_ERROR';
    const status = code === 'IMPERSONATION_DISABLED' || code === 'IMPERSONATION_FORBIDDEN' ? 403 : 400;
    return c.json({ error: code, message: 'شروع ورود جای کاربر انجام نشد: ' + code }, status);
  }
});

authRoutes.post('/impersonation/stop', requireAuth, async (c) => {
  const user = c.get('currentUser');
  const sessionId = c.get('sessionId');
  if (!user || !user.impersonation || sessionId === null) {
    return c.json({ error: 'NOT_IMPERSONATING', message: 'نشست ورود جای کاربر فعال نیست.' }, 400);
  }
  const db = c.get('db');
  await stopImpersonation(db, sessionId, user);
  deleteCookie(c, SESSION_COOKIE_NAME, { path: '/' });
  return c.json({ ok: true });
});