const fs = require('fs');
const path = require('path');
const { getDb, reloadDb } = require('../db/connection');
const { BACKUP_DIR, DB_PATH } = require('../config/env');

fs.mkdirSync(BACKUP_DIR, { recursive: true });

function timestamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function pruneBackups() {
  const files = fs.readdirSync(BACKUP_DIR)
    .filter((f) => f.endsWith('.db'))
    .map((f) => ({ name: f, full: path.join(BACKUP_DIR, f), mtime: fs.statSync(path.join(BACKUP_DIR, f)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);

  const daily = files.filter((f) => f.name.includes('_daily_') || f.name.includes('_startup_'));
  const monthly = files.filter((f) => f.name.includes('_monthly_'));

  daily.slice(30).forEach((f) => { try { fs.unlinkSync(f.full); } catch (_) {} });
  monthly.slice(12).forEach((f) => { try { fs.unlinkSync(f.full); } catch (_) {} });
}

async function createBackup(type = 'manual', userId = null) {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const fileName = `adare_apts_${type}_${timestamp()}.db`;
  const dest = path.join(BACKUP_DIR, fileName);
  const db = getDb();
  await db.backup(dest);
  const size = fs.statSync(dest).size;
  db.prepare(`
    INSERT INTO backup_logs (backup_type, file_name, file_size_bytes, created_by)
    VALUES (?, ?, ?, ?)
  `).run(type, fileName, size, userId);
  pruneBackups();
  return { file_name: fileName, file_size_bytes: size, backup_type: type };
}

async function restoreBackupFromFile(uploadedFilePath, userId = null) {
  await createBackup('pre_restore', userId);
  const db = getDb();
  try { db.close(); } catch (_) {}
  fs.copyFileSync(uploadedFilePath, DB_PATH);
  reloadDb();
  return { ok: true };
}

function listBackups() {
  const db = getDb();
  return db.prepare(`
    SELECT b.*, u.username
    FROM backup_logs b
    LEFT JOIN users u ON u.id = b.created_by
    ORDER BY b.id DESC
    LIMIT 100
  `).all();
}

module.exports = { createBackup, restoreBackupFromFile, listBackups, pruneBackups };
