import { Hono } from 'hono';
import { z } from 'zod';
import { ROLE_META, type AuthUserDTO, type Pillar, type RoleCode, type ScopeType } from '../../shared/types';
import type { AppVariables, Env } from '../env';
import { requireRoles } from '../middleware/auth';
import { writeAuditLog } from '../services/audit';
import { hashPassword } from '../services/crypto';

const roleCodes = ['TECH', 'DSUP', 'DMGR', 'INSP', 'SLDR', 'SMGR', 'EXP', 'MINE', 'CEO', 'ADM'] as const;

const createUserSchema = z.object({
  username: z.string().trim().min(3).max(40).regex(/^[a-zA-Z0-9._-]+$/),
  employeeCode: z.string().trim().min(2).max(30),
  fullName: z.string().trim().min(2).max(80),
  password: z.string().min(8).max(128),
  roleCode: z.enum(roleCodes),
  scopeType: z.enum(['ALL', 'WORKSHOP']).optional(),
  workshopId: z.number().int().positive().nullable().optional()
});

const statusSchema = z.object({
  isActive: z.boolean(),
  reason: z.string().trim().min(3).max(250)
});

interface UserListRow {
  id: number;
  username: string;
  employee_code: string;
  full_name: string;
  role_code: RoleCode;
  pillar: Pillar;
  scope_type: ScopeType;
  workshop_id: number | null;
  workshop_code: string | null;
  workshop_name: string | null;
  is_active: number;
}

function mapUserPublic(row: UserListRow): AuthUserDTO {
  return {
    id: row.id,
    username: row.username,
    employeeCode: row.employee_code,
    fullName: row.full_name,
    roleCode: row.role_code,
    roleTitleFa: ROLE_META[row.role_code].titleFa,
    pillar: row.pillar,
    scopeType: row.scope_type,
    workshopId: row.workshop_id,
    workshopCode: row.workshop_code,
    workshopName: row.workshop_name,
    isActive: row.is_active === 1,
    impersonation: null
  };
}

export const userRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

userRoutes.get('/', requireRoles('ADM'), async (c) => {
  const db = c.get('db');
  const rows = await db.all<UserListRow>(
    `SELECT u.id, u.username, u.employee_code, u.full_name, u.role_code,
            u.pillar, u.scope_type, u.workshop_id, u.is_active,
            w.code AS workshop_code, w.name AS workshop_name
     FROM users u
     LEFT JOIN workshops w ON w.id = u.workshop_id
     ORDER BY u.id ASC`
  );
  return c.json({ users: rows.map(mapUserPublic) });
});

userRoutes.post('/', requireRoles('ADM'), async (c) => {
  const actor = c.get('currentUser');
  if (!actor) return c.json({ error: 'AUTH_REQUIRED' }, 401);

  const body = await c.req.json().catch(() => null);
  const parsed = createUserSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: 'VALIDATION_ERROR', message: 'مشخصات حساب فردی معتبر نیست.', details: parsed.error.flatten() },
      400
    );
  }

  const meta = ROLE_META[parsed.data.roleCode];
  const scopeType: ScopeType = parsed.data.scopeType ?? meta.defaultScope;
  const workshopId = scopeType === 'WORKSHOP' ? (parsed.data.workshopId ?? null) : null;

  if (scopeType === 'WORKSHOP' && workshopId === null) {
    return c.json(
      { error: 'WORKSHOP_REQUIRED', message: 'برای نقش دارای محدوده کارگاهی، انتخاب کارگاه الزامی است.' },
      400
    );
  }

  const db = c.get('db');
  if (workshopId !== null) {
    const ws = await db.first<{ id: number }>('SELECT id FROM workshops WHERE id = ?', [workshopId]);
    if (!ws) {
      return c.json({ error: 'WORKSHOP_NOT_FOUND', message: 'کارگاه انتخابی وجود ندارد.' }, 400);
    }
  }

  const dup = await db.first<{ id: number }>(
    'SELECT id FROM users WHERE username = ? COLLATE NOCASE OR employee_code = ? COLLATE NOCASE',
    [parsed.data.username, parsed.data.employeeCode]
  );
  if (dup) {
    return c.json(
      { error: 'DUPLICATE_USER', message: 'نام کاربری یا کد پرسنلی تکراری است.' },
      409
    );
  }

  const { hash, salt } = await hashPassword(parsed.data.password);
  const res = await db.run(
    `INSERT INTO users (
      username, employee_code, full_name, password_hash, password_salt,
      role_code, pillar, scope_type, workshop_id, is_active
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    [
      parsed.data.username,
      parsed.data.employeeCode,
      parsed.data.fullName,
      hash,
      salt,
      parsed.data.roleCode,
      meta.pillar,
      scopeType,
      workshopId
    ]
  );

  const created = await db.first<UserListRow>(
    `SELECT u.id, u.username, u.employee_code, u.full_name, u.role_code,
            u.pillar, u.scope_type, u.workshop_id, u.is_active,
            w.code AS workshop_code, w.name AS workshop_name
     FROM users u
     LEFT JOIN workshops w ON w.id = u.workshop_id
     WHERE u.id = ?`,
    [res.lastRowId]
  );
  if (!created) return c.json({ error: 'CREATE_FAILED' }, 500);

  const dto = mapUserPublic(created);
  await writeAuditLog(db, {
    actorUserId: actor.id,
    actorFullName: actor.fullName,
    actorRole: actor.roleCode,
    impersonatedByUserId: actor.impersonation?.adminUserId ?? null,
    action: 'USER_CREATED',
    entityType: 'user',
    entityId: dto.id,
    after: dto
  });

  return c.json({ user: dto }, 201);
});

userRoutes.patch('/:id/status', requireRoles('ADM'), async (c) => {
  const actor = c.get('currentUser');
  if (!actor) return c.json({ error: 'AUTH_REQUIRED' }, 401);

  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id) || id <= 0) {
    return c.json({ error: 'INVALID_ID', message: 'شناسه کاربر نامعتبر است.' }, 400);
  }
  if (id === actor.id) {
    return c.json({ error: 'SELF_DEACTIVATE_FORBIDDEN', message: 'غیرفعال کردن حساب خودتان مجاز نیست.' }, 400);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = statusSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'VALIDATION_ERROR', message: 'دلیل معتبر برای تغییر وضعیت الزامی است.' }, 400);
  }

  const db = c.get('db');
  const existing = await db.first<{ id: number; username: string; is_active: number }>(
    'SELECT id, username, is_active FROM users WHERE id = ?',
    [id]
  );
  if (!existing) {
    return c.json({ error: 'NOT_FOUND', message: 'کاربر یافت نشد.' }, 404);
  }

  const nowIso = new Date().toISOString();
  await db.run('UPDATE users SET is_active = ?, updated_at = ? WHERE id = ?', [
    parsed.data.isActive ? 1 : 0,
    nowIso,
    id
  ]);

  if (!parsed.data.isActive) {
    await db.run('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', [
      nowIso,
      id
    ]);
  }

  await writeAuditLog(db, {
    actorUserId: actor.id,
    actorFullName: actor.fullName,
    actorRole: actor.roleCode,
    impersonatedByUserId: actor.impersonation?.adminUserId ?? null,
    action: 'USER_STATUS_CHANGED',
    entityType: 'user',
    entityId: id,
    before: { isActive: existing.is_active === 1 },
    after: { isActive: parsed.data.isActive },
    reason: parsed.data.reason
  });

  return c.json({ ok: true, isActive: parsed.data.isActive });
});