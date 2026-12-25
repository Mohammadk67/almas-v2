import { ROLE_META, type AuthUserDTO, type Pillar, type RoleCode, type ScopeType } from '../../shared/types';
import type { DbAdapter } from '../db/adapter';
import { writeAuditLog } from './audit';
import { generateSessionToken, hashPassword, sha256Hex, verifyPassword } from './crypto';

export const SESSION_COOKIE_NAME = 'almas_v2_session';
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const IMPERSONATION_MIN_MINUTES = 5;
const IMPERSONATION_MAX_MINUTES = 30;

interface UserJoinRow {
  id: number;
  username: string;
  employee_code: string;
  full_name: string;
  password_hash: string;
  password_salt: string;
  role_code: RoleCode;
  pillar: Pillar;
  scope_type: ScopeType;
  workshop_id: number | null;
  workshop_code: string | null;
  workshop_name: string | null;
  is_active: number;
}

interface SessionJoinRow extends UserJoinRow {
  session_id: number;
  session_expires_at: string;
  session_revoked_at: string | null;
  impersonation_id: number | null;
  imp_admin_id: number | null;
  imp_admin_name: string | null;
  imp_reason: string | null;
  imp_expires_at: string | null;
  imp_ended_at: string | null;
}

function mapUserDTO(row: UserJoinRow, impersonation: AuthUserDTO['impersonation']): AuthUserDTO {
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
    impersonation
  };
}

export async function hasAnyUsers(db: DbAdapter): Promise<boolean> {
  const row = await db.first<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM users');
  return (row?.cnt ?? 0) > 0;
}

export async function bootstrapInitialAdmin(
  db: DbAdapter,
  input: { username: string; employeeCode: string; fullName: string; password: string }
): Promise<{ userId: number }> {
  if (await hasAnyUsers(db)) {
    throw new Error('BOOTSTRAP_ALREADY_COMPLETED');
  }
  const { hash, salt } = await hashPassword(input.password);
  const res = await db.run(
    `INSERT INTO users (
      username, employee_code, full_name, password_hash, password_salt,
      role_code, pillar, scope_type, workshop_id, is_active
    ) VALUES (?, ?, ?, ?, ?, 'ADM', 'EXEC', 'ALL', NULL, 1)`,
    [input.username.trim(), input.employeeCode.trim(), input.fullName.trim(), hash, salt]
  );

  await writeAuditLog(db, {
    actorUserId: res.lastRowId,
    actorFullName: input.fullName.trim(),
    actorRole: 'ADM',
    action: 'INITIAL_ADMIN_BOOTSTRAPPED',
    entityType: 'user',
    entityId: res.lastRowId,
    after: {
      username: input.username.trim(),
      employeeCode: input.employeeCode.trim(),
      fullName: input.fullName.trim(),
      roleCode: 'ADM'
    }
  });

  return { userId: res.lastRowId };
}

export async function authenticateUser(
  db: DbAdapter,
  username: string,
  password: string
): Promise<{ rawToken: string; expiresAt: string; user: AuthUserDTO } | null> {
  const row = await db.first<UserJoinRow>(
    `SELECT u.*, w.code AS workshop_code, w.name AS workshop_name
     FROM users u
     LEFT JOIN workshops w ON w.id = u.workshop_id
     WHERE u.username = ? COLLATE NOCASE`,
    [username.trim()]
  );

  if (!row || row.is_active !== 1) {
    await writeAuditLog(db, {
      actorUserId: row?.id ?? null,
      actorFullName: row?.full_name ?? username.trim(),
      actorRole: row?.role_code ?? 'ANONYMOUS',
      action: 'LOGIN_FAILED',
      entityType: 'session',
      entityId: username.trim(),
      reason: row ? 'ACCOUNT_INACTIVE' : 'USER_NOT_FOUND'
    });
    return null;
  }

  const valid = await verifyPassword(password, row.password_hash, row.password_salt);
  if (!valid) {
    await writeAuditLog(db, {
      actorUserId: row.id,
      actorFullName: row.full_name,
      actorRole: row.role_code,
      action: 'LOGIN_FAILED',
      entityType: 'session',
      entityId: row.id,
      reason: 'INVALID_PASSWORD'
    });
    return null;
  }

  const rawToken = generateSessionToken();
  const tokenHash = await sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();

  const sessionRes = await db.run(
    `INSERT INTO sessions (token_hash, user_id, impersonation_id, expires_at)
     VALUES (?, ?, NULL, ?)`,
    [tokenHash, row.id, expiresAt]
  );

  await writeAuditLog(db, {
    actorUserId: row.id,
    actorFullName: row.full_name,
    actorRole: row.role_code,
    action: 'LOGIN_SUCCESS',
    entityType: 'session',
    entityId: sessionRes.lastRowId
  });

  return { rawToken, expiresAt, user: mapUserDTO(row, null) };
}

export async function resolveSessionUser(
  db: DbAdapter,
  rawToken: string
): Promise<{ sessionId: number; user: AuthUserDTO } | null> {
  const tokenHash = await sha256Hex(rawToken);
  const row = await db.first<SessionJoinRow>(
    `SELECT s.id AS session_id, s.expires_at AS session_expires_at,
            s.revoked_at AS session_revoked_at, s.impersonation_id,
            u.*, w.code AS workshop_code, w.name AS workshop_name,
            imp.admin_user_id AS imp_admin_id, adm.full_name AS imp_admin_name,
            imp.reason AS imp_reason, imp.expires_at AS imp_expires_at, imp.ended_at AS imp_ended_at
     FROM sessions s
     INNER JOIN users u ON u.id = s.user_id
     LEFT JOIN workshops w ON w.id = u.workshop_id
     LEFT JOIN impersonation_sessions imp ON imp.id = s.impersonation_id
     LEFT JOIN users adm ON adm.id = imp.admin_user_id
     WHERE s.token_hash = ?`,
    [tokenHash]
  );

  if (!row || row.session_revoked_at !== null || row.is_active !== 1) return null;

  const nowIso = new Date().toISOString();
  if (row.session_expires_at <= nowIso) return null;

  let impersonation: AuthUserDTO['impersonation'] = null;
  if (row.impersonation_id !== null) {
    if (
      row.imp_ended_at !== null ||
      !row.imp_expires_at ||
      row.imp_expires_at <= nowIso ||
      row.imp_admin_id === null
    ) {
      await db.run('UPDATE sessions SET revoked_at = ? WHERE id = ?', [nowIso, row.session_id]);
      return null;
    }
    impersonation = {
      id: row.impersonation_id,
      adminUserId: row.imp_admin_id,
      adminFullName: row.imp_admin_name ?? 'ADM',
      reason: row.imp_reason ?? '',
      expiresAt: row.imp_expires_at
    };
  }

  return { sessionId: row.session_id, user: mapUserDTO(row, impersonation) };
}

export async function revokeSession(
  db: DbAdapter,
  sessionId: number,
  user: AuthUserDTO
): Promise<void> {
  const nowIso = new Date().toISOString();
  await db.run('UPDATE sessions SET revoked_at = ? WHERE id = ?', [nowIso, sessionId]);
  await writeAuditLog(db, {
    actorUserId: user.id,
    actorFullName: user.fullName,
    actorRole: user.roleCode,
    impersonatedByUserId: user.impersonation?.adminUserId ?? null,
    action: 'LOGOUT',
    entityType: 'session',
    entityId: sessionId
  });
}

export async function isImpersonationEnabled(db: DbAdapter): Promise<boolean> {
  const row = await db.first<{ value_json: string }>(
    "SELECT value_json FROM system_settings WHERE key = 'impersonation_enabled'"
  );
  return row?.value_json === 'true';
}

export async function setImpersonationEnabled(
  db: DbAdapter,
  enabled: boolean,
  actor: AuthUserDTO,
  reason: string
): Promise<void> {
  const prev = await isImpersonationEnabled(db);
  const nowIso = new Date().toISOString();
  await db.run(
    `INSERT INTO system_settings (key, value_json, updated_by_user_id, updated_at)
     VALUES ('impersonation_enabled', ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET
       value_json = excluded.value_json,
       updated_by_user_id = excluded.updated_by_user_id,
       updated_at = excluded.updated_at`,
    [enabled ? 'true' : 'false', actor.id, nowIso]
  );

  await writeAuditLog(db, {
    actorUserId: actor.id,
    actorFullName: actor.fullName,
    actorRole: actor.roleCode,
    action: 'IMPERSONATION_SETTING_CHANGED',
    entityType: 'system_setting',
    entityId: 'impersonation_enabled',
    before: { enabled: prev },
    after: { enabled },
    reason: reason.trim()
  });
}

export async function startImpersonation(
  db: DbAdapter,
  adminUser: AuthUserDTO,
  targetUserId: number,
  reason: string,
  durationMinutes: number
): Promise<{ rawToken: string; expiresAt: string; user: AuthUserDTO }> {
  if (adminUser.roleCode !== 'ADM' || adminUser.impersonation !== null) {
    throw new Error('IMPERSONATION_FORBIDDEN');
  }
  if (!(await isImpersonationEnabled(db))) {
    throw new Error('IMPERSONATION_DISABLED');
  }
  const cleanReason = reason.trim();
  if (cleanReason.length < 5) {
    throw new Error('IMPERSONATION_REASON_REQUIRED');
  }
  if (targetUserId === adminUser.id) {
    throw new Error('IMPERSONATION_SELF_FORBIDDEN');
  }

  const target = await db.first<UserJoinRow>(
    `SELECT u.*, w.code AS workshop_code, w.name AS workshop_name
     FROM users u
     LEFT JOIN workshops w ON w.id = u.workshop_id
     WHERE u.id = ?`,
    [targetUserId]
  );
  if (!target || target.is_active !== 1) {
    throw new Error('TARGET_USER_NOT_FOUND');
  }

  const boundedMinutes = Math.min(
    IMPERSONATION_MAX_MINUTES,
    Math.max(IMPERSONATION_MIN_MINUTES, Math.floor(durationMinutes || 15))
  );
  const expiresAt = new Date(Date.now() + boundedMinutes * 60 * 1000).toISOString();

  const impRes = await db.run(
    `INSERT INTO impersonation_sessions (admin_user_id, target_user_id, reason, expires_at)
     VALUES (?, ?, ?, ?)`,
    [adminUser.id, target.id, cleanReason, expiresAt]
  );

  const rawToken = generateSessionToken();
  const tokenHash = await sha256Hex(rawToken);
  await db.run(
    `INSERT INTO sessions (token_hash, user_id, impersonation_id, expires_at)
     VALUES (?, ?, ?, ?)`,
    [tokenHash, target.id, impRes.lastRowId, expiresAt]
  );

  await writeAuditLog(db, {
    actorUserId: target.id,
    actorFullName: target.full_name,
    actorRole: target.role_code,
    impersonatedByUserId: adminUser.id,
    action: 'IMPERSONATION_STARTED',
    entityType: 'impersonation_session',
    entityId: impRes.lastRowId,
    after: {
      adminUserId: adminUser.id,
      adminFullName: adminUser.fullName,
      targetUserId: target.id,
      targetFullName: target.full_name,
      expiresAt
    },
    reason: cleanReason
  });

  const userDto = mapUserDTO(target, {
    id: impRes.lastRowId,
    adminUserId: adminUser.id,
    adminFullName: adminUser.fullName,
    reason: cleanReason,
    expiresAt
  });

  return { rawToken, expiresAt, user: userDto };
}

export async function stopImpersonation(
  db: DbAdapter,
  sessionId: number,
  user: AuthUserDTO
): Promise<void> {
  if (!user.impersonation) return;
  const nowIso = new Date().toISOString();
  await db.batch([
    {
      sql: 'UPDATE impersonation_sessions SET ended_at = ? WHERE id = ?',
      params: [nowIso, user.impersonation.id]
    },
    {
      sql: 'UPDATE sessions SET revoked_at = ? WHERE id = ?',
      params: [nowIso, sessionId]
    }
  ]);

  await writeAuditLog(db, {
    actorUserId: user.id,
    actorFullName: user.fullName,
    actorRole: user.roleCode,
    impersonatedByUserId: user.impersonation.adminUserId,
    action: 'IMPERSONATION_ENDED',
    entityType: 'impersonation_session',
    entityId: user.impersonation.id
  });
}
