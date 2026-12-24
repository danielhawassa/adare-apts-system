const fs = require('fs');
const path = require('path');
const { DB_PATH, BACKUP_DIR } = require('./config/env');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
fs.mkdirSync(BACKUP_DIR, { recursive: true });

const { getDb } = require('./db/connection');
const db = getDb();
const unitCount = db.prepare('SELECT COUNT(*) AS count FROM units').get().count;
if (unitCount === 0) require('./db/seed');

require('./index');
