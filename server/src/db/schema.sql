PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS units (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE NOT NULL,
  name_en TEXT NOT NULL,
  name_am TEXT NOT NULL,
  category TEXT NOT NULL CHECK(category IN ('dispensary', 'store')),
  sort_order INTEGER NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS fiscal_months (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fiscal_year TEXT NOT NULL,
  month_order INTEGER NOT NULL,
  code TEXT NOT NULL,
  name_am TEXT NOT NULL,
  half_year INTEGER NOT NULL CHECK(half_year IN (1, 2)),
  UNIQUE(fiscal_year, code)
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN (
    'admin', 'unit_coordinator', 'pharmacy_head', 'finance_head', 'hospital_ceo',
    'pharmacy_director', 'apts_accountant', 'finance_director', 'unit_head', 'store_manager'
  )),
  unit_id INTEGER REFERENCES units(id),
  must_change_password INTEGER NOT NULL DEFAULT 1,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS dispensary_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  unit_id INTEGER NOT NULL REFERENCES units(id),
  month_id INTEGER NOT NULL REFERENCES fiscal_months(id),
  beginning_stock REAL NOT NULL DEFAULT 0,
  stock_received REAL NOT NULL DEFAULT 0,
  markup_rate REAL NOT NULL DEFAULT 0.25,
  sales_cash REAL NOT NULL DEFAULT 0,
  sales_credit REAL NOT NULL DEFAULT 0,
  sales_free REAL NOT NULL DEFAULT 0,
  sales_cbhi REAL NOT NULL DEFAULT 0,
  sales_maternity REAL NOT NULL DEFAULT 0,
  sales_oi_program REAL NOT NULL DEFAULT 0,
  expired_damaged REAL NOT NULL DEFAULT 0,
  physical_soh REAL NOT NULL DEFAULT 0,
  updated_by INTEGER REFERENCES users(id),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at TEXT,
  UNIQUE(unit_id, month_id)
);

CREATE TABLE IF NOT EXISTS store_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  unit_id INTEGER NOT NULL REFERENCES units(id),
  month_id INTEGER NOT NULL REFERENCES fiscal_months(id),
  beginning_stock REAL NOT NULL DEFAULT 0,
  received_m19 REAL NOT NULL DEFAULT 0,
  issued_apts_m22 REAL NOT NULL DEFAULT 0,
  issued_lab REAL NOT NULL DEFAULT 0,
  issued_other_sdu REAL NOT NULL DEFAULT 0,
  expired_damaged_transferred REAL NOT NULL DEFAULT 0,
  physical_soh REAL NOT NULL DEFAULT 0,
  updated_by INTEGER REFERENCES users(id),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at TEXT,
  UNIQUE(unit_id, month_id)
);

CREATE TABLE IF NOT EXISTS service_workload_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  month_id INTEGER NOT NULL REFERENCES fiscal_months(id) UNIQUE,
  pts_cash INTEGER NOT NULL DEFAULT 0,
  pts_credit INTEGER NOT NULL DEFAULT 0,
  pts_free INTEGER NOT NULL DEFAULT 0,
  pts_staff INTEGER NOT NULL DEFAULT 0,
  pts_cbhi INTEGER NOT NULL DEFAULT 0,
  pts_maternity INTEGER NOT NULL DEFAULT 0,
  pts_art_oi INTEGER NOT NULL DEFAULT 0,
  pts_malaria_tb INTEGER NOT NULL DEFAULT 0,
  pts_sam_mam INTEGER NOT NULL DEFAULT 0,
  active_dispensers REAL NOT NULL DEFAULT 0,
  working_days INTEGER NOT NULL DEFAULT 30,
  counseling_sessions INTEGER NOT NULL DEFAULT 0,
  total_prescriptions INTEGER NOT NULL DEFAULT 0,
  total_medicines_dispensed INTEGER NOT NULL DEFAULT 0,
  key_meds_available_pct REAL NOT NULL DEFAULT 0,
  rx_problems INTEGER NOT NULL DEFAULT 0,
  dtp_count INTEGER NOT NULL DEFAULT 0,
  updated_by INTEGER REFERENCES users(id),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS staff_rotations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fiscal_year TEXT NOT NULL,
  name_en TEXT NOT NULL,
  name_am TEXT NOT NULL,
  start_month_code TEXT NOT NULL,
  end_month_code TEXT NOT NULL,
  months_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS staff_assignments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  rotation_id INTEGER NOT NULL REFERENCES staff_rotations(id),
  unit_id INTEGER NOT NULL REFERENCES units(id),
  coordinator_name TEXT DEFAULT '',
  head_name TEXT DEFAULT '',
  pharmacist_1 TEXT DEFAULT '',
  pharmacist_2 TEXT DEFAULT '',
  pharmacist_3 TEXT DEFAULT '',
  pharmacist_4 TEXT DEFAULT '',
  pharmacist_5 TEXT DEFAULT '',
  pharmacist_6 TEXT DEFAULT '',
  pharmacist_7 TEXT DEFAULT '',
  pharmacist_8 TEXT DEFAULT '',
  pharmacist_9 TEXT DEFAULT '',
  pharmacist_10 TEXT DEFAULT '',
  updated_by INTEGER REFERENCES users(id),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(rotation_id, unit_id)
);

CREATE TABLE IF NOT EXISTS leadership_contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  role_key TEXT UNIQUE NOT NULL,
  title_en TEXT NOT NULL,
  title_am TEXT NOT NULL,
  full_name TEXT DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS challenges (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  unit_id INTEGER REFERENCES units(id),
  month_id INTEGER REFERENCES fiscal_months(id),
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  proposed_solution TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'in_progress', 'resolved')),
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id),
  username TEXT,
  action TEXT NOT NULL,
  entity_table TEXT NOT NULL,
  entity_id TEXT,
  old_value_json TEXT,
  new_value_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS backup_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  backup_type TEXT NOT NULL CHECK(backup_type IN ('startup', 'daily', 'monthly', 'manual', 'pre_restore')),
  file_name TEXT NOT NULL,
  file_size_bytes INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
