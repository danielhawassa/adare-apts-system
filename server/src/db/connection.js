const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { ensureFiscalMonths } = require('./fiscal-calendar');
const { DB_PATH } = require('../config/env');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

let db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

function initSchema() {
  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf-8');
  db.exec(schema);
}

initSchema();
ensureFiscalMonths(db);

function migrateUserRoles() {
  const table = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'").get();
  if (!table || (
    table.sql.includes("'unit_coordinator'") &&
    table.sql.includes("'pharmacy_head'") &&
    table.sql.includes("'finance_head'") &&
    table.sql.includes("'hospital_ceo'")
  )) {
    return;
  }

  db.pragma('foreign_keys = OFF');
  try {
    db.transaction(() => {
      db.exec(`
        CREATE TABLE users_with_new_roles (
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
        INSERT INTO users_with_new_roles
          (id, full_name, username, password_hash, role, unit_id, must_change_password, is_active, created_at, deleted_at)
        SELECT id, full_name, username, password_hash, role, unit_id, must_change_password, is_active, created_at, deleted_at
        FROM users;
        DROP TABLE users;
        ALTER TABLE users_with_new_roles RENAME TO users;
      `);
    })();
  } catch (error) {
    throw error;
  } finally {
    db.pragma('foreign_keys = ON');
  }
}

migrateUserRoles();

function getDb() {
  return db;
}

function reloadDb() {
  try { db.close(); } catch (_) {}
  db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  initSchema();
  ensureFiscalMonths(db);
  migrateUserRoles();
  return db;
}

module.exports = { getDb, reloadDb, initSchema };
