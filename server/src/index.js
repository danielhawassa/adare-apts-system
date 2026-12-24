const fs = require('fs');
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const cron = require('node-cron');
const multer = require('multer');
const XLSX = require('xlsx');
const { z } = require('zod');

const { PORT, HOST, CLIENT_ORIGINS, BACKUP_DIR, NODE_ENV } = require('./config/env');
const { getDb } = require('./db/connection');
const { COOKIE_NAME, signToken, requireAuth, requireRole, isUnitCoordinator } = require('./middleware/auth');
const { writeAudit } = require('./middleware/audit');
const { calcDispensary, calcStore, calcService, r2 } = require('./utils/calculations');
const { createBackup, restoreBackupFromFile, listBackups } = require('./services/backup.service');

const app = express();
const upload = multer({ dest: path.join(BACKUP_DIR, 'uploads_tmp') });

if (NODE_ENV === 'production') app.set('trust proxy', 1);
app.use(helmet());
app.use(cors({ origin: CLIENT_ORIGINS, credentials: true }));
app.use(cookieParser());
app.use(express.json({ limit: '5mb' }));

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  message: { error: 'Too many login attempts. Please try again in 15 minutes.' },
});

app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'Adare General Hospital APTS API' }));

// ================= AUTH =================
app.post('/api/auth/login', loginLimiter, (req, res) => {
  const schema = z.object({ username: z.string().min(1), password: z.string().min(1) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Username and password are required.' });

  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE LOWER(username) = LOWER(?) AND deleted_at IS NULL AND is_active = 1').get(parsed.data.username.trim());
  if (!user || !bcrypt.compareSync(parsed.data.password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid username or password.' });
  }

  const token = signToken(user);
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: NODE_ENV === 'production',
    maxAge: 12 * 60 * 60 * 1000,
  });

  writeAudit({ user, action: 'LOGIN', entity_table: 'users', entity_id: user.id });
  res.json({
    user: {
      id: user.id,
      full_name: user.full_name,
      username: user.username,
      role: user.role,
      unit_id: user.unit_id,
      must_change_password: Boolean(user.must_change_password),
    },
  });
});

app.post('/api/auth/logout', (_req, res) => {
  res.clearCookie(COOKIE_NAME);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ user: { ...req.user, must_change_password: Boolean(req.user.must_change_password) } });
});

app.post('/api/auth/change-password', requireAuth, (req, res) => {
  const schema = z.object({ currentPassword: z.string().min(1), newPassword: z.string().min(8) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'New password must be at least 8 characters.' });

  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!bcrypt.compareSync(parsed.data.currentPassword, user.password_hash)) {
    return res.status(400).json({ error: 'Current password is incorrect.' });
  }
  const hash = bcrypt.hashSync(parsed.data.newPassword, 10);
  db.prepare('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?').run(hash, req.user.id);
  writeAudit({ user: req.user, action: 'UPDATE', entity_table: 'users', entity_id: req.user.id, new_value: { passwordChanged: true } });
  res.json({ ok: true });
});

// ================= REFERENCE META =================
app.get('/api/meta', requireAuth, (_req, res) => {
  const db = getDb();
  const units = db.prepare('SELECT * FROM units WHERE is_active = 1 ORDER BY sort_order').all()
    .filter((unit) => !isUnitCoordinator(_req.user.role) || unit.id === _req.user.unit_id);
  res.json({
    units,
    months: db.prepare('SELECT * FROM fiscal_months ORDER BY CAST(fiscal_year AS INTEGER) DESC, month_order').all(),
    fiscalYears: db.prepare('SELECT DISTINCT fiscal_year FROM fiscal_months ORDER BY CAST(fiscal_year AS INTEGER) DESC, fiscal_year DESC').all().map((row) => row.fiscal_year),
    leadership: db.prepare('SELECT * FROM leadership_contacts ORDER BY id').all(),
  });
});

// ================= DASHBOARD =================
app.get('/api/dashboard', requireAuth, (req, res) => {
  const db = getDb();
  const { month_id, unit_id, fiscal_year } = req.query;
  const coordinator = isUnitCoordinator(req.user.role);
  if (coordinator && !req.user.unit_id) return res.status(403).json({ error: 'A unit must be assigned to this account.' });
  const scopedUnitId = coordinator ? req.user.unit_id : unit_id;

  let where = 'd.deleted_at IS NULL';
  const params = [];
  if (month_id && month_id !== 'all') { where += ' AND d.month_id = ?'; params.push(Number(month_id)); }
  if (fiscal_year && fiscal_year !== 'all') {
    where += ' AND d.month_id IN (SELECT id FROM fiscal_months WHERE fiscal_year = ?)';
    params.push(fiscal_year);
  }
  if (scopedUnitId && scopedUnitId !== 'all') { where += ' AND d.unit_id = ?'; params.push(Number(scopedUnitId)); }

  const rows = db.prepare(`SELECT d.*, u.name_en, u.name_am FROM dispensary_entries d JOIN units u ON u.id = d.unit_id WHERE ${where}`).all(...params);
  const totals = rows.reduce((acc, row) => {
    const c = calcDispensary(row);
    for (const k of ['beginning_stock','stock_received','stock_available','sales_cash','sales_credit','sales_free','sales_cbhi','sales_maternity','sales_oi_program','total_price_dispensed','cost_of_medicines','gross_profit','expired_damaged','physical_soh','calculated_ending_balance','inventory_discrepancy','non_cash_total']) {
      acc[k] = r2((acc[k] || 0) + c[k]);
    }
    return acc;
  }, {});
  totals.wastage_pct = totals.stock_available > 0 ? r2((totals.expired_damaged / totals.stock_available) * 100) : 0;

  // By unit chart
  const byUnit = db.prepare('SELECT id, name_en, name_am FROM units WHERE category = ? ORDER BY sort_order').all('dispensary')
    .filter((u) => !coordinator || u.id === req.user.unit_id).map((u) => {
    const uRows = rows.filter((r) => r.unit_id === u.id);
    const sales = r2(uRows.reduce((s, r) => s + calcDispensary(r).total_price_dispensed, 0));
    const profit = r2(uRows.reduce((s, r) => s + calcDispensary(r).gross_profit, 0));
    const variance = r2(uRows.reduce((s, r) => s + calcDispensary(r).inventory_discrepancy, 0));
    return { ...u, sales, profit, variance };
  });

  // Monthly trend
  const months = fiscal_year && fiscal_year !== 'all'
    ? db.prepare('SELECT * FROM fiscal_months WHERE fiscal_year = ? ORDER BY month_order').all(fiscal_year)
    : db.prepare('SELECT * FROM fiscal_months ORDER BY CAST(fiscal_year AS INTEGER) DESC, month_order').all();
  const trend = months.map((m) => {
    let tw = 'deleted_at IS NULL AND month_id = ?';
    const tp = [m.id];
    if (scopedUnitId && scopedUnitId !== 'all') { tw += ' AND unit_id = ?'; tp.push(Number(scopedUnitId)); }
    const mRows = db.prepare(`SELECT * FROM dispensary_entries WHERE ${tw}`).all(...tp);
    const sales = r2(mRows.reduce((s, r) => s + calcDispensary(r).total_price_dispensed, 0));
    const profit = r2(mRows.reduce((s, r) => s + calcDispensary(r).gross_profit, 0));
    return { month_id: m.id, code: m.code, name_am: m.name_am, fiscal_year: m.fiscal_year, label: `${m.code} ${m.fiscal_year}`, sales, profit };
  });

  // Service patients for selected month
  let patients = 0;
  if (!coordinator && month_id && month_id !== 'all') {
    const sw = db.prepare('SELECT * FROM service_workload_entries WHERE month_id = ? AND deleted_at IS NULL').get(Number(month_id));
    if (sw) patients = calcService(sw, totals.sales_cash || 0).total_patients;
  } else if (!coordinator) {
    const serviceRows = fiscal_year && fiscal_year !== 'all'
      ? db.prepare('SELECT * FROM service_workload_entries WHERE deleted_at IS NULL AND month_id IN (SELECT id FROM fiscal_months WHERE fiscal_year = ?)').all(fiscal_year)
      : db.prepare('SELECT * FROM service_workload_entries WHERE deleted_at IS NULL').all();
    serviceRows.forEach((sw) => {
      patients += calcService(sw, 0).total_patients;
    });
  }

  res.json({ totals, patients, byUnit, trend });
});

// ================= DISPENSARY ENTRIES =================
app.get('/api/dispensaries', requireAuth, (req, res) => {
  const db = getDb();
  const { unit_id, month_id } = req.query;
  let where = 'd.deleted_at IS NULL';
  const params = [];
  if (isUnitCoordinator(req.user.role)) {
    if (!req.user.unit_id) return res.status(403).json({ error: 'A unit must be assigned to this account.' });
    where += ' AND d.unit_id = ?'; params.push(req.user.unit_id);
  } else if (unit_id) {
    where += ' AND d.unit_id = ?'; params.push(Number(unit_id));
  }
  if (month_id) { where += ' AND d.month_id = ?'; params.push(Number(month_id)); }
  const rows = db.prepare(`
    SELECT d.*, u.name_en, u.name_am, m.code AS month_code, m.name_am AS month_am
    FROM dispensary_entries d
    JOIN units u ON u.id = d.unit_id
    JOIN fiscal_months m ON m.id = d.month_id
    WHERE ${where}
    ORDER BY m.month_order, u.sort_order
  `).all(...params);
  res.json(rows.map((r) => ({ ...r, computed: calcDispensary(r) })));
});

const dispSchema = z.object({
  unit_id: z.number().int().positive(),
  month_id: z.number().int().positive(),
  beginning_stock: z.number().min(0),
  stock_received: z.number().min(0),
  markup_rate: z.number().min(0).max(2).default(0.25),
  sales_cash: z.number().min(0),
  sales_credit: z.number().min(0),
  sales_free: z.number().min(0),
  sales_cbhi: z.number().min(0),
  sales_maternity: z.number().min(0),
  sales_oi_program: z.number().min(0),
  expired_damaged: z.number().min(0),
  physical_soh: z.number().min(0),
});

app.put('/api/dispensaries', requireAuth, requireRole('admin', 'unit_coordinator', 'pharmacy_head', 'unit_head', 'pharmacy_director', 'apts_accountant'), (req, res) => {
  const parsed = dispSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });
  const d = parsed.data;
  if (isUnitCoordinator(req.user.role) && req.user.unit_id !== d.unit_id) {
    return res.status(403).json({ error: 'Unit coordinators can only edit their assigned unit.' });
  }
  const db = getDb();
  const old = db.prepare('SELECT * FROM dispensary_entries WHERE unit_id = ? AND month_id = ?').get(d.unit_id, d.month_id);
  db.prepare(`
    INSERT INTO dispensary_entries (
      unit_id, month_id, beginning_stock, stock_received, markup_rate,
      sales_cash, sales_credit, sales_free, sales_cbhi, sales_maternity, sales_oi_program,
      expired_damaged, physical_soh, updated_by, updated_at, deleted_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), NULL)
    ON CONFLICT(unit_id, month_id) DO UPDATE SET
      beginning_stock=excluded.beginning_stock, stock_received=excluded.stock_received, markup_rate=excluded.markup_rate,
      sales_cash=excluded.sales_cash, sales_credit=excluded.sales_credit, sales_free=excluded.sales_free,
      sales_cbhi=excluded.sales_cbhi, sales_maternity=excluded.sales_maternity, sales_oi_program=excluded.sales_oi_program,
      expired_damaged=excluded.expired_damaged, physical_soh=excluded.physical_soh,
      updated_by=excluded.updated_by, updated_at=datetime('now'), deleted_at=NULL
  `).run(d.unit_id, d.month_id, d.beginning_stock, d.stock_received, d.markup_rate, d.sales_cash, d.sales_credit, d.sales_free, d.sales_cbhi, d.sales_maternity, d.sales_oi_program, d.expired_damaged, d.physical_soh, req.user.id);
  writeAudit({ user: req.user, action: old ? 'UPDATE' : 'CREATE', entity_table: 'dispensary_entries', entity_id: `${d.unit_id}:${d.month_id}`, old_value: old, new_value: d });
  res.json({ ok: true, computed: calcDispensary(d) });
});

// ================= STORE ENTRIES =================
app.get('/api/stores', requireAuth, requireRole('admin', 'pharmacy_head', 'pharmacy_director', 'apts_accountant', 'store_manager'), (req, res) => {
  const db = getDb();
  const { unit_id, month_id } = req.query;
  let where = 's.deleted_at IS NULL';
  const params = [];
  if (unit_id) { where += ' AND s.unit_id = ?'; params.push(Number(unit_id)); }
  if (month_id) { where += ' AND s.month_id = ?'; params.push(Number(month_id)); }
  const rows = db.prepare(`
    SELECT s.*, u.name_en, u.name_am, m.code AS month_code, m.name_am AS month_am
    FROM store_entries s
    JOIN units u ON u.id = s.unit_id
    JOIN fiscal_months m ON m.id = s.month_id
    WHERE ${where}
    ORDER BY m.month_order, u.sort_order
  `).all(...params);
  res.json(rows.map((r) => ({ ...r, computed: calcStore(r) })));
});

const storeSchema = z.object({
  unit_id: z.number().int().positive(),
  month_id: z.number().int().positive(),
  beginning_stock: z.number().min(0),
  received_m19: z.number().min(0),
  issued_apts_m22: z.number().min(0),
  issued_lab: z.number().min(0),
  issued_other_sdu: z.number().min(0),
  expired_damaged_transferred: z.number().min(0),
  physical_soh: z.number().min(0),
});

app.put('/api/stores', requireAuth, requireRole('admin', 'pharmacy_head', 'pharmacy_director', 'store_manager', 'apts_accountant'), (req, res) => {
  const parsed = storeSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });
  const s = parsed.data;
  const db = getDb();
  const old = db.prepare('SELECT * FROM store_entries WHERE unit_id = ? AND month_id = ?').get(s.unit_id, s.month_id);
  db.prepare(`
    INSERT INTO store_entries (
      unit_id, month_id, beginning_stock, received_m19, issued_apts_m22, issued_lab,
      issued_other_sdu, expired_damaged_transferred, physical_soh, updated_by, updated_at, deleted_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), NULL)
    ON CONFLICT(unit_id, month_id) DO UPDATE SET
      beginning_stock=excluded.beginning_stock, received_m19=excluded.received_m19,
      issued_apts_m22=excluded.issued_apts_m22, issued_lab=excluded.issued_lab,
      issued_other_sdu=excluded.issued_other_sdu, expired_damaged_transferred=excluded.expired_damaged_transferred,
      physical_soh=excluded.physical_soh, updated_by=excluded.updated_by, updated_at=datetime('now'), deleted_at=NULL
  `).run(s.unit_id, s.month_id, s.beginning_stock, s.received_m19, s.issued_apts_m22, s.issued_lab, s.issued_other_sdu, s.expired_damaged_transferred, s.physical_soh, req.user.id);
  writeAudit({ user: req.user, action: old ? 'UPDATE' : 'CREATE', entity_table: 'store_entries', entity_id: `${s.unit_id}:${s.month_id}`, old_value: old, new_value: s });
  res.json({ ok: true, computed: calcStore(s) });
});

// ================= SERVICE & WORKLOAD =================
app.get('/api/service', requireAuth, requireRole('admin', 'pharmacy_head', 'pharmacy_director', 'apts_accountant'), (req, res) => {
  const db = getDb();
  const { month_id } = req.query;
  let rows = month_id
    ? db.prepare('SELECT * FROM service_workload_entries WHERE month_id = ? AND deleted_at IS NULL').all(Number(month_id))
    : db.prepare('SELECT s.*, m.code AS month_code, m.name_am AS month_am FROM service_workload_entries s JOIN fiscal_months m ON m.id = s.month_id WHERE s.deleted_at IS NULL ORDER BY m.month_order').all();
  res.json(rows.map((r) => {
    const cashRow = db.prepare('SELECT COALESCE(SUM(sales_cash),0) AS cash FROM dispensary_entries WHERE month_id = ? AND deleted_at IS NULL').get(r.month_id);
    return calcService(r, cashRow ? cashRow.cash : 0);
  }));
});

app.put('/api/service', requireAuth, requireRole('admin', 'pharmacy_head', 'pharmacy_director', 'apts_accountant'), (req, res) => {
  const db = getDb();
  const count = z.coerce.number().int().min(0).default(0);
  const schema = z.object({
    month_id: z.coerce.number().int().positive(),
    pts_cash: count,
    pts_credit: count,
    pts_free: count,
    pts_staff: count,
    pts_cbhi: count,
    pts_maternity: count,
    pts_art_oi: count,
    pts_malaria_tb: count,
    pts_sam_mam: count,
    active_dispensers: z.coerce.number().min(0).default(0),
    working_days: z.coerce.number().int().min(1).default(30),
    counseling_sessions: count,
    total_prescriptions: count,
    total_medicines_dispensed: count,
    key_meds_available_pct: z.coerce.number().min(0).max(100).default(0),
    rx_problems: count,
    dtp_count: count,
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });
  const s = parsed.data;
  const old = db.prepare('SELECT * FROM service_workload_entries WHERE month_id = ?').get(Number(s.month_id));
  db.prepare(`
    INSERT INTO service_workload_entries (
      month_id, pts_cash, pts_credit, pts_free, pts_staff, pts_cbhi, pts_maternity,
      pts_art_oi, pts_malaria_tb, pts_sam_mam, active_dispensers, working_days,
      counseling_sessions, total_prescriptions, total_medicines_dispensed,
      key_meds_available_pct, rx_problems, dtp_count, updated_by, updated_at, deleted_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), NULL)
    ON CONFLICT(month_id) DO UPDATE SET
      pts_cash=excluded.pts_cash, pts_credit=excluded.pts_credit, pts_free=excluded.pts_free,
      pts_staff=excluded.pts_staff, pts_cbhi=excluded.pts_cbhi, pts_maternity=excluded.pts_maternity,
      pts_art_oi=excluded.pts_art_oi, pts_malaria_tb=excluded.pts_malaria_tb, pts_sam_mam=excluded.pts_sam_mam,
      active_dispensers=excluded.active_dispensers, working_days=excluded.working_days,
      counseling_sessions=excluded.counseling_sessions, total_prescriptions=excluded.total_prescriptions,
      total_medicines_dispensed=excluded.total_medicines_dispensed, key_meds_available_pct=excluded.key_meds_available_pct,
      rx_problems=excluded.rx_problems, dtp_count=excluded.dtp_count, updated_by=excluded.updated_by,
      updated_at=datetime('now'), deleted_at=NULL
  `).run(
    Number(s.month_id), Number(s.pts_cash||0), Number(s.pts_credit||0), Number(s.pts_free||0),
    Number(s.pts_staff||0), Number(s.pts_cbhi||0), Number(s.pts_maternity||0), Number(s.pts_art_oi||0),
    Number(s.pts_malaria_tb||0), Number(s.pts_sam_mam||0), Number(s.active_dispensers||0), Number(s.working_days||30),
    Number(s.counseling_sessions||0), Number(s.total_prescriptions||0), Number(s.total_medicines_dispensed||0),
    Number(s.key_meds_available_pct||0), Number(s.rx_problems||0), Number(s.dtp_count||0), req.user.id
  );
  writeAudit({ user: req.user, action: old ? 'UPDATE' : 'CREATE', entity_table: 'service_workload_entries', entity_id: s.month_id, old_value: old, new_value: s });
  res.json({ ok: true });
});

// ================= STAFF REGISTRY (6-MONTH ROTATIONS) =================
app.get('/api/staff/rotations', requireAuth, (_req, res) => {
  const db = getDb();
  const rots = db.prepare('SELECT * FROM staff_rotations WHERE deleted_at IS NULL ORDER BY id').all();
  const assignStmt = db.prepare(`
    SELECT a.*, u.name_en, u.name_am, u.category
    FROM staff_assignments a
    JOIN units u ON u.id = a.unit_id
    WHERE a.rotation_id = ?
    ORDER BY u.sort_order
  `);
  res.json(rots.map((r) => ({ ...r, months: JSON.parse(r.months_json || '[]'), assignments: assignStmt.all(r.id) })));
});

app.post('/api/staff/rotations', requireAuth, requireRole('admin', 'pharmacy_head', 'pharmacy_director'), (req, res) => {
  const db = getDb();
  const { fiscal_year, name_en, name_am, start_month_code, end_month_code, months } = req.body;
  const info = db.prepare(`
    INSERT INTO staff_rotations (fiscal_year, name_en, name_am, start_month_code, end_month_code, months_json)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(fiscal_year || '2019 E.C.', name_en, name_am || name_en, start_month_code, end_month_code, JSON.stringify(months || []));
  const rotId = info.lastInsertRowid;
  const units = db.prepare('SELECT id FROM units ORDER BY sort_order').all();
  const ins = db.prepare('INSERT INTO staff_assignments (rotation_id, unit_id) VALUES (?, ?)');
  units.forEach((u) => ins.run(rotId, u.id));
  writeAudit({ user: req.user, action: 'CREATE', entity_table: 'staff_rotations', entity_id: rotId, new_value: req.body });
  res.status(201).json({ ok: true, id: rotId });
});

app.put('/api/staff/assignments/:rotationId/:unitId', requireAuth, requireRole('admin', 'pharmacy_head', 'pharmacy_director'), (req, res) => {
  const db = getDb();
  const { rotationId, unitId } = req.params;
  const a = req.body;
  const old = db.prepare('SELECT * FROM staff_assignments WHERE rotation_id = ? AND unit_id = ?').get(Number(rotationId), Number(unitId));
  db.prepare(`
    INSERT INTO staff_assignments (
      rotation_id, unit_id, coordinator_name, head_name,
      pharmacist_1, pharmacist_2, pharmacist_3, pharmacist_4, pharmacist_5,
      pharmacist_6, pharmacist_7, pharmacist_8, pharmacist_9, pharmacist_10, updated_by, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(rotation_id, unit_id) DO UPDATE SET
      coordinator_name=excluded.coordinator_name, head_name=excluded.head_name,
      pharmacist_1=excluded.pharmacist_1, pharmacist_2=excluded.pharmacist_2, pharmacist_3=excluded.pharmacist_3,
      pharmacist_4=excluded.pharmacist_4, pharmacist_5=excluded.pharmacist_5, pharmacist_6=excluded.pharmacist_6,
      pharmacist_7=excluded.pharmacist_7, pharmacist_8=excluded.pharmacist_8, pharmacist_9=excluded.pharmacist_9,
      pharmacist_10=excluded.pharmacist_10, updated_by=excluded.updated_by, updated_at=datetime('now')
  `).run(
    Number(rotationId), Number(unitId), a.coordinator_name||'', a.head_name||'',
    a.pharmacist_1||'', a.pharmacist_2||'', a.pharmacist_3||'', a.pharmacist_4||'', a.pharmacist_5||'',
    a.pharmacist_6||'', a.pharmacist_7||'', a.pharmacist_8||'', a.pharmacist_9||'', a.pharmacist_10||'', req.user.id
  );
  writeAudit({ user: req.user, action: 'UPDATE', entity_table: 'staff_assignments', entity_id: `${rotationId}:${unitId}`, old_value: old, new_value: a });
  res.json({ ok: true });
});

// ================= REPORT (WITH MONTH-AWARE ROTATION) =================
app.get('/api/reports/printable', requireAuth, (req, res) => {
  const db = getDb();
  const monthId = Number(req.query.month_id);
  const coordinator = isUnitCoordinator(req.user.role);
  if (coordinator && !req.user.unit_id) return res.status(403).json({ error: 'A unit must be assigned to this account.' });
  const unitId = coordinator
    ? req.user.unit_id
    : req.query.unit_id && req.query.unit_id !== 'all' ? Number(req.query.unit_id) : null;
  const month = db.prepare('SELECT * FROM fiscal_months WHERE id = ?').get(monthId);
  if (!month) return res.status(404).json({ error: 'Month not found.' });

  const rots = db.prepare('SELECT * FROM staff_rotations WHERE deleted_at IS NULL AND fiscal_year = ? ORDER BY id').all(month.fiscal_year);
  const activeRot = rots.find((r) => JSON.parse(r.months_json || '[]').includes(month.code)) || rots[0] || null;

  const dispRows = db.prepare(`
    SELECT d.*, u.name_en, u.name_am FROM dispensary_entries d
    JOIN units u ON u.id = d.unit_id
    WHERE d.month_id = ? AND d.deleted_at IS NULL ${unitId ? 'AND d.unit_id = ?' : ''}
    ORDER BY u.sort_order
  `).all(...(unitId ? [monthId, unitId] : [monthId])).map((r) => ({ ...r, computed: calcDispensary(r) }));

  const storeRows = coordinator || unitId ? [] : db.prepare(`
    SELECT s.*, u.name_en, u.name_am FROM store_entries s
    JOIN units u ON u.id = s.unit_id
    WHERE s.month_id = ? AND s.deleted_at IS NULL
    ORDER BY u.sort_order
  `).all(monthId).map((r) => ({ ...r, computed: calcStore(r) }));

  const staff = activeRot
    ? db.prepare(`
        SELECT a.*, u.name_en, u.name_am, u.category FROM staff_assignments a
        JOIN units u ON u.id = a.unit_id
        WHERE a.rotation_id = ? ${unitId ? 'AND a.unit_id = ?' : ''}
        ORDER BY u.sort_order
      `).all(...(unitId ? [activeRot.id, unitId] : [activeRot.id]))
    : [];

  const entryIds = [...dispRows, ...storeRows].map((row) => `${row.unit_id}:${monthId}`);
  const transactions = entryIds.length
    ? db.prepare(`
        SELECT al.id, al.entity_table, al.action, al.created_at, al.username,
          u.name_en AS unit_name
        FROM audit_logs al
        JOIN units u ON u.id = CAST(substr(al.entity_id, 1, instr(al.entity_id, ':') - 1) AS INTEGER)
        WHERE al.entity_table IN ('dispensary_entries', 'store_entries')
          AND al.entity_id IN (${entryIds.map(() => '?').join(', ')})
        ORDER BY al.id DESC
        LIMIT 100
      `).all(...entryIds)
    : [];
  const service = db.prepare(`
    SELECT * FROM service_workload_entries
    WHERE month_id = ? AND deleted_at IS NULL
  `).get(monthId) || null;

  const leadership = db.prepare('SELECT * FROM leadership_contacts ORDER BY id').all();
  res.json({ month, activeRotation: activeRot, dispensaries: dispRows, stores: storeRows, staff, leadership, service, transactions });
});

// ================= TREND & CHALLENGES =================
app.get('/api/challenges', requireAuth, (req, res) => {
  const db = getDb();
  const monthId = req.query.month_id ? Number(req.query.month_id) : null;
  const autoFlags = [];
  if (monthId) {
    const rows = db.prepare('SELECT d.*, u.name_en FROM dispensary_entries d JOIN units u ON u.id = d.unit_id WHERE d.month_id = ? AND d.deleted_at IS NULL').all(monthId);
    rows.forEach((r) => {
      const c = calcDispensary(r);
      if (c.total_price_dispensed === 0) autoFlags.push({ severity: 'medium', unit: r.name_en, issue: 'Unreported month (0.00 Birr sales).' });
      if (c.wastage_pct > 2) autoFlags.push({ severity: 'high', unit: r.name_en, issue: `Expiry/wastage ${c.wastage_pct}% exceeds 2% EHSTG ceiling.` });
      if (c.stock_available > 0 && Math.abs(c.inventory_discrepancy) > c.stock_available * 0.01) {
        autoFlags.push({ severity: 'high', unit: r.name_en, issue: `Inventory discrepancy ${c.inventory_discrepancy} Birr exceeds 1% tolerance.` });
      }
      if (c.sales_cbhi > 0) autoFlags.push({ severity: 'info', unit: r.name_en, issue: `Pending CBHI claim: ${c.sales_cbhi.toLocaleString()} Birr.` });
    });
  }
  const manual = db.prepare(`
    SELECT c.*, u.name_en AS unit_name, m.code AS month_code
    FROM challenges c
    LEFT JOIN units u ON u.id = c.unit_id
    LEFT JOIN fiscal_months m ON m.id = c.month_id
    WHERE c.deleted_at IS NULL
    ORDER BY c.id DESC
  `).all();
  res.json({ autoFlags, manual });
});

app.post('/api/challenges', requireAuth, requireRole('admin'), (req, res) => {
  const db = getDb();
  const { unit_id, month_id, title, description, proposed_solution, status } = req.body;
  if (!title) return res.status(400).json({ error: 'Title is required.' });
  const info = db.prepare(`
    INSERT INTO challenges (unit_id, month_id, title, description, proposed_solution, status, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(unit_id || null, month_id || null, title, description || '', proposed_solution || '', status || 'open', req.user.id);
  writeAudit({ user: req.user, action: 'CREATE', entity_table: 'challenges', entity_id: info.lastInsertRowid, new_value: req.body });
  res.status(201).json({ ok: true, id: info.lastInsertRowid });
});

// ================= USERS & AUDIT (ADMIN ONLY) =================
app.get('/api/users', requireAuth, requireRole('admin'), (_req, res) => {
  const db = getDb();
  res.json(db.prepare('SELECT id, full_name, username, role, unit_id, must_change_password, is_active, created_at FROM users WHERE deleted_at IS NULL ORDER BY id').all());
});

app.post('/api/users', requireAuth, requireRole('admin'), (req, res) => {
  const schema = z.object({
    full_name: z.string().min(2),
    username: z.string().min(3),
    password: z.string().min(8),
    role: z.enum(['admin', 'unit_coordinator', 'pharmacy_head', 'finance_head', 'hospital_ceo']),
    unit_id: z.number().int().positive().nullable().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });
  const u = parsed.data;
  const db = getDb();
  if (u.role === 'unit_coordinator') {
    const unit = u.unit_id && db.prepare("SELECT id FROM units WHERE id = ? AND category = 'dispensary' AND is_active = 1").get(u.unit_id);
    if (!unit) return res.status(400).json({ error: 'Choose an active dispensary for the unit coordinator.' });
  } else if (u.unit_id != null) {
    return res.status(400).json({ error: 'Only unit coordinators can be assigned a unit.' });
  }
  const hash = bcrypt.hashSync(u.password, 10);
  const info = db.prepare('INSERT INTO users (full_name, username, password_hash, role, unit_id, must_change_password) VALUES (?, ?, ?, ?, ?, 1)').run(u.full_name, u.username, hash, u.role, u.unit_id || null);
  writeAudit({ user: req.user, action: 'CREATE', entity_table: 'users', entity_id: info.lastInsertRowid, new_value: { username: u.username, role: u.role } });
  res.status(201).json({ ok: true, id: info.lastInsertRowid });
});

app.put('/api/users/:id', requireAuth, requireRole('admin'), (req, res) => {
  const schema = z.object({
    role: z.enum(['admin', 'unit_coordinator', 'pharmacy_head', 'finance_head', 'hospital_ceo']),
    unit_id: z.number().int().positive().nullable(),
    is_active: z.boolean(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });

  const db = getDb();
  const userId = Number(req.params.id);
  const existing = db.prepare('SELECT id, role, unit_id, is_active FROM users WHERE id = ? AND deleted_at IS NULL').get(userId);
  if (!existing) return res.status(404).json({ error: 'User not found.' });
  if (userId === req.user.id) return res.status(400).json({ error: 'You cannot change your own role or account status.' });

  const u = parsed.data;
  if (u.role === 'unit_coordinator') {
    const unit = u.unit_id && db.prepare("SELECT id FROM units WHERE id = ? AND category = 'dispensary' AND is_active = 1").get(u.unit_id);
    if (!unit) return res.status(400).json({ error: 'Choose an active dispensary for the unit coordinator.' });
  } else if (u.unit_id != null) {
    return res.status(400).json({ error: 'Only unit coordinators can be assigned a unit.' });
  }

  if (existing.role === 'admin' && (u.role !== 'admin' || !u.is_active)) {
    const otherAdmins = db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND is_active = 1 AND deleted_at IS NULL AND id != ?").get(userId).count;
    if (otherAdmins === 0) return res.status(400).json({ error: 'At least one active administrator must remain.' });
  }

  db.prepare('UPDATE users SET role = ?, unit_id = ?, is_active = ? WHERE id = ?')
    .run(u.role, u.unit_id, Number(u.is_active), userId);
  writeAudit({
    user: req.user,
    action: 'UPDATE',
    entity_table: 'users',
    entity_id: userId,
    old_value: existing,
    new_value: { role: u.role, unit_id: u.unit_id, is_active: u.is_active },
  });
  res.json({ ok: true });
});

app.get('/api/audit-logs', requireAuth, requireRole('admin'), (_req, res) => {
  const db = getDb();
  res.json(db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 200').all());
});

// ================= BACKUPS & RESTORE (ADMIN ONLY) =================
app.get('/api/backups', requireAuth, requireRole('admin'), (_req, res) => res.json(listBackups()));

app.post('/api/backups', requireAuth, requireRole('admin'), async (req, res) => {
  const result = await createBackup('manual', req.user.id);
  writeAudit({ user: req.user, action: 'CREATE', entity_table: 'backup_logs', new_value: result });
  res.status(201).json(result);
});

app.get('/api/backups/download/:fileName', requireAuth, requireRole('admin'), (req, res) => {
  const safeName = path.basename(req.params.fileName);
  const full = path.join(BACKUP_DIR, safeName);
  if (!fs.existsSync(full)) return res.status(404).json({ error: 'Backup file not found.' });
  res.download(full, safeName);
});

app.post('/api/backups/restore', requireAuth, requireRole('admin'), upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Upload a .db backup file.' });
  await restoreBackupFromFile(req.file.path, req.user.id);
  try { fs.unlinkSync(req.file.path); } catch (_) {}
  writeAudit({ user: req.user, action: 'RESTORE', entity_table: 'backup_logs', new_value: { file: req.file.originalname } });
  res.json({ ok: true });
});

// ================= EXPORT TO EXCEL =================
app.get('/api/export/xlsx', requireAuth, requireRole('admin', 'finance_head', 'finance_director'), (_req, res) => {
  const db = getDb();
  const wb = XLSX.utils.book_new();
  const disp = db.prepare('SELECT u.name_en AS Unit, m.code AS Month, d.* FROM dispensary_entries d JOIN units u ON u.id=d.unit_id JOIN fiscal_months m ON m.id=d.month_id WHERE d.deleted_at IS NULL ORDER BY m.month_order, u.sort_order').all();
  const stores = db.prepare('SELECT u.name_en AS Store, m.code AS Month, s.* FROM store_entries s JOIN units u ON u.id=s.unit_id JOIN fiscal_months m ON m.id=s.month_id WHERE s.deleted_at IS NULL ORDER BY m.month_order, u.sort_order').all();
  const staff = db.prepare('SELECT r.name_en AS Rotation, u.name_en AS Unit, a.coordinator_name, a.head_name, a.pharmacist_1, a.pharmacist_2, a.pharmacist_3, a.pharmacist_4, a.pharmacist_5, a.pharmacist_6, a.pharmacist_7, a.pharmacist_8, a.pharmacist_9, a.pharmacist_10 FROM staff_assignments a JOIN staff_rotations r ON r.id=a.rotation_id JOIN units u ON u.id=a.unit_id ORDER BY r.id, u.sort_order').all();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(disp), 'Dispensaries');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(stores), 'Stores');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(staff), 'Staff Registry');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Disposition', 'attachment; filename="Adare_APTS_Export.xlsx"');
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.send(buf);
});

if (NODE_ENV === 'production') {
  const clientDist = path.resolve(__dirname, '../../client/dist');
  const indexHtml = path.join(clientDist, 'index.html');
  if (!fs.existsSync(indexHtml)) throw new Error('Production frontend build is missing. Build client/dist before starting the server.');
  app.use(express.static(clientDist, { index: false, maxAge: '1d' }));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    return res.sendFile(indexHtml);
  });
}

// ================= STARTUP BACKUP & CRON =================
cron.schedule('0 2 * * *', () => {
  createBackup('daily').catch((e) => console.error('Daily backup failed:', e.message));
});

app.listen(PORT, HOST, async () => {
  try { await createBackup('startup'); } catch (e) { console.error('Startup backup note:', e.message); }
  console.log(`✅ Adare General Hospital APTS Server running at http://${HOST}:${PORT}`);
});
