const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../config/env');
const { getDb } = require('../db/connection');

const COOKIE_NAME = 'adare_apts_token';
const UNIT_COORDINATOR_ROLES = ['unit_coordinator', 'unit_head'];

function isUnitCoordinator(role) {
  return UNIT_COORDINATOR_ROLES.includes(role);
}

function signToken(user) {
  return jwt.sign(
    { id: user.id, username: user.username, role: user.role, unit_id: user.unit_id },
    JWT_SECRET,
    { expiresIn: '12h' }
  );
}

function requireAuth(req, res, next) {
  const token = req.cookies && req.cookies[COOKIE_NAME];
  if (!token) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const db = getDb();
    const user = db.prepare(
      'SELECT id, full_name, username, role, unit_id, must_change_password, is_active FROM users WHERE id = ? AND deleted_at IS NULL'
    ).get(payload.id);
    if (!user || !user.is_active) {
      return res.status(401).json({ error: 'Session expired or user inactive.' });
    }
    req.user = user;
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token.' });
  }
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions for this action.' });
    }
    next();
  };
}

module.exports = { COOKIE_NAME, signToken, requireAuth, requireRole, isUnitCoordinator };
