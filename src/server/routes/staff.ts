import { Hono } from 'hono';
import { z } from 'zod';
import type { StaffDTO, StaffJobRole } from '../../shared/types';
import type { AppVariables, Env } from '../env';
import { canAccessWorkshop, requireAuth, requireRoles } from '../middleware/auth';
import { writeAuditLog } from '../services/audit';

interface StaffRow {
  id: number;
  personnel_code: string;
  full_name: string;
  job_role: StaffJobRole;
  workshop_id: number;
  workshop_code: string;
  workshop_name: string;
  phone: string | null;
  is_active: number;
  is_sample: number;
  created_at: string;
  updated_at: string;
}

function mapStaff(row: StaffRow): StaffDTO {
  return {
    id: row.id,
    personnelCode: row.personnel_code,
    fullName: row.full_name,
    jobRole: row.job_role,
    workshopId: row.workshop_id,
    workshopCode: row.workshop_code,
    workshopName: row.workshop_name,
    phone: row.phone,
    isActive: row.is_active === 1,
    isSample: row.is_sample === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

const createStaffSchema = z.object({
  personnelCode: z.string().trim().min(2).max(30).regex(/^[A-Za-z0-9_-]+$/),
  fullName: z.string().trim().min(2).max(80),
  jobRole: z.enum(['DRILLER', 'ASSISTANT', 'SUPERVISOR', 'INSPECTOR', 'OTHER']),
  workshopId: z.number().int().positive(),
  phone: z.string().trim().max(24).nullable().optional(),
  isSample: z.boolean().optional()
});

const statusStaffSchema = z.object({
  isActive: z.boolean(),
  reason: z.string().trim().min(5).max(300)
});

export const staffRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

staffRoutes.get('/', requireAuth, async (c) => {
  const user = c.get('currentUser');
  if (!user) return c.json({ error: 'AUTH_REQUIRED' }, 401);

  const db = c.get('db');
  const rows =
    user.scopeType === 'ALL'
      ? await db.all<StaffRow>(
          `SELECT s.*, w.code AS workshop_code, w.name AS workshop_name
           FROM staff s INNER JOIN workshops w ON w.id = s.workshop_id
           ORDER BY s.id ASC`
        )
      : await db.all<StaffRow>(
          `SELECT s.*, w.code AS workshop_code, w.name AS workshop_name
           FROM staff s INNER JOIN workshops w ON w.id = s.workshop_id
           WHERE s.workshop_id = ?
           ORDER BY s.id ASC`,
          [user.workshopId]
        );

  return c.json({ staff: rows.map(mapStaff) });
});

staffRoutes.post('/', requireRoles('ADM', 'DMGR', 'DSUP', 'EXP', 'MINE', 'CEO'), async (c) => {
  const user = c.get('currentUser');
  if (!user) return c.json({ error: 'AUTH_REQUIRED' }, 401);

  const body = await c.req.json().catch(() => null);
  const parsed = createStaffSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: 'VALIDATION_ERROR', message: 'اطلاعات پرسنل معتبر نیست.', details: parsed.error.flatten() },
      400
    );
  }

  if (!canAccessWorkshop(user, parsed.data.workshopId)) {
    return c.json({ error: 'FORBIDDEN_WORKSHOP_SCOPE', message: 'ثبت پرسنل برای کارگاه دیگر مجاز نیست.' }, 403);
  }

  const db = c.get('db');
  const ws = await db.first<{ id: number }>('SELECT id FROM workshops WHERE id = ?', [parsed.data.workshopId]);
  if (!ws) return c.json({ error: 'WORKSHOP_NOT_FOUND', message: 'کارگاه انتخابی وجود ندارد.' }, 400);

  const code = parsed.data.personnelCode.toUpperCase();
  const dup = await db.first<{ id: number }>(
    'SELECT id FROM staff WHERE personnel_code = ? COLLATE NOCASE',
    [code]
  );
  if (dup) {
    return c.json(
      { error: 'DUPLICATE_PERSONNEL_CODE', message: 'کد پرسنلی تکراری است و بازنویسی مجاز نیست.' },
      409
    );
  }

  const res = await db.run(
    `INSERT INTO staff (personnel_code, full_name, job_role, workshop_id, phone, is_active, is_sample)
     VALUES (?, ?, ?, ?, ?, 1, ?)`,
    [
      code,
      parsed.data.fullName,
      parsed.data.jobRole,
      parsed.data.workshopId,
      parsed.data.phone ?? null,
      parsed.data.isSample ? 1 : 0
    ]
  );

  const created = await db.first<StaffRow>(
    `SELECT s.*, w.code AS workshop_code, w.name AS workshop_name
     FROM staff s INNER JOIN workshops w ON w.id = s.workshop_id WHERE s.id = ?`,
    [res.lastRowId]
  );
  if (!created) return c.json({ error: 'CREATE_FAILED' }, 500);

  const dto = mapStaff(created);
  await writeAuditLog(db, {
    actorUserId: user.id,
    actorFullName: user.fullName,
    actorRole: user.roleCode,
    impersonatedByUserId: user.impersonation?.adminUserId ?? null,
    action: 'STAFF_CREATED',
    entityType: 'staff',
    entityId: dto.id,
    after: dto
  });

  return c.json({ member: dto }, 201);
});

staffRoutes.patch('/:id/status', requireRoles('ADM', 'DMGR', 'DSUP', 'EXP', 'MINE', 'CEO'), async (c) => {
  const user = c.get('currentUser');
  if (!user) return c.json({ error: 'AUTH_REQUIRED' }, 401);

  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'INVALID_ID' }, 400);

  const body = await c.req.json().catch(() => null);
  const parsed = statusStaffSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'VALIDATION_ERROR', message: 'دلیل معتبر برای تغییر وضعیت الزامی است.' }, 400);
  }

  const db = c.get('db');
  const before = await db.first<{ id: number; workshop_id: number; is_active: number }>(
    'SELECT id, workshop_id, is_active FROM staff WHERE id = ?',
    [id]
  );
  if (!before) return c.json({ error: 'NOT_FOUND', message: 'پرسنل یافت نشد.' }, 404);
  if (!canAccessWorkshop(user, before.workshop_id)) {
    return c.json({ error: 'FORBIDDEN_WORKSHOP_SCOPE', message: 'دسترسی به این کارگاه مجاز نیست.' }, 403);
  }

  const nowIso = new Date().toISOString();
  await db.run('UPDATE staff SET is_active = ?, updated_at = ? WHERE id = ?', [
    parsed.data.isActive ? 1 : 0,
    nowIso,
    id
  ]);

  await writeAuditLog(db, {
    actorUserId: user.id,
    actorFullName: user.fullName,
    actorRole: user.roleCode,
    impersonatedByUserId: user.impersonation?.adminUserId ?? null,
    action: 'STAFF_STATUS_CHANGED',
    entityType: 'staff',
    entityId: id,
    before: { isActive: before.is_active === 1 },
    after: { isActive: parsed.data.isActive },
    reason: parsed.data.reason
  });

  return c.json({ ok: true, isActive: parsed.data.isActive });
});