import { z } from 'zod';
import type { AuthUserDTO } from '../../shared/types';
import type { DbAdapter, DbStatement } from '../db/adapter';
import { writeAuditLog } from './audit';
import { sha256Hex } from './crypto';

export const BACKUP_SCHEMA_VERSION = 'almas-v2-phase1-1.0';

const workshopBackupSchema = z.object({
  id: z.number().int().positive(),
  code: z.string().min(1),
  name: z.string().min(1),
  is_active: z.number().int().min(0).max(1),
  is_sample: z.number().int().min(0).max(1),
  created_at: z.string(),
  updated_at: z.string()
});

const userBackupSchema = z
  .object({
    id: z.number().int().positive(),
    username: z.string().min(1),
    employee_code: z.string().min(1),
    full_name: z.string().min(1),
    password_hash: z.string().min(32),
    password_salt: z.string().min(16),
    role_code: z.enum(['TECH', 'DSUP', 'DMGR', 'INSP', 'SLDR', 'SMGR', 'EXP', 'MINE', 'CEO', 'ADM']),
    pillar: z.enum(['DRILLING', 'SUPERVISION', 'EXEC']),
    scope_type: z.enum(['ALL', 'WORKSHOP']),
    workshop_id: z.number().int().positive().nullable(),
    is_active: z.number().int().min(0).max(1),
    created_at: z.string(),
    updated_at: z.string()
  })
  .strict();

const settingBackupSchema = z.object({
  key: z.string().min(1),
  value_json: z.string(),
  updated_by_user_id: z.number().int().positive().nullable(),
  updated_at: z.string()
});

const auditBackupSchema = z.object({
  id: z.number().int().positive(),
  actor_user_id: z.number().int().positive().nullable(),
  actor_full_name: z.string(),
  actor_role: z.string(),
  impersonated_by_user_id: z.number().int().positive().nullable(),
  action: z.string(),
  entity_type: z.string(),
  entity_id: z.string(),
  before_json: z.string().nullable(),
  after_json: z.string().nullable(),
  reason: z.string().nullable(),
  created_at: z.string()
});

const fullBackupSchema = z.object({
  schemaVersion: z.literal(BACKUP_SCHEMA_VERSION),
  createdAt: z.string(),
  backupType: z.enum(['AUTO', 'MANUAL', 'PRE_RESTORE']),
  recordCounts: z.object({
    workshops: z.number().int().nonnegative(),
    users: z.number().int().nonnegative(),
    system_settings: z.number().int().nonnegative(),
    audit_logs: z.number().int().nonnegative()
  }),
  checksumSha256: z.string().length(64),
  data: z.object({
    workshops: z.array(workshopBackupSchema),
    users: z.array(userBackupSchema),
    system_settings: z.array(settingBackupSchema),
    audit_logs: z.array(auditBackupSchema)
  })
});

export type BackupPayload = z.infer<typeof fullBackupSchema>;

export interface BackupValidationResult {
  valid: boolean;
  errors: string[];
  summary?: {
    schemaVersion: string;
    createdAt: string;
    recordCounts: BackupPayload['recordCounts'];
    checksumSha256: string;
  };
  parsed?: BackupPayload;
}

export async function createBackupSnapshot(
  db: DbAdapter,
  backupType: 'AUTO' | 'MANUAL' | 'PRE_RESTORE',
  actor: AuthUserDTO | null
): Promise<{ id: number; payload: BackupPayload }> {
  const workshops = await db.all<BackupPayload['data']['workshops'][number]>(
    'SELECT id, code, name, is_active, is_sample, created_at, updated_at FROM workshops ORDER BY id ASC'
  );
  const users = await db.all<BackupPayload['data']['users'][number]>(
    `SELECT id, username, employee_code, full_name, password_hash, password_salt,
            role_code, pillar, scope_type, workshop_id, is_active, created_at, updated_at
     FROM users ORDER BY id ASC`
  );
  const system_settings = await db.all<BackupPayload['data']['system_settings'][number]>(
    'SELECT key, value_json, updated_by_user_id, updated_at FROM system_settings ORDER BY key ASC'
  );
  const audit_logs = await db.all<BackupPayload['data']['audit_logs'][number]>(
    `SELECT id, actor_user_id, actor_full_name, actor_role, impersonated_by_user_id,
            action, entity_type, entity_id, before_json, after_json, reason, created_at
     FROM audit_logs ORDER BY id ASC`
  );

  const data = { workshops, users, system_settings, audit_logs };
  const recordCounts = {
    workshops: workshops.length,
    users: users.length,
    system_settings: system_settings.length,
    audit_logs: audit_logs.length
  };
  const checksumSha256 = await sha256Hex(JSON.stringify(data));
  const payload: BackupPayload = {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    createdAt: new Date().toISOString(),
    backupType,
    recordCounts,
    checksumSha256,
    data
  };

  const res = await db.run(
    `INSERT INTO backup_snapshots (
      schema_version, backup_type, created_by_user_id,
      record_counts_json, checksum_sha256, payload_json
    ) VALUES (?, ?, ?, ?, ?, ?)`,
    [
      BACKUP_SCHEMA_VERSION,
      backupType,
      actor?.id ?? null,
      JSON.stringify(recordCounts),
      checksumSha256,
      JSON.stringify(payload)
    ]
  );

  await writeAuditLog(db, {
    actorUserId: actor?.id ?? null,
    actorFullName: actor?.fullName ?? 'SYSTEM_CRON',
    actorRole: actor?.roleCode ?? 'SYSTEM',
    impersonatedByUserId: actor?.impersonation?.adminUserId ?? null,
    action: 'BACKUP_CREATED',
    entityType: 'backup_snapshot',
    entityId: res.lastRowId,
    after: { backupType, recordCounts, checksumSha256 }
  });

  return { id: res.lastRowId, payload };
}

export async function validateBackupJson(rawText: string): Promise<BackupValidationResult> {
  let rawObj: unknown;
  try {
    rawObj = JSON.parse(rawText);
  } catch {
    return { valid: false, errors: ['فایل انتخابی JSON معتبر نیست.'] };
  }

  const parsed = fullBackupSchema.safeParse(rawObj);
  if (!parsed.success) {
    return {
      valid: false,
      errors: [
        'ساختار فایل پشتیبان یا نسخه اسکیما ناسازگار است (نسخه مجاز: ' + BACKUP_SCHEMA_VERSION + ').',
        ...parsed.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`)
      ]
    };
  }

  const payload = parsed.data;
  const errors: string[] = [];

  const recomputedHash = await sha256Hex(JSON.stringify(payload.data));
  if (recomputedHash !== payload.checksumSha256) {
    errors.push('مغایرت در امضای یکپارچگی (SHA-256 Checksum)؛ فایل دستکاری یا خراب شده است.');
  }

  const workshopIds = new Set<number>();
  const workshopCodes = new Set<string>();
  for (const w of payload.data.workshops) {
    if (workshopIds.has(w.id)) errors.push(`شناسه تکراری کارگاه: ${w.id}`);
    const lc = w.code.toLowerCase();
    if (workshopCodes.has(lc)) errors.push(`کد تکراری کارگاه: ${w.code}`);
    workshopIds.add(w.id);
    workshopCodes.add(lc);
  }

  const usernames = new Set<string>();
  const empCodes = new Set<string>();
  for (const u of payload.data.users) {
    const lu = u.username.toLowerCase();
    const le = u.employee_code.toLowerCase();
    if (usernames.has(lu)) errors.push(`نام کاربری تکراری: ${u.username}`);
    if (empCodes.has(le)) errors.push(`کد پرسنلی تکراری: ${u.employee_code}`);
    usernames.add(lu);
    empCodes.add(le);

    if (u.scope_type === 'WORKSHOP' && (u.workshop_id === null || !workshopIds.has(u.workshop_id))) {
      errors.push(`ارجاع شکسته کارگاه برای کاربر ${u.username} (workshop_id=${String(u.workshop_id)})`);
    }
    if (u.scope_type === 'ALL' && u.workshop_id !== null) {
      errors.push(`تضاد محدوده ALL و کارگاه برای کاربر ${u.username}`);
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: [],
    summary: {
      schemaVersion: payload.schemaVersion,
      createdAt: payload.createdAt,
      recordCounts: payload.recordCounts,
      checksumSha256: payload.checksumSha256
    },
    parsed: payload
  };
}

export async function restoreFromBackupJson(
  db: DbAdapter,
  rawText: string,
  actor: AuthUserDTO,
  reason: string
): Promise<{ preRestoreBackupId: number; restoredCounts: BackupPayload['recordCounts'] }> {
  const validation = await validateBackupJson(rawText);
  if (!validation.valid || !validation.parsed) {
    throw new Error('BACKUP_INVALID:' + validation.errors.join(' | '));
  }

  const preBackup = await createBackupSnapshot(db, 'PRE_RESTORE', actor);
  const { workshops, users, system_settings, audit_logs } = validation.parsed.data;

  const stmts: DbStatement[] = [];

  for (const w of workshops) {
    stmts.push({
      sql: `INSERT INTO workshops (id, code, name, is_active, is_sample, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
              code = excluded.code,
              name = excluded.name,
              is_active = excluded.is_active,
              is_sample = excluded.is_sample,
              updated_at = excluded.updated_at`,
      params: [w.id, w.code, w.name, w.is_active, w.is_sample, w.created_at, w.updated_at]
    });
  }

  for (const u of users) {
    stmts.push({
      sql: `INSERT INTO users (
              id, username, employee_code, full_name, password_hash, password_salt,
              role_code, pillar, scope_type, workshop_id, is_active, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
              username = excluded.username,
              employee_code = excluded.employee_code,
              full_name = excluded.full_name,
              password_hash = excluded.password_hash,
              password_salt = excluded.password_salt,
              role_code = excluded.role_code,
              pillar = excluded.pillar,
              scope_type = excluded.scope_type,
              workshop_id = excluded.workshop_id,
              is_active = excluded.is_active,
              updated_at = excluded.updated_at`,
      params: [
        u.id,
        u.username,
        u.employee_code,
        u.full_name,
        u.password_hash,
        u.password_salt,
        u.role_code,
        u.pillar,
        u.scope_type,
        u.workshop_id,
        u.is_active,
        u.created_at,
        u.updated_at
      ]
    });
  }

  for (const s of system_settings) {
    stmts.push({
      sql: `INSERT INTO system_settings (key, value_json, updated_by_user_id, updated_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(key) DO UPDATE SET
              value_json = excluded.value_json,
              updated_by_user_id = excluded.updated_by_user_id,
              updated_at = excluded.updated_at`,
      params: [s.key, s.value_json, s.updated_by_user_id, s.updated_at]
    });
  }

  for (const a of audit_logs) {
    stmts.push({
      sql: `INSERT OR IGNORE INTO audit_logs (
              id, actor_user_id, actor_full_name, actor_role, impersonated_by_user_id,
              action, entity_type, entity_id, before_json, after_json, reason, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        a.id,
        a.actor_user_id,
        a.actor_full_name,
        a.actor_role,
        a.impersonated_by_user_id,
        a.action,
        a.entity_type,
        a.entity_id,
        a.before_json,
        a.after_json,
        a.reason,
        a.created_at
      ]
    });
  }

  if (stmts.length > 0) {
    await db.batch(stmts);
  }

  await writeAuditLog(db, {
    actorUserId: actor.id,
    actorFullName: actor.fullName,
    actorRole: actor.roleCode,
    impersonatedByUserId: actor.impersonation?.adminUserId ?? null,
    action: 'BACKUP_RESTORED',
    entityType: 'backup_snapshot',
    entityId: preBackup.id,
    after: {
      preRestoreBackupId: preBackup.id,
      restoredCounts: validation.parsed.recordCounts,
      checksumSha256: validation.parsed.checksumSha256
    },
    reason: reason.trim()
  });

  return {
    preRestoreBackupId: preBackup.id,
    restoredCounts: validation.parsed.recordCounts
  };
}