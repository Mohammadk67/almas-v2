import { Hono } from 'hono';
import { z } from 'zod';
import type { ConsumableItemDTO, DelayCategory, DelayReasonDTO } from '../../shared/types';
import type { AppVariables, Env } from '../env';
import { requireAuth, requireRoles } from '../middleware/auth';
import { writeAuditLog } from '../services/audit';

const FORBIDDEN_GENERIC_TITLES = new Set([
  'سایر',
  'ساير',
  'دلیل دیگر',
  'دليل ديگر',
  'علت دیگر',
  'علت ديگر',
  'متفرقه',
  'سایر موارد',
  'other',
  'others',
  'misc'
]);

function normalizeFaTitle(input: string): string {
  return input
    .trim()
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

const createDelaySchema = z.object({
  title: z.string().trim().min(2).max(120),
  category: z.enum(['TECHNICAL', 'GEOLOGY', 'HSE', 'LOGISTICS', 'WEATHER', 'CLIENT'])
});

const createConsumableSchema = z.object({
  name: z.string().trim().min(2).max(100),
  unit: z.string().trim().min(1).max(30)
});

interface DelayRow {
  id: number;
  title: string;
  category: DelayCategory;
  is_active: number;
  created_at: string;
}

interface ConsumableRow {
  id: number;
  name: string;
  unit: string;
  is_active: number;
  created_at: string;
}

export const dictionaryRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

dictionaryRoutes.get('/delay-reasons', requireAuth, async (c) => {
  const db = c.get('db');
  const rows = await db.all<DelayRow>('SELECT * FROM delay_reasons ORDER BY category ASC, id ASC');
  const items: DelayReasonDTO[] = rows.map((r) => ({
    id: r.id,
    title: r.title,
    category: r.category,
    isActive: r.is_active === 1,
    createdAt: r.created_at
  }));
  return c.json({ delayReasons: items });
});

dictionaryRoutes.post('/delay-reasons', requireRoles('ADM', 'DMGR', 'SLDR', 'SMGR', 'EXP', 'MINE', 'CEO'), async (c) => {
  const user = c.get('currentUser');
  if (!user) return c.json({ error: 'AUTH_REQUIRED' }, 401);

  const body = await c.req.json().catch(() => null);
  const parsed = createDelaySchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'VALIDATION_ERROR', message: 'عنوان و دسته علت توقف معتبر نیست.' }, 400);
  }

  const normalized = normalizeFaTitle(parsed.data.title);
  if (FORBIDDEN_GENERIC_TITLES.has(normalized)) {
    return c.json(
      { error: 'FORBIDDEN_GENERIC_REASON', message: 'ثبت گزینه کلی مانند «سایر» یا «دلیل دیگر» در دیکشنری توقفات ممنوع است.' },
      400
    );
  }

  const db = c.get('db');
  const dup = await db.first<{ id: number }>('SELECT id FROM delay_reasons WHERE title = ? COLLATE NOCASE', [
    parsed.data.title.trim()
  ]);
  if (dup) {
    return c.json({ error: 'DUPLICATE_DELAY_REASON', message: 'این علت توقف قبلاً ثبت شده است.' }, 409);
  }

  const res = await db.run(
    'INSERT INTO delay_reasons (title, category, is_active, created_by_user_id) VALUES (?, ?, 1, ?)',
    [parsed.data.title.trim(), parsed.data.category, user.id]
  );

  const created = await db.first<DelayRow>('SELECT * FROM delay_reasons WHERE id = ?', [res.lastRowId]);
  if (!created) return c.json({ error: 'CREATE_FAILED' }, 500);

  const dto: DelayReasonDTO = {
    id: created.id,
    title: created.title,
    category: created.category,
    isActive: created.is_active === 1,
    createdAt: created.created_at
  };

  await writeAuditLog(db, {
    actorUserId: user.id,
    actorFullName: user.fullName,
    actorRole: user.roleCode,
    impersonatedByUserId: user.impersonation?.adminUserId ?? null,
    action: 'DELAY_REASON_CREATED',
    entityType: 'delay_reason',
    entityId: dto.id,
    after: dto
  });

  return c.json({ delayReason: dto }, 201);
});

dictionaryRoutes.get('/consumables', requireAuth, async (c) => {
  const db = c.get('db');
  const rows = await db.all<ConsumableRow>('SELECT * FROM consumable_items ORDER BY id ASC');
  const items: ConsumableItemDTO[] = rows.map((r) => ({
    id: r.id,
    name: r.name,
    unit: r.unit,
    isActive: r.is_active === 1,
    createdAt: r.created_at
  }));
  return c.json({ consumables: items });
});

dictionaryRoutes.post('/consumables', requireRoles('ADM', 'DMGR', 'SLDR', 'SMGR', 'EXP', 'MINE', 'CEO'), async (c) => {
  const user = c.get('currentUser');
  if (!user) return c.json({ error: 'AUTH_REQUIRED' }, 401);

  const body = await c.req.json().catch(() => null);
  const parsed = createConsumableSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'VALIDATION_ERROR', message: 'نام و واحد قلم مصرفی معتبر نیست.' }, 400);
  }

  const db = c.get('db');
  const dup = await db.first<{ id: number }>(
    'SELECT id FROM consumable_items WHERE name = ? COLLATE NOCASE AND unit = ? COLLATE NOCASE',
    [parsed.data.name.trim(), parsed.data.unit.trim()]
  );
  if (dup) {
    return c.json({ error: 'DUPLICATE_CONSUMABLE', message: 'این قلم مصرفی با همین واحد قبلاً ثبت شده است.' }, 409);
  }

  const res = await db.run(
    'INSERT INTO consumable_items (name, unit, is_active, created_by_user_id) VALUES (?, ?, 1, ?)',
    [parsed.data.name.trim(), parsed.data.unit.trim(), user.id]
  );

  const created = await db.first<ConsumableRow>('SELECT * FROM consumable_items WHERE id = ?', [res.lastRowId]);
  if (!created) return c.json({ error: 'CREATE_FAILED' }, 500);

  const dto: ConsumableItemDTO = {
    id: created.id,
    name: created.name,
    unit: created.unit,
    isActive: created.is_active === 1,
    createdAt: created.created_at
  };

  await writeAuditLog(db, {
    actorUserId: user.id,
    actorFullName: user.fullName,
    actorRole: user.roleCode,
    impersonatedByUserId: user.impersonation?.adminUserId ?? null,
    action: 'CONSUMABLE_CREATED',
    entityType: 'consumable_item',
    entityId: dto.id,
    after: dto
  });

  return c.json({ consumable: dto }, 201);
});