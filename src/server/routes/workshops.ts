import { Hono } from 'hono';
import { z } from 'zod';
import type { WorkshopDTO } from '../../shared/types';
import type { AppVariables, Env } from '../env';
import { canAccessWorkshop, requireAuth, requireRoles } from '../middleware/auth';
import { writeAuditLog } from '../services/audit';

interface WorkshopRow {
  id: number;
  code: string;
  name: string;
  is_active: number;
  is_sample: number;
  created_at: string;
  updated_at: string;
}

function mapWorkshop(row: WorkshopRow): WorkshopDTO {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    isActive: row.is_active === 1,
    isSample: row.is_sample === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

const createWorkshopSchema = z.object({
  code: z.string().trim().min(2).max(24).regex(/^[A-Za-z0-9_-]+$/),
  name: z.string().trim().min(2).max(120),
  isSample: z.boolean().optional()
});

const updateWorkshopSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  isActive: z.boolean().optional(),
  reason: z.string().trim().min(3).max(250).optional()
});

export const workshopRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

workshopRoutes.get('/', requireAuth, async (c) => {
  const user = c.get('currentUser');
  if (!user) return c.json({ error: 'AUTH_REQUIRED' }, 401);

  const db = c.get('db');
  const rows =
    user.scopeType === 'ALL'
      ? await db.all<WorkshopRow>('SELECT * FROM workshops ORDER BY id ASC')
      : await db.all<WorkshopRow>('SELECT * FROM workshops WHERE id = ? ORDER BY id ASC', [
          user.workshopId
        ]);

  return c.json({ workshops: rows.map(mapWorkshop) });
});

workshopRoutes.get('/:id', requireAuth, async (c) => {
  const user = c.get('currentUser');
  if (!user) return c.json({ error: 'AUTH_REQUIRED' }, 401);

  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id) || id <= 0) {
    return c.json({ error: 'INVALID_ID', message: 'شناسه کارگاه نامعتبر است.' }, 400);
  }

  if (!canAccessWorkshop(user, id)) {
    return c.json(
      { error: 'FORBIDDEN_WORKSHOP_SCOPE', message: 'دسترسی شما به داده‌های این کارگاه مجاز نیست.' },
      403
    );
  }

  const db = c.get('db');
  const row = await db.first<WorkshopRow>('SELECT * FROM workshops WHERE id = ?', [id]);
  if (!row) {
    return c.json({ error: 'NOT_FOUND', message: 'کارگاه یافت نشد.' }, 404);
  }

  return c.json({ workshop: mapWorkshop(row) });
});

workshopRoutes.post('/', requireRoles('ADM'), async (c) => {
  const user = c.get('currentUser');
  if (!user) return c.json({ error: 'AUTH_REQUIRED' }, 401);

  const body = await c.req.json().catch(() => null);
  const parsed = createWorkshopSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: 'VALIDATION_ERROR', message: 'کد و نام کارگاه معتبر نیست.', details: parsed.error.flatten() },
      400
    );
  }

  const db = c.get('db');
  const normalizedCode = parsed.data.code.toUpperCase();
  const existing = await db.first<{ id: number }>(
    'SELECT id FROM workshops WHERE code = ? COLLATE NOCASE',
    [normalizedCode]
  );
  if (existing) {
    return c.json(
      { error: 'DUPLICATE_WORKSHOP_CODE', message: 'کد کارگاه تکراری است و بازنویسی مجاز نیست.' },
      409
    );
  }

  const res = await db.run(
    'INSERT INTO workshops (code, name, is_active, is_sample) VALUES (?, ?, 1, ?)',
    [normalizedCode, parsed.data.name, parsed.data.isSample ? 1 : 0]
  );

  const created = await db.first<WorkshopRow>('SELECT * FROM workshops WHERE id = ?', [res.lastRowId]);
  if (!created) return c.json({ error: 'CREATE_FAILED' }, 500);

  const dto = mapWorkshop(created);
  await writeAuditLog(db, {
    actorUserId: user.id,
    actorFullName: user.fullName,
    actorRole: user.roleCode,
    impersonatedByUserId: user.impersonation?.adminUserId ?? null,
    action: 'WORKSHOP_CREATED',
    entityType: 'workshop',
    entityId: dto.id,
    after: dto
  });

  return c.json({ workshop: dto }, 201);
});

workshopRoutes.patch('/:id', requireRoles('ADM'), async (c) => {
  const user = c.get('currentUser');
  if (!user) return c.json({ error: 'AUTH_REQUIRED' }, 401);

  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id) || id <= 0) {
    return c.json({ error: 'INVALID_ID', message: 'شناسه کارگاه نامعتبر است.' }, 400);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = updateWorkshopSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'VALIDATION_ERROR', message: 'ورودی ویرایش کارگاه معتبر نیست.' }, 400);
  }

  const db = c.get('db');
  const beforeRow = await db.first<WorkshopRow>('SELECT * FROM workshops WHERE id = ?', [id]);
  if (!beforeRow) {
    return c.json({ error: 'NOT_FOUND', message: 'کارگاه یافت نشد.' }, 404);
  }

  const nextName = parsed.data.name ?? beforeRow.name;
  const nextActive = parsed.data.isActive !== undefined ? (parsed.data.isActive ? 1 : 0) : beforeRow.is_active;
  const nowIso = new Date().toISOString();

  await db.run(
    'UPDATE workshops SET name = ?, is_active = ?, updated_at = ? WHERE id = ?',
    [nextName, nextActive, nowIso, id]
  );

  const afterRow = await db.first<WorkshopRow>('SELECT * FROM workshops WHERE id = ?', [id]);
  if (!afterRow) return c.json({ error: 'UPDATE_FAILED' }, 500);

  const beforeDto = mapWorkshop(beforeRow);
  const afterDto = mapWorkshop(afterRow);

  await writeAuditLog(db, {
    actorUserId: user.id,
    actorFullName: user.fullName,
    actorRole: user.roleCode,
    impersonatedByUserId: user.impersonation?.adminUserId ?? null,
    action: 'WORKSHOP_UPDATED',
    entityType: 'workshop',
    entityId: id,
    before: beforeDto,
    after: afterDto,
    reason: parsed.data.reason ?? null
  });

  return c.json({ workshop: afterDto });
});