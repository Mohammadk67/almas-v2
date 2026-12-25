PRAGMA foreign_keys = ON;

-- 1. کارگاهها (موجودیت مرجع پایه برای محدوده کارگاهی کاربران)
CREATE TABLE IF NOT EXISTS workshops (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  is_sample INTEGER NOT NULL DEFAULT 0 CHECK (is_sample IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- 2. حسابهای کاربری فردی (حساب اشتراکی و رمز متن ساده ممنوع)
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  employee_code TEXT NOT NULL UNIQUE COLLATE NOCASE,
  full_name TEXT NOT NULL CHECK (length(trim(full_name)) >= 2),
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  role_code TEXT NOT NULL CHECK (
    role_code IN ('TECH', 'DSUP', 'DMGR', 'INSP', 'SLDR', 'SMGR', 'EXP', 'MINE', 'CEO', 'ADM')
  ),
  pillar TEXT NOT NULL CHECK (pillar IN ('DRILLING', 'SUPERVISION', 'EXEC')),
  scope_type TEXT NOT NULL CHECK (scope_type IN ('ALL', 'WORKSHOP')),
  workshop_id INTEGER NULL REFERENCES workshops(id) ON DELETE RESTRICT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (
    (scope_type = 'WORKSHOP' AND workshop_id IS NOT NULL) OR
    (scope_type = 'ALL' AND workshop_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_users_role ON users(role_code);
CREATE INDEX IF NOT EXISTS idx_users_workshop ON users(workshop_id);

-- 3. نشستهای ورود جای کاربر دیگر (پیشفرض غیرفعال با دلیل اجباری و زمان محدود)
CREATE TABLE IF NOT EXISTS impersonation_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  target_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  reason TEXT NOT NULL CHECK (length(trim(reason)) >= 5),
  expires_at TEXT NOT NULL,
  ended_at TEXT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (admin_user_id != target_user_id)
);

-- 4. نشستهای احراز هویت سمت سرور
CREATE TABLE IF NOT EXISTS sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  impersonation_id INTEGER NULL REFERENCES impersonation_sessions(id) ON DELETE RESTRICT,
  expires_at TEXT NOT NULL,
  revoked_at TEXT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

-- 5. دفتر رویداد ممیزی (فقط افزایشی - Append-Only)
CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_user_id INTEGER NULL REFERENCES users(id) ON DELETE RESTRICT,
  actor_full_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  impersonated_by_user_id INTEGER NULL REFERENCES users(id) ON DELETE RESTRICT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  before_json TEXT NULL,
  after_json TEXT NULL,
  reason TEXT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);

CREATE TRIGGER IF NOT EXISTS trg_audit_logs_no_update
BEFORE UPDATE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'AUDIT_LOGS_IMMUTABLE_UPDATE_FORBIDDEN');
END;

CREATE TRIGGER IF NOT EXISTS trg_audit_logs_no_delete
BEFORE DELETE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'AUDIT_LOGS_IMMUTABLE_DELETE_FORBIDDEN');
END;

-- 6. تنظیمات امنیتی سیستم (ورود جای کاربر به صورت پیشفرض خاموش است)
CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_by_user_id INTEGER NULL REFERENCES users(id) ON DELETE RESTRICT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

INSERT OR IGNORE INTO system_settings (key, value_json)
VALUES ('impersonation_enabled', 'false');

-- 7. اسنپشاتهای پشتیبان (فاقد رمز عبور متن ساده)
CREATE TABLE IF NOT EXISTS backup_snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  schema_version TEXT NOT NULL,
  backup_type TEXT NOT NULL CHECK (backup_type IN ('AUTO', 'MANUAL', 'PRE_RESTORE')),
  created_by_user_id INTEGER NULL REFERENCES users(id) ON DELETE RESTRICT,
  record_counts_json TEXT NOT NULL,
  checksum_sha256 TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
