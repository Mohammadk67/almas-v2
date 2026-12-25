import { Hono } from 'hono';
import { z } from 'zod';
import type { AppVariables, Env } from '../env';
import { requireRoles } from '../middleware/auth';
import {
  createBackupSnapshot,
  restoreFromBackupJson,
  validateBackupJson
} from '../services/backup';

interface SnapshotListRow {
  id: number;
  schema_version: string;
  backup_type: string;
  created_by_user_id: number | null;
  record_counts_json: string;
  checksum_sha256: string;
  created_at: string;
}

const validateBodySchema = z.object({
  rawJson: z.string().min(2)
});

const restoreBodySchema = z.object({
  rawJson: z.string().min(2),
  reason: z.string().trim().min(5).max(300)
});

export const backupRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

backupRoutes.get('/', requireRoles('ADM'), async (c) => {
  const db = c.get('db');
  const rows = await db.all<SnapshotListRow>(
    `SELECT id, schema_version, backup_type, created_by_user_id,
            record_counts_json, checksum_sha256, created_at
     FROM backup_snapshots ORDER BY id DESC LIMIT 30`
  );
  return c.json({
    snapshots: rows.map((r) => ({
      id: r.id,
      schemaVersion: r.schema_version,
      backupType: r.backup_type,
      createdByUserId: r.created_by_user_id,
      recordCounts: JSON.parse(r.record_counts_json) as Record<string, number>,
      checksumSha256: r.checksum_sha256,
      createdAt: r.created_at
    }))
  });
});

backupRoutes.post('/create', requireRoles('ADM'), async (c) => {
  const actor = c.get('currentUser');
  if (!actor) return c.json({ error: 'AUTH_REQUIRED' }, 401);

  const db = c.get('db');
  const { id, payload } = await createBackupSnapshot(db, 'MANUAL', actor);
  return c.json({ id, payload }, 201);
});

backupRoutes.get('/:id/download', requireRoles('ADM'), async (c) => {
  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id) || id <= 0) {
    return c.json({ error: 'INVALID_ID' }, 400);
  }
  const db = c.get('db');
  const row = await db.first<{ payload_json: string; created_at: string }>(
    'SELECT payload_json, created_at FROM backup_snapshots WHERE id = ?',
    [id]
  );
  if (!row) return c.json({ error: 'NOT_FOUND' }, 404);

  const safeDate = row.created_at.slice(0, 10);
  return new Response(row.payload_json, {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="almas-v2-backup-${id}-${safeDate}.json"`
    }
  });
});

backupRoutes.post('/validate', requireRoles('ADM'), async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = validateBodySchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ valid: false, errors: ['محتوای فایل پشتیبان ارسال نشده است.'] }, 400);
  }
  const result = await validateBackupJson(parsed.data.rawJson);
  return c.json(
    { valid: result.valid, errors: result.errors, summary: result.summary ?? null },
    result.valid ? 200 : 400
  );
});

backupRoutes.post('/restore', requireRoles('ADM'), async (c) => {
  const actor = c.get('currentUser');
  if (!actor) return c.json({ error: 'AUTH_REQUIRED' }, 401);

  const body = await c.req.json().catch(() => null);
  const parsed = restoreBodySchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: 'VALIDATION_ERROR', message: 'محتوای فایل پشتیبان و دلیل بازیابی (حداقل ۵ کاراکتر) الزامی است.' },
      400
    );
  }

  const db = c.get('db');
  try {
    const res = await restoreFromBackupJson(db, parsed.data.rawJson, actor, parsed.data.reason);
    return c.json({ ok: true, ...res });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'RESTORE_FAILED';
    return c.json({ error: 'RESTORE_REJECTED', message: msg }, 400);
  }
});