import { Hono } from 'hono';
import type { AuditLogDTO } from '../../shared/types';
import type { AppVariables, Env } from '../env';
import { requireRoles } from '../middleware/auth';

interface AuditRow {
  id: number;
  actor_user_id: number | null;
  actor_full_name: string;
  actor_role: string;
  impersonated_by_user_id: number | null;
  action: string;
  entity_type: string;
  entity_id: string;
  before_json: string | null;
  after_json: string | null;
  reason: string | null;
  created_at: string;
}

function mapAudit(row: AuditRow): AuditLogDTO {
  return {
    id: row.id,
    actorUserId: row.actor_user_id,
    actorFullName: row.actor_full_name,
    actorRole: row.actor_role,
    impersonatedByUserId: row.impersonated_by_user_id,
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id,
    beforeJson: row.before_json,
    afterJson: row.after_json,
    reason: row.reason,
    createdAt: row.created_at
  };
}

export const auditRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

auditRoutes.get('/', requireRoles('ADM', 'CEO', 'MINE', 'EXP'), async (c) => {
  const db = c.get('db');
  const limitParam = Number(c.req.query('limit') ?? 100);
  const limit = Number.isInteger(limitParam) ? Math.min(200, Math.max(1, limitParam)) : 100;
  const entityType = c.req.query('entityType')?.trim();

  const rows = entityType
    ? await db.all<AuditRow>(
        'SELECT * FROM audit_logs WHERE entity_type = ? ORDER BY id DESC LIMIT ?',
        [entityType, limit]
      )
    : await db.all<AuditRow>('SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?', [limit]);

  return c.json({ logs: rows.map(mapAudit) });
});