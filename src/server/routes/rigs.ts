import { Hono } from 'hono';
import { z } from 'zod';
import type { RigDTO } from '../../shared/types';
import type { AppVariables, Env } from '../env';
import { canAccessWorkshop, requireAuth, requireRoles } from '../middleware/auth';
import { writeAuditLog } from '../services/audit';

interface RigRow {
  id: number;
  rig_code: string;
  name: string;
  model: string | null;
  current_workshop_id: number;
  workshop_code: string;
  workshop_name: string;
  is_active: number;
  is_sample: number;
  created_at: string;
  updated_at: string;
}

function mapRig(row: RigRow): RigDTO {
  return {
    id: row.id,
    rigCode: row.rig_code,
    name: row.name,
    model: row.model,
    currentWorkshopId: row.current_workshop_id,
    workshopCode: row.workshop_code,
    workshopName: row.workshop_name,
    isActive: row.is_active === 1,
    isSample: row.is_sample === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

const createRigSchema = z.object({
  rigCode: z.string().trim().min(2).max(24).regex(/^[A-Za-z0-9_-]+$/),
  name: z.string().trim().min(2).max(100),
  model: z.string().trim().max(80).nullable().optional(),
  workshopId: z.number().int().positive(),
  isSample: z.boolean().optional()
});

const moveRigSchema = z.object({
  targetWorkshopId: z.number().int().positive(),
  reason: z.string().trim().min(5).max(300)
});

const statusRigSchema = z.object({
  isActive: z.boolean(),
  reason: z.string().trim().min(5).max(300)
});

export const rigRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

rigRoutes.get('/', requireAuth, async (c) => {
  const user = c.get('currentUser');
  if (!user) return c.json({ error: 'AUTH_REQUIRED' }, 401);

  const db = c.get('db');
  const rows =
    user.scopeType === 'ALL'
      ? await db.all<RigRow>(
          `SELECT r.*, w.code AS workshop_code, w.name AS workshop_name
           FROM rigs r
           INNER JOIN workshops w ON w.id = r.current_workshop_id
           ORDER BY r.id ASC`
        )
      : await db.all<RigRow>(
          `SELECT r.*, w.code AS workshop_code, w.name AS workshop_name
           FROM rigs r
           INNER JOIN workshops w ON w.id = r.current_workshop_id
           WHERE r.current_workshop_id = ?
           ORDER BY r.id ASC`,
          [user.workshopId]
        );

  return c.json({ rigs: rows.map(mapRig) });
});

rigRoutes.post('/', requireRoles('ADM', 'DMGR', 'EXP', 'MINE', 'CEO'), async (c) => {
  const user = c.get('currentUser');
  if (!user) return c.json({ error: 'AUTH_REQUIRED' }, 401);

  const body = await c.req.json().catch(() => null);
  const parsed = createRigSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: 'VALIDATION_ERROR', message: 'اطلاعات دستگاه حفاری معتبر نیست.', details: parsed.error.flatten() },
      400
    );
  }

  if (!canAccessWorkshop(user, parsed.data.workshopId)) {
    return c.json({ error: 'FORBIDDEN_WORKSHOP_SCOPE', message: 'دسترسی به این کارگاه مجاز نیست.' }, 403);
  }

  const db = c.get('db');
  const ws = await db.first<{ id: number }>('SELECT id FROM workshops WHERE id = ?', [parsed.data.workshopId]);
  if (!ws) {
    return c.json({ error: 'WORKSHOP_NOT_FOUND', message: 'کارگاه انتخابی وجود ندارد.' }, 400);
  }

  const code = parsed.data.rigCode.toUpperCase();
  const dup = await db.first<{ id: number }>('SELECT id FROM rigs WHERE rig_code = ? COLLATE NOCASE', [code]);
  if (dup) {
    return c.json(
      { error: 'DUPLICATE_RIG_CODE', message: 'کد دستگاه تکراری است و بازنویسی مجاز نیست.' },
      409
    );
  }

  const res = await db.run(
    `INSERT INTO rigs (rig_code, name, model, current_workshop_id, is_active, is_sample)
     VALUES (?, ?, ?, ?, 1, ?)`,
    [code, parsed.data.name, parsed.data.model ?? null, parsed.data.workshopId, parsed.data.isSample ? 1 : 0]
  );

  await db.run(
    `INSERT INTO rig_workshop_history (rig_id, workshop_id, moved_by_user_id, reason)
     VALUES (?, ?, ?, ?)`,
    [res.lastRowId, parsed.data.workshopId, user.id, 'تخصیص اولیه هنگام ثبت دستگاه']
  );

  const created = await db.first<RigRow>(
    `SELECT r.*, w.code AS workshop_code, w.name AS workshop_name
     FROM rigs r INNER JOIN workshops w ON w.id = r.current_workshop_id WHERE r.id = ?`,
    [res.lastRowId]
  );
  if (!created) return c.json({ error: 'CREATE_FAILED' }, 500);

  const dto = mapRig(created);
  await writeAuditLog(db, {
    actorUserId: user.id,
    actorFullName: user.fullName,
    actorRole: user.roleCode,
    impersonatedByUserId: user.impersonation?.adminUserId ?? null,
    action: 'RIG_CREATED',
    entityType: 'rig',
    entityId: dto.id,
    after: dto
  });

  return c.json({ rig: dto }, 201);
});

rigRoutes.post('/:id/move', requireRoles('ADM', 'DMGR', 'EXP', 'MINE', 'CEO'), async (c) => {
  const user = c.get('currentUser');
  if (!user) return c.json({ error: 'AUTH_REQUIRED' }, 401);

  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'INVALID_ID' }, 400);

  const body = await c.req.json().catch(() => null);
  const parsed = moveRigSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'VALIDATION_ERROR', message: 'کارگاه مقصد و دلیل معتبر (حداقل ۵ کاراکتر) الزامی است.' }, 400);
  }

  const db = c.get('db');
  const existing = await db.first<RigRow>(
    `SELECT r.*, w.code AS workshop_code, w.name AS workshop_name
     FROM rigs r INNER JOIN workshops w ON w.id = r.current_workshop_id WHERE r.id = ?`,
    [id]
  );
  if (!existing) return c.json({ error: 'NOT_FOUND', message: 'دستگاه یافت نشد.' }, 404);
  if (existing.current_workshop_id === parsed.data.targetWorkshopId) {
    return c.json({ error: 'SAME_WORKSHOP', message: 'دستگاه هم‌اکنون در همین کارگاه است.' }, 400);
  }

  const ws = await db.first<{ id: number }>('SELECT id FROM workshops WHERE id = ?', [parsed.data.targetWorkshopId]);
  if (!ws) return c.json({ error: 'WORKSHOP_NOT_FOUND', message: 'کارگاه مقصد وجود ندارد.' }, 400);

  const nowIso = new Date().toISOString();
  await db.batch([
    {
      sql: 'UPDATE rig_workshop_history SET assigned_to = ? WHERE rig_id = ? AND assigned_to IS NULL',
      params: [nowIso, id]
    },
    {
      sql: 'INSERT INTO rig_workshop_history (rig_id, workshop_id, moved_by_user_id, assigned_from, reason) VALUES (?, ?, ?, ?, ?)',
      params: [id, parsed.data.targetWorkshopId, user.id, nowIso, parsed.data.reason]
    },
    {
      sql: 'UPDATE rigs SET current_workshop_id = ?, updated_at = ? WHERE id = ?',
      params: [parsed.data.targetWorkshopId, nowIso, id]
    }
  ]);

  const updated = await db.first<RigRow>(
    `SELECT r.*, w.code AS workshop_code, w.name AS workshop_name
     FROM rigs r INNER JOIN workshops w ON w.id = r.current_workshop_id WHERE r.id = ?`,
    [id]
  );
  if (!updated) return c.json({ error: 'UPDATE_FAILED' }, 500);

  const dto = mapRig(updated);
  await writeAuditLog(db, {
    actorUserId: user.id,
    actorFullName: user.fullName,
    actorRole: user.roleCode,
    impersonatedByUserId: user.impersonation?.adminUserId ?? null,
    action: 'RIG_MOVED_WORKSHOP',
    entityType: 'rig',
    entityId: id,
    before: { workshopId: existing.current_workshop_id, workshopCode: existing.workshop_code },
    after: { workshopId: dto.currentWorkshopId, workshopCode: dto.workshopCode },
    reason: parsed.data.reason
  });

  return c.json({ rig: dto });
});

rigRoutes.patch('/:id/status', requireRoles('ADM', 'DMGR', 'EXP', 'MINE', 'CEO'), async (c) => {
  const user = c.get('currentUser');
  if (!user) return c.json({ error: 'AUTH_REQUIRED' }, 401);

  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'INVALID_ID' }, 400);

  const body = await c.req.json().catch(() => null);
  const parsed = statusRigSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'VALIDATION_ERROR', message: 'دلیل معتبر برای تغییر وضعیت الزامی است.' }, 400);
  }

  const db = c.get('db');
  const before = await db.first<{ id: number; is_active: number }>('SELECT id, is_active FROM rigs WHERE id = ?', [id]);
  if (!before) return c.json({ error: 'NOT_FOUND', message: 'دستگاه یافت نشد.' }, 404);

  const nowIso = new Date().toISOString();
  await db.run('UPDATE rigs SET is_active = ?, updated_at = ? WHERE id = ?', [
    parsed.data.isActive ? 1 : 0,
    nowIso,
    id
  ]);

  await writeAuditLog(db, {
    actorUserId: user.id,
    actorFullName: user.fullName,
    actorRole: user.roleCode,
    impersonatedByUserId: user.impersonation?.adminUserId ?? null,
    action: 'RIG_STATUS_CHANGED',
    entityType: 'rig',
    entityId: id,
    before: { isActive: before.is_active === 1 },
    after: { isActive: parsed.data.isActive },
    reason: parsed.data.reason
  });

  return c.json({ ok: true, isActive: parsed.data.isActive });
});