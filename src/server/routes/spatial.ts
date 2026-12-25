import { Hono } from 'hono';
import { z } from 'zod';
import type { SpatialPointDTO, SpatialPointStatus, SpatialPointType } from '../../shared/types';
import type { AppVariables, Env } from '../env';
import { canAccessWorkshop, requireAuth, requireRoles } from '../middleware/auth';
import { writeAuditLog } from '../services/audit';
import { resolveAndValidateCoordinates } from '../services/geodesy';

interface SpatialRow {
  id: number;
  point_code: string;
  point_type: SpatialPointType;
  workshop_id: number;
  workshop_code: string;
  workshop_name: string;
  lat: number;
  lng: number;
  utm_zone: number;
  utm_x: number;
  utm_y: number;
  elevation_m: number;
  target_depth_m: number | null;
  current_depth_m: number;
  dip: number | null;
  azimuth: number | null;
  status: SpatialPointStatus;
  locked_rig_id: number | null;
  locked_rig_code: string | null;
  notes: string | null;
  is_active: number;
  is_sample: number;
  created_at: string;
  updated_at: string;
}

function mapSpatial(row: SpatialRow): SpatialPointDTO {
  return {
    id: row.id,
    pointCode: row.point_code,
    pointType: row.point_type,
    workshopId: row.workshop_id,
    workshopCode: row.workshop_code,
    workshopName: row.workshop_name,
    lat: row.lat,
    lng: row.lng,
    utmZone: row.utm_zone,
    utmX: row.utm_x,
    utmY: row.utm_y,
    elevationM: row.elevation_m,
    targetDepthM: row.target_depth_m,
    currentDepthM: row.current_depth_m,
    dip: row.dip,
    azimuth: row.azimuth,
    status: row.status,
    lockedRigId: row.locked_rig_id,
    lockedRigCode: row.locked_rig_code,
    notes: row.notes,
    isActive: row.is_active === 1,
    isSample: row.is_sample === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

const createPointSchema = z.object({
  pointCode: z.string().trim().min(2).max(32).regex(/^[A-Za-z0-9_-]+$/),
  pointType: z.enum(['BOREHOLE', 'PIT', 'TRENCH', 'BOUNDARY']),
  workshopId: z.number().int().positive(),
  lat: z.number().nullable().optional(),
  lng: z.number().nullable().optional(),
  utmZone: z.number().int().nullable().optional(),
  utmX: z.number().nullable().optional(),
  utmY: z.number().nullable().optional(),
  elevationM: z.number().min(-500).max(6500),
  targetDepthM: z.number().positive().nullable().optional(),
  dip: z.number().min(-90).max(90).nullable().optional(),
  azimuth: z.number().min(0).max(360).nullable().optional(),
  notes: z.string().trim().max(400).nullable().optional(),
  isSample: z.boolean().optional()
});

const statusPointSchema = z.object({
  status: z.enum(['PLANNED', 'ACTIVE', 'COMPLETED', 'SUSPENDED', 'VOIDED']),
  reason: z.string().trim().min(5).max(300)
});

export const spatialRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

spatialRoutes.get('/', requireAuth, async (c) => {
  const user = c.get('currentUser');
  if (!user) return c.json({ error: 'AUTH_REQUIRED' }, 401);

  const db = c.get('db');
  const rows =
    user.scopeType === 'ALL'
      ? await db.all<SpatialRow>(
          `SELECT sp.*, w.code AS workshop_code, w.name AS workshop_name, r.rig_code AS locked_rig_code
           FROM spatial_points sp
           INNER JOIN workshops w ON w.id = sp.workshop_id
           LEFT JOIN rigs r ON r.id = sp.locked_rig_id
           ORDER BY sp.id ASC`
        )
      : await db.all<SpatialRow>(
          `SELECT sp.*, w.code AS workshop_code, w.name AS workshop_name, r.rig_code AS locked_rig_code
           FROM spatial_points sp
           INNER JOIN workshops w ON w.id = sp.workshop_id
           LEFT JOIN rigs r ON r.id = sp.locked_rig_id
           WHERE sp.workshop_id = ?
           ORDER BY sp.id ASC`,
          [user.workshopId]
        );

  return c.json({ points: rows.map(mapSpatial) });
});

spatialRoutes.post('/', requireRoles('ADM', 'SLDR', 'SMGR', 'EXP', 'MINE', 'CEO'), async (c) => {
  const user = c.get('currentUser');
  if (!user) return c.json({ error: 'AUTH_REQUIRED' }, 401);

  const body = await c.req.json().catch(() => null);
  const parsed = createPointSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: 'VALIDATION_ERROR', message: 'مشخصات نقطه مکانی یا گمانه معتبر نیست.', details: parsed.error.flatten() },
      400
    );
  }

  if (!canAccessWorkshop(user, parsed.data.workshopId)) {
    return c.json({ error: 'FORBIDDEN_WORKSHOP_SCOPE', message: 'دسترسی به این کارگاه مجاز نیست.' }, 403);
  }

  if (parsed.data.pointType === 'BOREHOLE' && (parsed.data.targetDepthM === null || parsed.data.targetDepthM === undefined)) {
    return c.json(
      { error: 'TARGET_DEPTH_REQUIRED', message: 'برای ثبت گمانه، تعیین عمق هدف (مثبت) الزامی است.' },
      400
    );
  }

  const coordCheck = resolveAndValidateCoordinates({
    lat: parsed.data.lat,
    lng: parsed.data.lng,
    utmZone: parsed.data.utmZone,
    utmX: parsed.data.utmX,
    utmY: parsed.data.utmY
  });
  if (!coordCheck.ok) {
    return c.json({ error: 'COORDINATE_MISMATCH', message: coordCheck.message }, 400);
  }

  const db = c.get('db');
  const ws = await db.first<{ id: number }>('SELECT id FROM workshops WHERE id = ?', [parsed.data.workshopId]);
  if (!ws) return c.json({ error: 'WORKSHOP_NOT_FOUND', message: 'کارگاه انتخابی وجود ندارد.' }, 400);

  const code = parsed.data.pointCode.toUpperCase();
  const dup = await db.first<{ id: number }>(
    'SELECT id FROM spatial_points WHERE workshop_id = ? AND point_code = ? COLLATE NOCASE',
    [parsed.data.workshopId, code]
  );
  if (dup) {
    return c.json(
      { error: 'DUPLICATE_POINT_CODE', message: 'کد نقطه/گمانه در این کارگاه تکراری است و بازنویسی مجاز نیست.' },
      409
    );
  }

  const { lat, lng, utmZone, utmX, utmY } = coordCheck.coords;
  const res = await db.run(
    `INSERT INTO spatial_points (
      point_code, point_type, workshop_id, lat, lng, utm_zone, utm_x, utm_y,
      elevation_m, target_depth_m, current_depth_m, dip, azimuth, status,
      notes, is_active, is_sample
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'PLANNED', ?, 1, ?)`,
    [
      code,
      parsed.data.pointType,
      parsed.data.workshopId,
      lat,
      lng,
      utmZone,
      utmX,
      utmY,
      parsed.data.elevationM,
      parsed.data.targetDepthM ?? null,
      parsed.data.dip ?? null,
      parsed.data.azimuth ?? null,
      parsed.data.notes ?? null,
      parsed.data.isSample ? 1 : 0
    ]
  );

  const created = await db.first<SpatialRow>(
    `SELECT sp.*, w.code AS workshop_code, w.name AS workshop_name, r.rig_code AS locked_rig_code
     FROM spatial_points sp
     INNER JOIN workshops w ON w.id = sp.workshop_id
     LEFT JOIN rigs r ON r.id = sp.locked_rig_id
     WHERE sp.id = ?`,
    [res.lastRowId]
  );
  if (!created) return c.json({ error: 'CREATE_FAILED' }, 500);

  const dto = mapSpatial(created);
  await writeAuditLog(db, {
    actorUserId: user.id,
    actorFullName: user.fullName,
    actorRole: user.roleCode,
    impersonatedByUserId: user.impersonation?.adminUserId ?? null,
    action: 'SPATIAL_POINT_CREATED',
    entityType: 'spatial_point',
    entityId: dto.id,
    after: dto
  });

  return c.json({ point: dto }, 201);
});

spatialRoutes.patch('/:id/status', requireRoles('ADM', 'SLDR', 'SMGR', 'EXP', 'MINE', 'CEO'), async (c) => {
  const user = c.get('currentUser');
  if (!user) return c.json({ error: 'AUTH_REQUIRED' }, 401);

  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'INVALID_ID' }, 400);

  const body = await c.req.json().catch(() => null);
  const parsed = statusPointSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'VALIDATION_ERROR', message: 'وضعیت و دلیل معتبر (حداقل ۵ کاراکتر) الزامی است.' }, 400);
  }

  const db = c.get('db');
  const before = await db.first<{ id: number; status: string; is_active: number }>(
    'SELECT id, status, is_active FROM spatial_points WHERE id = ?',
    [id]
  );
  if (!before) return c.json({ error: 'NOT_FOUND', message: 'نقطه مکانی یافت نشد.' }, 404);

  const nextActive = parsed.data.status === 'VOIDED' ? 0 : 1;
  const nowIso = new Date().toISOString();
  await db.run('UPDATE spatial_points SET status = ?, is_active = ?, updated_at = ? WHERE id = ?', [
    parsed.data.status,
    nextActive,
    nowIso,
    id
  ]);

  await writeAuditLog(db, {
    actorUserId: user.id,
    actorFullName: user.fullName,
    actorRole: user.roleCode,
    impersonatedByUserId: user.impersonation?.adminUserId ?? null,
    action: 'SPATIAL_POINT_STATUS_CHANGED',
    entityType: 'spatial_point',
    entityId: id,
    before: { status: before.status, isActive: before.is_active === 1 },
    after: { status: parsed.data.status, isActive: nextActive === 1 },
    reason: parsed.data.reason
  });

  return c.json({ ok: true, status: parsed.data.status });
});