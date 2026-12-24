const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../../.env') });

const required = [
  'PORT',
  'HOST',
  'CLIENT_ORIGIN',
  'JWT_SECRET',
  'DB_PATH',
  'BACKUP_DIR',
  'ADMIN_USERNAME',
  'ADMIN_PASSWORD',
  'ADMIN_FULL_NAME',
];
const missing = required.filter((name) => !process.env[name] || !process.env[name].trim());
if (missing.length) {
  throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
}

const PORT = Number(process.env.PORT);
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}

const NODE_ENV = process.env.NODE_ENV || 'development';
const JWT_SECRET = process.env.JWT_SECRET.trim();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
if (NODE_ENV === 'production') {
  if (JWT_SECRET.length < 32 || /replace|change.?me|example|dev-only/i.test(JWT_SECRET)) {
    throw new Error('Production JWT_SECRET must be a unique random value of at least 32 characters.');
  }
  if (ADMIN_PASSWORD.length < 12 || ADMIN_PASSWORD === 'ChangeMe123!') {
    throw new Error('Production ADMIN_PASSWORD must be a unique value of at least 12 characters.');
  }
}

const CLIENT_ORIGINS = process.env.CLIENT_ORIGIN.split(',').map((origin) => origin.trim()).filter(Boolean);
if (!CLIENT_ORIGINS.length) throw new Error('CLIENT_ORIGIN must contain at least one allowed origin.');

module.exports = {
  PORT,
  HOST: process.env.HOST.trim(),
  NODE_ENV,
  CLIENT_ORIGINS,
  DB_PATH: path.resolve(__dirname, '../../', process.env.DB_PATH.trim()),
  BACKUP_DIR: path.resolve(__dirname, '../../', process.env.BACKUP_DIR.trim()),
  JWT_SECRET,
  ADMIN_USERNAME: process.env.ADMIN_USERNAME.trim(),
  ADMIN_PASSWORD,
  ADMIN_FULL_NAME: process.env.ADMIN_FULL_NAME.trim(),
};
