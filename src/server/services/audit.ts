import type { DbAdapter } from '../db/adapter';

export interface AuditEntryInput {
  actorUserId: number | null;
  actorFullName: string;
  actorRole: string;
  impersonatedByUserId?: number | null;
  action: string;
  entityType: string;
  entityId: string | number;
  before?: unknown;
  after?: unknown;
  reason?: string | null;
}

export async function writeAuditLog(db: DbAdapter, entry: AuditEntryInput): Promise<void> {
  await db.run(
    `INSERT INTO audit_logs (
      actor_user_id, actor_full_name, actor_role, impersonated_by_user_id,
      action, entity_type, entity_id, before_json, after_json, reason
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      entry.actorUserId,
      entry.actorFullName,
      entry.actorRole,
      entry.impersonatedByUserId ?? null,
      entry.action,
      entry.entityType,
      String(entry.entityId),
      entry.before !== undefined ? JSON.stringify(entry.before) : null,
      entry.after !== undefined ? JSON.stringify(entry.after) : null,
      entry.reason ?? null
    ]
  );
}
