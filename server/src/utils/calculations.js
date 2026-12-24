function r2(n) {
  return Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
}

function calcDispensary(row = {}) {
  const beginning_stock = Number(row.beginning_stock || 0);
  const stock_received = Number(row.stock_received || 0);
  const markup_rate = Number(row.markup_rate ?? 0.25);
  const sales_cash = Number(row.sales_cash || 0);
  const sales_credit = Number(row.sales_credit || 0);
  const sales_free = Number(row.sales_free || 0);
  const sales_cbhi = Number(row.sales_cbhi || 0);
  const sales_maternity = Number(row.sales_maternity || 0);
  const sales_oi_program = Number(row.sales_oi_program || 0);
  const expired_damaged = Number(row.expired_damaged || 0);
  const physical_soh = Number(row.physical_soh || 0);

  const stock_available = r2(beginning_stock + stock_received);
  const total_price_dispensed = r2(
    sales_cash + sales_credit + sales_free + sales_cbhi + sales_maternity + sales_oi_program
  );
  const divisor = 1 + (markup_rate > 0 ? markup_rate : 0.25);
  const cost_of_medicines = r2(total_price_dispensed / divisor);
  const gross_profit = r2(total_price_dispensed - cost_of_medicines);
  const total_outflow_cost = r2(cost_of_medicines + expired_damaged);
  const calculated_ending_balance = r2(stock_available - total_outflow_cost);
  const inventory_discrepancy = r2(physical_soh - calculated_ending_balance);
  const wastage_pct = stock_available > 0 ? r2((expired_damaged / stock_available) * 100) : 0;
  const non_cash_total = r2(sales_credit + sales_free + sales_cbhi + sales_maternity + sales_oi_program);

  return {
    beginning_stock,
    stock_received,
    markup_rate,
    sales_cash,
    sales_credit,
    sales_free,
    sales_cbhi,
    sales_maternity,
    sales_oi_program,
    expired_damaged,
    physical_soh,
    stock_available,
    total_price_dispensed,
    cost_of_medicines,
    gross_profit,
    total_outflow_cost,
    calculated_ending_balance,
    inventory_discrepancy,
    wastage_pct,
    non_cash_total,
  };
}

function calcStore(row = {}) {
  const beginning_stock = Number(row.beginning_stock || 0);
  const received_m19 = Number(row.received_m19 || 0);
  const issued_apts_m22 = Number(row.issued_apts_m22 || 0);
  const issued_lab = Number(row.issued_lab || 0);
  const issued_other_sdu = Number(row.issued_other_sdu || 0);
  const expired_damaged_transferred = Number(row.expired_damaged_transferred || 0);
  const physical_soh = Number(row.physical_soh || 0);

  const stock_available = r2(beginning_stock + received_m19);
  const total_outflow = r2(issued_apts_m22 + issued_lab + issued_other_sdu + expired_damaged_transferred);
  const calculated_ending_balance = r2(stock_available - total_outflow);
  const inventory_discrepancy = r2(physical_soh - calculated_ending_balance);

  return {
    beginning_stock,
    received_m19,
    issued_apts_m22,
    issued_lab,
    issued_other_sdu,
    expired_damaged_transferred,
    physical_soh,
    stock_available,
    total_outflow,
    calculated_ending_balance,
    inventory_discrepancy,
  };
}

function calcService(row = {}, cashSales = 0) {
  const pts_cash = Number(row.pts_cash || 0);
  const pts_credit = Number(row.pts_credit || 0);
  const pts_free = Number(row.pts_free || 0);
  const pts_staff = Number(row.pts_staff || 0);
  const pts_cbhi = Number(row.pts_cbhi || 0);
  const pts_maternity = Number(row.pts_maternity || 0);
  const pts_art_oi = Number(row.pts_art_oi || 0);
  const pts_malaria_tb = Number(row.pts_malaria_tb || 0);
  const pts_sam_mam = Number(row.pts_sam_mam || 0);
  const active_dispensers = Number(row.active_dispensers || 0);
  const working_days = Number(row.working_days || 30);
  const counseling_sessions = Number(row.counseling_sessions || 0);
  const total_prescriptions = Number(row.total_prescriptions || 0);
  const total_medicines_dispensed = Number(row.total_medicines_dispensed || 0);
  const key_meds_available_pct = Number(row.key_meds_available_pct || 0);

  const total_patients =
    pts_cash + pts_credit + pts_free + pts_staff + pts_cbhi + pts_maternity + pts_art_oi + pts_malaria_tb + pts_sam_mam;
  const avg_patients_per_day = working_days > 0 ? r2(total_patients / working_days) : 0;
  const avg_patients_per_dispenser = active_dispensers > 0 ? r2(total_patients / active_dispensers) : 0;
  const avg_meds_per_patient = total_patients > 0 ? r2(total_medicines_dispensed / total_patients) : 0;
  const avg_cash_price_per_patient = pts_cash > 0 ? r2(cashSales / pts_cash) : 0;
  const counseling_per_dispenser = active_dispensers > 0 ? r2(counseling_sessions / active_dispensers) : 0;
  let ehstg_rating = 'Critical';
  if (key_meds_available_pct >= 90) ehstg_rating = 'Optimal (≥90%)';
  else if (key_meds_available_pct >= 75) ehstg_rating = 'Acceptable (75–89%)';
  else if (key_meds_available_pct >= 50) ehstg_rating = 'Below Target (50–74%)';

  return {
    ...row,
    total_patients,
    avg_patients_per_day,
    avg_patients_per_dispenser,
    avg_meds_per_patient,
    avg_cash_price_per_patient,
    counseling_per_dispenser,
    ehstg_rating,
  };
}

module.exports = { r2, calcDispensary, calcStore, calcService };
