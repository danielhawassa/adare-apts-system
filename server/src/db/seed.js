const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { getDb } = require('./connection');
const { MONTH_META } = require('./fiscal-calendar');
const { ADMIN_USERNAME, ADMIN_PASSWORD, ADMIN_FULL_NAME } = require('../config/env');

const db = getDb();
const seedData = JSON.parse(fs.readFileSync(path.join(__dirname, 'seed_data.json'), 'utf-8'));

const DISP_META = [
  ['OPD', '1. OPD Pharmacy', '1. ኦፒዲ ፋርማሲ'],
  ['CHRONIC', '2. Chronic Care Pharmacy', '2. ክሮኒክ ኬር ፋርማሲ'],
  ['INPATIENT', '3. Inpatient Pharmacy', '3. የተኝቶ ታካሚዎች ፋርማሲ'],
  ['EMERG_1', '4. Emergency Pharmacy 1', '4. ድንገተኛ ፋርማሲ 1'],
  ['ART_OI', '5. ART / OI Pharmacy', '5. ኤአርቲ / ኦአይ ፋርማሲ'],
  ['COMM_1', '6. Community Pharmacy 1', '6. ማህበረሰብ ፋርማሲ 1'],
  ['COMM_2', '7. Community Pharmacy 2', '7. ማህበረሰብ ፋርማሲ 2'],
  ['GYN_PEDY', '8. Gyn-Obs / Pedy Pharmacy', '8. ማህፀንና ህፃናት ፋርማሲ'],
  ['EMERG_2', '9. Emergency Pharmacy 2', '9. ድንገተኛ ፋርማሲ 2'],
];

const STORE_META = [
  ['STORE_RDF_1', '1. Medicines Store 1 (RDF)', '1. መድኃኒት ማከማቻ 1 (RDF)'],
  ['STORE_RDF_2', '2. Supply Store 2 (RDF)', '2. አቅርቦት ማከማቻ 2 (RDF)'],
  ['STORE_PROG_3', '3. Medicines Store 3 (Program)', '3. መድኃኒት ማከማቻ 3 (ፕሮግራም)'],
  ['STORE_PROG_4', '4. Supply Store 4 (Program)', '4. አቅርቦት ማከማቻ 4 (ፕሮግራም)'],
  ['STORE_COMM_1', '5. Community 1 Store', '5. ማህበረሰብ 1 ማከማቻ'],
  ['STORE_COMM_2', '6. Community 2 Store', '6. ማህበረሰብ 2 ማከማቻ'],
];

const FISCAL_YEAR = seedData.fiscalYear || '2019 E.C.';

const runSeed = db.transaction(() => {
  // 1. Units
  const insertUnit = db.prepare(`
    INSERT OR IGNORE INTO units (code, name_en, name_am, category, sort_order)
    VALUES (?, ?, ?, ?, ?)
  `);
  DISP_META.forEach(([code, en, am], i) => insertUnit.run(code, en, am, 'dispensary', i + 1));
  STORE_META.forEach(([code, en, am], i) => insertUnit.run(code, en, am, 'store', i + 10));

  const unitMap = {};
  db.prepare('SELECT id, name_en FROM units').all().forEach((u) => { unitMap[u.name_en] = u.id; });

  // 2. Fiscal Months
  const insertMonth = db.prepare(`
    INSERT OR IGNORE INTO fiscal_months (fiscal_year, month_order, code, name_am, half_year)
    VALUES (?, ?, ?, ?, ?)
  `);
  MONTH_META.forEach(([ord, code, am, half]) => insertMonth.run(FISCAL_YEAR, ord, code, am, half));

  const monthMap = {};
  db.prepare('SELECT id, code FROM fiscal_months WHERE fiscal_year = ?').all(FISCAL_YEAR).forEach((m) => {
    monthMap[m.code] = m.id;
  });

  // 3. Initial Admin user (password from .env, forced change on first login)
  const existingAdmin = db.prepare('SELECT id FROM users WHERE username = ?').get(ADMIN_USERNAME);
  if (!existingAdmin) {
    const hash = bcrypt.hashSync(ADMIN_PASSWORD, 10);
    db.prepare(`
      INSERT INTO users (full_name, username, password_hash, role, must_change_password)
      VALUES (?, ?, ?, 'admin', 1)
    `).run(ADMIN_FULL_NAME, ADMIN_USERNAME, hash);
  }

  // 4. Leadership Contacts
  const insertLead = db.prepare(`
    INSERT OR IGNORE INTO leadership_contacts (role_key, title_en, title_am, full_name)
    VALUES (?, ?, ?, ?)
  `);
  insertLead.run('pharmacy_director', 'Pharmacy Director', 'የፋርማሲ ዳይሬክተር', '');
  insertLead.run('senior_apts_accountant', 'Senior APTS Accountant', 'ከፍተኛ APTS ሂሳብ ሹም', '');
  insertLead.run('ceo', 'Chief Executive Officer / Medical Director', 'ዋና ሥራ አስኪያጅ / ሜዲካል ዳይሬክተር', '');

  // 5. Dispensary Entries from Excel
  const upsertDisp = db.prepare(`
    INSERT OR IGNORE INTO dispensary_entries (
      unit_id, month_id, beginning_stock, stock_received, markup_rate,
      sales_cash, sales_credit, sales_free, sales_cbhi, sales_maternity, sales_oi_program,
      expired_damaged, physical_soh
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const [unitName, monthsObj] of Object.entries(seedData.dispensaries || {})) {
    const uid = unitMap[unitName];
    if (!uid) continue;
    for (const [mCode, r] of Object.entries(monthsObj)) {
      const mid = monthMap[mCode];
      if (!mid) continue;
      upsertDisp.run(
        uid, mid,
        r.begStock || 0, r.received || 0, r.markup || 0.25,
        r.cash || 0, r.credit || 0, r.free || 0, r.cbhi || 0, r.maternity || 0, r.oiProgram || 0,
        r.expired || 0, r.physicalSOH || 0
      );
    }
  }

  // 6. Store Entries from Excel
  const upsertStore = db.prepare(`
    INSERT OR IGNORE INTO store_entries (
      unit_id, month_id, beginning_stock, received_m19,
      issued_apts_m22, issued_lab, issued_other_sdu, expired_damaged_transferred, physical_soh
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const [storeName, monthsObj] of Object.entries(seedData.stores || {})) {
    const uid = unitMap[storeName];
    if (!uid) continue;
    for (const [mCode, r] of Object.entries(monthsObj)) {
      const mid = monthMap[mCode];
      if (!mid) continue;
      upsertStore.run(
        uid, mid,
        r.begStock || 0, r.received || 0,
        r.issuedAPTS || 0, r.issuedLab || 0, r.issuedOther || 0,
        r.expired || 0, r.physicalSOH || 0
      );
    }
  }

  // 7. Service & Workload Entries from Excel
  const serviceRows = seedData.service || [];
  const getSvcVal = (kw, mCode) => {
    const found = serviceRows.find((s) => s.label.toLowerCase().includes(kw.toLowerCase()));
    return found && found.months ? Number(found.months[mCode] || 0) : 0;
  };
  const upsertSvc = db.prepare(`
    INSERT OR IGNORE INTO service_workload_entries (
      month_id, pts_cash, pts_credit, pts_free, pts_staff, pts_cbhi,
      pts_maternity, pts_art_oi, pts_malaria_tb, pts_sam_mam,
      active_dispensers, working_days, counseling_sessions, key_meds_available_pct
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  MONTH_META.forEach(([, mCode]) => {
    const mid = monthMap[mCode];
    const wd = getSvcVal('Working Days', mCode);
    upsertSvc.run(
      mid,
      getSvcVal('Patients Served — Cash', mCode),
      getSvcVal('Patients Served — Credit', mCode),
      getSvcVal('Patients Served — Free', mCode),
      getSvcVal('Patients Served — Staff', mCode),
      getSvcVal('Patients Served — CBHI', mCode),
      getSvcVal('Maternity', mCode),
      getSvcVal('Program OI & ART', mCode),
      getSvcVal('Anti-Malaria', mCode),
      getSvcVal('SAM / MAM', mCode),
      getSvcVal('Active Dispensers', mCode),
      wd > 0 ? wd : 30,
      getSvcVal('Counseling', mCode),
      getSvcVal('Availability', mCode)
    );
  });

  // 8. Staff Rotations (Rotation 1 pre-populated, Rotation 2 blank)
  const existingRots = db.prepare('SELECT COUNT(*) AS cnt FROM staff_rotations').get().cnt;
  if (existingRots === 0) {
    const insertRot = db.prepare(`
      INSERT INTO staff_rotations (fiscal_year, name_en, name_am, start_month_code, end_month_code, months_json)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const insertAssign = db.prepare(`
      INSERT OR IGNORE INTO staff_assignments (
        rotation_id, unit_id, coordinator_name, head_name,
        pharmacist_1, pharmacist_2, pharmacist_3, pharmacist_4, pharmacist_5,
        pharmacist_6, pharmacist_7, pharmacist_8, pharmacist_9, pharmacist_10
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    (seedData.staffRotations || []).forEach((rot) => {
      const info = insertRot.run(
        FISCAL_YEAR,
        rot.name,
        rot.amName || rot.name,
        rot.startMonth,
        rot.endMonth,
        JSON.stringify(rot.months || [])
      );
      const rotId = info.lastInsertRowid;
      (rot.rows || []).forEach((r) => {
        const uid = unitMap[r.unit];
        if (!uid) return;
        const p = r.pharmacists || [];
        insertAssign.run(
          rotId, uid, r.coordinator || '', r.head || '',
          p[0] || '', p[1] || '', p[2] || '', p[3] || '', p[4] || '',
          p[5] || '', p[6] || '', p[7] || '', p[8] || '', p[9] || ''
        );
      });
    });
  }
});

runSeed();
console.log('✅ Seed completed successfully: 9 dispensaries, 6 stores, 12 Ethiopian months, admin user, Excel data, and 6-month Staff Registry.');
