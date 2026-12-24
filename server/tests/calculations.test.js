const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { calcDispensary, calcStore } = require('../src/utils/calculations');

const seedData = JSON.parse(fs.readFileSync(path.join(__dirname, '../src/db/seed_data.json'), 'utf-8'));
const hidarOpd = seedData.dispensaries['1. OPD Pharmacy']['Hidar'];

const result = calcDispensary({
  beginning_stock: hidarOpd.begStock,
  stock_received: hidarOpd.received,
  markup_rate: hidarOpd.markup,
  sales_cash: hidarOpd.cash,
  sales_credit: hidarOpd.credit,
  sales_free: hidarOpd.free,
  sales_cbhi: hidarOpd.cbhi,
  sales_maternity: hidarOpd.maternity,
  sales_oi_program: hidarOpd.oiProgram,
  expired_damaged: hidarOpd.expired,
  physical_soh: hidarOpd.physicalSOH,
});

assert.strictEqual(result.total_price_dispensed, 1739775.55, `Expected 1739775.55, got ${result.total_price_dispensed}`);
assert.strictEqual(result.cost_of_medicines, 1391820.44, `Expected 1391820.44, got ${result.cost_of_medicines}`);
assert.strictEqual(result.gross_profit, 347955.11, `Expected 347955.11, got ${result.gross_profit}`);

const store1Mesk = seedData.stores['1. Medicines Store 1 (RDF)']['Meskerem'];
const storeRes = calcStore({
  beginning_stock: store1Mesk.begStock,
  received_m19: store1Mesk.received,
  issued_apts_m22: store1Mesk.issuedAPTS,
  issued_lab: store1Mesk.issuedLab,
  issued_other_sdu: store1Mesk.issuedOther,
  expired_damaged_transferred: store1Mesk.expired,
  physical_soh: store1Mesk.physicalSOH,
});
assert.strictEqual(storeRes.stock_available, 12525549.36);

console.log('✅ All calculation tests passed!');
console.log('   Hidar OPD Sales:', result.total_price_dispensed.toLocaleString(), 'Birr');
console.log('   Hidar OPD COGS: ', result.cost_of_medicines.toLocaleString(), 'Birr');
console.log('   Hidar OPD Profit:', result.gross_profit.toLocaleString(), 'Birr');
