PRAGMA foreign_keys = ON;

-- 1. دستگاه‌های حفاری (Rigs)
CREATE TABLE IF NOT EXISTS rigs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  rig_code TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL CHECK (length(trim(name)) >= 2),
  model TEXT NULL,
  current_workshop_id INTEGER NOT NULL REFERENCES workshops(id) ON DELETE RESTRICT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  is_sample INTEGER NOT NULL DEFAULT 0 CHECK (is_sample IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_rigs_workshop ON rigs(current_workshop_id);

-- 2. سابقه جابه‌جایی دستگاه بین کارگاه‌ها
CREATE TABLE IF NOT EXISTS rig_workshop_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  rig_id INTEGER NOT NULL REFERENCES rigs(id) ON DELETE RESTRICT,
  workshop_id INTEGER NOT NULL REFERENCES workshops(id) ON DELETE RESTRICT,
  moved_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  assigned_from TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  assigned_to TEXT NULL,
  reason TEXT NOT NULL CHECK (length(trim(reason)) >= 3)
);

CREATE INDEX IF NOT EXISTS idx_rig_history_rig ON rig_workshop_history(rig_id);

-- 3. نقاط مکانی و گمانه‌ها (Spatial Points & Boreholes)
CREATE TABLE IF NOT EXISTS spatial_points (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  point_code TEXT NOT NULL COLLATE NOCASE,
  point_type TEXT NOT NULL CHECK (point_type IN ('BOREHOLE', 'PIT', 'TRENCH', 'BOUNDARY')),
  workshop_id INTEGER NOT NULL REFERENCES workshops(id) ON DELETE RESTRICT,
  lat REAL NOT NULL CHECK (lat >= -80 AND lat <= 84),
  lng REAL NOT NULL CHECK (lng >= -180 AND lng <= 180),
  utm_zone INTEGER NOT NULL CHECK (utm_zone >= 1 AND utm_zone <= 60),
  utm_x REAL NOT NULL,
  utm_y REAL NOT NULL,
  elevation_m REAL NOT NULL CHECK (elevation_m >= -500 AND elevation_m <= 6500),
  target_depth_m REAL NULL CHECK (target_depth_m IS NULL OR target_depth_m > 0),
  current_depth_m REAL NOT NULL DEFAULT 0 CHECK (current_depth_m >= 0),
  dip REAL NULL CHECK (dip IS NULL OR (dip >= -90 AND dip <= 90)),
  azimuth REAL NULL CHECK (azimuth IS NULL OR (azimuth >= 0 AND azimuth <= 360)),
  status TEXT NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED', 'ACTIVE', 'COMPLETED', 'SUSPENDED', 'VOIDED')),
  locked_rig_id INTEGER NULL REFERENCES rigs(id) ON DELETE RESTRICT,
  notes TEXT NULL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  is_sample INTEGER NOT NULL DEFAULT 0 CHECK (is_sample IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (workshop_id, point_code)
);

CREATE INDEX IF NOT EXISTS idx_spatial_workshop ON spatial_points(workshop_id);
CREATE INDEX IF NOT EXISTS idx_spatial_type ON spatial_points(point_type);

-- 4. سابقه قفل دستگاه روی گمانه
CREATE TABLE IF NOT EXISTS borehole_rig_assignments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  borehole_id INTEGER NOT NULL REFERENCES spatial_points(id) ON DELETE RESTRICT,
  rig_id INTEGER NOT NULL REFERENCES rigs(id) ON DELETE RESTRICT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  change_reason TEXT NOT NULL CHECK (length(trim(change_reason)) >= 3),
  assigned_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  assigned_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  released_at TEXT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_bh_rig_single_active
  ON borehole_rig_assignments(borehole_id)
  WHERE is_active = 1;

-- 5. رجیستری پرسنل (Staff)
CREATE TABLE IF NOT EXISTS staff (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  personnel_code TEXT NOT NULL UNIQUE COLLATE NOCASE,
  full_name TEXT NOT NULL CHECK (length(trim(full_name)) >= 2),
  job_role TEXT NOT NULL CHECK (job_role IN ('DRILLER', 'ASSISTANT', 'SUPERVISOR', 'INSPECTOR', 'OTHER')),
  workshop_id INTEGER NOT NULL REFERENCES workshops(id) ON DELETE RESTRICT,
  phone TEXT NULL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  is_sample INTEGER NOT NULL DEFAULT 0 CHECK (is_sample IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_staff_workshop ON staff(workshop_id);

-- 6. دیکشنری علت‌های توقف (بدون گزینه «سایر» یا «دلیل دیگر»)
CREATE TABLE IF NOT EXISTS delay_reasons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (length(trim(title)) >= 2),
  category TEXT NOT NULL CHECK (category IN ('TECHNICAL', 'GEOLOGY', 'HSE', 'LOGISTICS', 'WEATHER', 'CLIENT')),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- 7. دیکشنری اقلام مصرفی
CREATE TABLE IF NOT EXISTS consumable_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL COLLATE NOCASE CHECK (length(trim(name)) >= 2),
  unit TEXT NOT NULL COLLATE NOCASE CHECK (length(trim(unit)) >= 1),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (name, unit)
);