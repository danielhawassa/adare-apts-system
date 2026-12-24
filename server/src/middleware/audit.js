const { getDb } = require('../db/connection');

function writeAudit({ user, action, entity_table, entity_id = null, old_value = null, new_value = null }) {
  try {
    const db = getDb();
    db.prepare(`
      INSERT INTO audit_logs (user_id, username, action, entity_table, entity_id, old_value_json, new_value_json)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      user ? user.id : null,
      user ? user.username : 'system',
      action,
      entity_table,
      entity_id != null ? String(entity_id) : null,
      old_value != null ? JSON.stringify(old_value) : null,
      new_value != null ? JSON.stringify(new_value) : null
    );
  } catch (err) {
    console.error('Audit log error:', err.message);
  }
}

module.exports = { writeAudit };
