const MONTH_META = [
  [1, 'Hamle', 'ሐምሌ', 1],
  [2, 'Nehase', 'ነሐሴ', 1],
  [3, 'Meskerem', 'መስከረም', 1],
  [4, 'Tikimt', 'ጥቅምት', 1],
  [5, 'Hidar', 'ህዳር', 1],
  [6, 'Tahisas', 'ታህሳስ', 1],
  [7, 'Tir', 'ጥር', 2],
  [8, 'Yekatit', 'የካቲት', 2],
  [9, 'Megabit', 'መጋቢት', 2],
  [10, 'Miaziya', 'ሚያዚያ', 2],
  [11, 'Ginbot', 'ግንቦት', 2],
  [12, 'Sene', 'ሰኔ', 2],
];

const SUPPORTED_FISCAL_YEARS = Array.from({ length: 6 }, (_, index) => `${2019 + index} E.C.`);

function ensureFiscalMonths(db) {
  const insertMonth = db.prepare(`
    INSERT OR IGNORE INTO fiscal_months (fiscal_year, month_order, code, name_am, half_year)
    VALUES (?, ?, ?, ?, ?)
  `);
  db.transaction(() => {
    SUPPORTED_FISCAL_YEARS.forEach((fiscalYear) => {
      MONTH_META.forEach(([order, code, nameAm, half]) => {
        insertMonth.run(fiscalYear, order, code, nameAm, half);
      });
    });
  })();
}

module.exports = { MONTH_META, SUPPORTED_FISCAL_YEARS, ensureFiscalMonths };
