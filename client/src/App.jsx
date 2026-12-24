import React, { useEffect, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, LineChart, Line, CartesianGrid, Legend } from 'recharts';
import { LayoutDashboard, FileEdit, Warehouse, Activity, Printer, AlertTriangle, Users, ShieldCheck, Database, LogOut, Moon, Sun, Languages, Bot, Send, UserRound, KeyRound, ArrowRight, LoaderCircle, Info } from 'lucide-react';
import api from './api';
import { dict } from './i18n';

const fmt = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const userRoles = [
  ['unit_coordinator', 'Unit Coordinator'],
  ['pharmacy_head', 'Pharmacy Head'],
  ['finance_head', 'Finance Head'],
  ['hospital_ceo', 'Hospital CEO'],
  ['admin', 'Administrator'],
];
const legacyRoleMap = {
  unit_head: 'unit_coordinator',
  pharmacy_director: 'pharmacy_head',
  finance_director: 'finance_head',
  apts_accountant: 'pharmacy_head',
  store_manager: 'pharmacy_head',
};
const roleLabel = (role) => userRoles.find(([value]) => value === role)?.[1]
  || userRoles.find(([value]) => value === legacyRoleMap[role])?.[1]
  || role;
const emptyServiceForm = { month_id: '', pts_cash: 0, pts_credit: 0, pts_free: 0, pts_staff: 0, pts_cbhi: 0, pts_maternity: 0, pts_art_oi: 0, pts_malaria_tb: 0, pts_sam_mam: 0, active_dispensers: 0, working_days: 30, counseling_sessions: 0, total_prescriptions: 0, total_medicines_dispensed: 0, key_meds_available_pct: 0, rx_problems: 0, dtp_count: 0 };
const serviceFields = [
  ['pts_cash', 'Cash patients'], ['pts_credit', 'Credit patients'], ['pts_free', 'Free patients'],
  ['pts_staff', 'Staff patients'], ['pts_cbhi', 'CBHI patients'], ['pts_maternity', 'Maternity patients'],
  ['pts_art_oi', 'ART / OI patients'], ['pts_malaria_tb', 'Malaria / TB patients'], ['pts_sam_mam', 'SAM / MAM patients'],
  ['active_dispensers', 'Active dispensers'], ['working_days', 'Working days'],
  ['counseling_sessions', 'Counseling sessions'], ['total_prescriptions', 'Total prescriptions'],
  ['total_medicines_dispensed', 'Medicines dispensed'], ['key_meds_available_pct', 'Key medicines available (%)'],
  ['rx_problems', 'Prescription problems'], ['dtp_count', 'Drug therapy problems'],
];
const reportColumns = [
  ['stock_received', 'Stock received'],
  ['sales_cash', 'Cash sales'],
  ['sales_credit', 'Credit sales'],
  ['sales_free', 'Free sales'],
  ['sales_cbhi', 'CBHI sales'],
  ['sales_maternity', 'Maternity / RMNCH'],
  ['sales_oi_program', 'OI & Program'],
  ['expired_damaged', 'Expired & damaged'],
  ['physical_soh', 'Physical SOH'],
];
const getReportPeriodMonths = (months, period, value) => {
  const ordered = [...months].sort((a, b) => a.month_order - b.month_order);
  if (period === 'annual') return ordered;
  if (period === 'month') return ordered.filter((month) => String(month.id) === value);
  if (period === 'quarter') return ordered.filter((month) => Math.ceil(month.month_order / 3) === Number(value));
  return ordered.filter((month) => Number(month.half_year) === Number(value));
};
const roundReportValue = (value) => Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
const aggregatePeriodReports = (monthlyReports, months, period, label) => {
  const orderedReports = [...monthlyReports].sort((a, b) => a.month.month_order - b.month.month_order);
  const dispensaryFlows = ['stock_received', 'sales_cash', 'sales_credit', 'sales_free', 'sales_cbhi', 'sales_maternity', 'sales_oi_program', 'expired_damaged'];
  const dispensaries = new Map();
  const storeFlows = ['received_m19', 'issued_apts_m22', 'issued_lab', 'issued_other_sdu', 'expired_damaged_transferred'];
  const stores = new Map();

  orderedReports.forEach((monthlyReport) => {
    monthlyReport.dispensaries.forEach((row) => {
      let total = dispensaries.get(row.unit_id);
      if (!total) {
        total = {
          ...row,
          beginning_stock: Number(row.beginning_stock || 0),
          physical_soh: Number(row.physical_soh || 0),
          computed: {
            ...row.computed,
            stock_received: 0,
            total_price_dispensed: 0,
            cost_of_medicines: 0,
            gross_profit: 0,
            total_outflow_cost: 0,
            non_cash_total: 0,
          },
        };
        dispensaryFlows.forEach((field) => { total[field] = 0; });
        dispensaries.set(row.unit_id, total);
      }
      dispensaryFlows.forEach((field) => { total[field] += Number(row[field] || 0); });
      total.physical_soh = Number(row.physical_soh || 0);
      ['total_price_dispensed', 'cost_of_medicines', 'gross_profit', 'total_outflow_cost', 'non_cash_total']
        .forEach((field) => { total.computed[field] += Number(row.computed?.[field] || 0); });
    });

    monthlyReport.stores.forEach((row) => {
      let total = stores.get(row.unit_id);
      if (!total) {
        total = {
          ...row,
          beginning_stock: Number(row.beginning_stock || 0),
          physical_soh: Number(row.physical_soh || 0),
          computed: { ...row.computed, total_outflow: 0 },
        };
        storeFlows.forEach((field) => { total[field] = 0; });
        stores.set(row.unit_id, total);
      }
      storeFlows.forEach((field) => { total[field] += Number(row[field] || 0); });
      total.physical_soh = Number(row.physical_soh || 0);
      total.computed.total_outflow += Number(row.computed?.total_outflow || 0);
    });
  });

  const dispensaryRows = [...dispensaries.values()].map((row) => {
    const stockAvailable = roundReportValue(row.beginning_stock + row.stock_received);
    const totalPriceDispensed = roundReportValue(row.computed.total_price_dispensed);
    const costOfMedicines = roundReportValue(row.computed.cost_of_medicines);
    const totalOutflowCost = roundReportValue(costOfMedicines + row.expired_damaged);
    return {
      ...row,
      computed: {
        ...row.computed,
        beginning_stock: row.beginning_stock,
        stock_received: row.stock_received,
        physical_soh: row.physical_soh,
        stock_available: stockAvailable,
        total_price_dispensed: totalPriceDispensed,
        cost_of_medicines: costOfMedicines,
        gross_profit: roundReportValue(row.computed.gross_profit),
        total_outflow_cost: totalOutflowCost,
        calculated_ending_balance: roundReportValue(stockAvailable - totalOutflowCost),
        inventory_discrepancy: roundReportValue(row.physical_soh - (stockAvailable - totalOutflowCost)),
        wastage_pct: stockAvailable > 0 ? roundReportValue((row.expired_damaged / stockAvailable) * 100) : 0,
        non_cash_total: roundReportValue(row.computed.non_cash_total),
      },
    };
  });

  const storeRows = [...stores.values()].map((row) => {
    const stockAvailable = roundReportValue(row.beginning_stock + row.received_m19);
    return {
      ...row,
      computed: {
        ...row.computed,
        beginning_stock: row.beginning_stock,
        received_m19: row.received_m19,
        physical_soh: row.physical_soh,
        stock_available: stockAvailable,
        total_outflow: roundReportValue(row.computed.total_outflow),
        calculated_ending_balance: roundReportValue(stockAvailable - row.computed.total_outflow),
        inventory_discrepancy: roundReportValue(row.physical_soh - (stockAvailable - row.computed.total_outflow)),
      },
    };
  });

  const serviceRows = orderedReports.map((report) => report.service).filter(Boolean);
  const serviceTotals = ['pts_cash', 'pts_credit', 'pts_free', 'pts_staff', 'pts_cbhi', 'pts_maternity', 'pts_art_oi', 'pts_malaria_tb', 'pts_sam_mam', 'working_days', 'counseling_sessions', 'total_prescriptions', 'total_medicines_dispensed', 'rx_problems', 'dtp_count'];
  const serviceAverages = ['active_dispensers', 'key_meds_available_pct'];
  const service = serviceRows.length ? {
    ...serviceRows[serviceRows.length - 1],
    ...Object.fromEntries(serviceTotals.map((field) => [field, serviceRows.reduce((sum, row) => sum + Number(row[field] || 0), 0)])),
    ...Object.fromEntries(serviceAverages.map((field) => [field, roundReportValue(serviceRows.reduce((sum, row) => sum + Number(row[field] || 0), 0) / serviceRows.length)])),
  } : null;
  const lastReport = orderedReports[orderedReports.length - 1];
  const transactions = orderedReports.flatMap((report) => report.transactions || []).sort((a, b) => b.id - a.id);

  return {
    ...lastReport,
    dispensaries: dispensaryRows,
    stores: storeRows,
    service,
    transactions,
    period: {
      type: period,
      label,
      range: months.length > 1 ? `${months[0]?.code || ''}–${months[months.length - 1]?.code || ''}` : (months[0]?.code || ''),
      monthCount: months.length,
    },
  };
};
const daniGuidance = [
  {
    id: 'reporting',
    keywords: ['report', 'monthly', 'daily', 'cash', 'credit', 'free', 'cbhi', 'maternity', 'sales', 'service', 'issued'],
    response: 'The manual’s Chapter 6 describes daily and monthly reporting that brings together cash, credit and free sales; stock received and issued; expired or transferred stock; physical inventory; and services. Use the report to reconcile recorded balances with the physical inventory.',
    source: 'APTS Participant Manual, Chapter 6',
  },
  {
    id: 'stock-analysis',
    keywords: ['stock', 'consumption', 'availability', 'soh', 'balance', 'inventory', 'reconcile', 'physical', 'discrepancy'],
    response: 'Chapter 7 covers stock and consumption analysis. Chapter 6 calls for reconciling reported balances with physical inventory. Compare the stock records and physical count, then investigate and document any difference.',
    source: 'APTS Participant Manual, Chapters 6–7',
  },
  {
    id: 'expiry',
    keywords: ['expire', 'expired', 'expiry', 'expiration', 'damaged', 'wastage', 'transfer'],
    response: 'Chapter 6 includes expired and transferred stock in reporting. Record expired or damaged stock and reconcile it with the stock balance and physical inventory; the manual guidance available here does not establish a numeric wastage threshold.',
    source: 'APTS Participant Manual, Chapter 6',
  },
  {
    id: 'audit-records',
    keywords: ['audit', 'document', 'serial', 'transaction', 'receipt', 'record', 'voucher', 'supporting'],
    response: 'The manual emphasizes reliable transaction and document serial information so records can be followed and checked. Keep supporting documents with the recorded transaction and reconcile reported balances against physical inventory.',
    source: 'APTS Participant Manual, Chapters 6 and 8',
  },
  {
    id: 'monitoring',
    keywords: ['monitor', 'indicator', 'evaluate', 'evaluation', 'performance'],
    response: 'Chapter 9 covers monitoring and evaluation. Use the service and stock reports as recorded evidence for monitoring, and consult the manual’s indicator definitions before interpreting a specific measure.',
    source: 'APTS Participant Manual, Chapter 9',
  },
];
const answerDani = (question) => {
  const normalized = question.toLowerCase();
  const matches = daniGuidance
    .map((topic) => ({ topic, score: topic.keywords.filter((keyword) => normalized.includes(keyword)).length }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2)
    .map(({ topic }) => topic);
  if (!matches.length) {
    return {
      response: 'I couldn’t find a matching topic in my offline manual guide. I can help with reporting, stock reconciliation, expiry and damage records, audit documentation, or monitoring. For other procedures, please consult the full APTS Participant Manual.',
      source: 'APTS Participant Manual, Chapters 6–9',
    };
  }
  return {
    response: matches.map((topic) => topic.response).join('\n\n'),
    source: [...new Set(matches.map((topic) => topic.source))].join('; '),
  };
};

export default function App() {
  const [user, setUser] = useState(null);
  const [lang, setLang] = useState('am');
  const [dark, setDark] = useState(() => localStorage.getItem('apts-dark-mode') === 'true');
  const [tab, setTab] = useState('dashboard');
  const [meta, setMeta] = useState({ units: [], months: [], leadership: [] });
  const [fiscalYear, setFiscalYear] = useState('all');
  const [monthId, setMonthId] = useState('all');
  const [reportFiscalYear, setReportFiscalYear] = useState('');
  const [reportPeriod, setReportPeriod] = useState('month');
  const [reportPeriodValue, setReportPeriodValue] = useState('');
  const [unitId, setUnitId] = useState('all');
  const [dash, setDash] = useState({ totals: {}, patients: 0, byUnit: [], trend: [] });
  const [toast, setToast] = useState('');
  const [daniQuestion, setDaniQuestion] = useState('');
  const [daniMessages, setDaniMessages] = useState([]);

  // Login state
  const [loginUser, setLoginUser] = useState('admin');
  const [loginPass, setLoginPass] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [currentPwd, setCurrentPwd] = useState('');
  const [loginErr, setLoginErr] = useState('');

  // Secondary tab data
  const [rotations, setRotations] = useState([]);
  const [report, setReport] = useState(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [challenges, setChallenges] = useState({ autoFlags: [], manual: [] });
  const [backups, setBackups] = useState([]);
  const [usersList, setUsersList] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [userForm, setUserForm] = useState({ full_name: '', username: '', password: '', role: 'unit_coordinator', unit_id: '' });
  const [editingUserId, setEditingUserId] = useState(null);
  const [userEdit, setUserEdit] = useState(null);
  const [serviceForm, setServiceForm] = useState(emptyServiceForm);
  const [assignmentDraft, setAssignmentDraft] = useState(null);
  const [editingAssignment, setEditingAssignment] = useState(null);
  const [showRotationForm, setShowRotationForm] = useState(false);
  const [rotationForm, setRotationForm] = useState({ fiscal_year: '2019 E.C.', name_en: '', name_am: '', start_month_code: '', end_month_code: '', months: [] });

  // Forms
  const [dispForm, setDispForm] = useState({ unit_id: 1, month_id: 5, beginning_stock: 0, stock_received: 0, markup_rate: 0.25, sales_cash: 0, sales_credit: 0, sales_free: 0, sales_cbhi: 0, sales_maternity: 0, sales_oi_program: 0, expired_damaged: 0, physical_soh: 0 });
  const [storeForm, setStoreForm] = useState({ unit_id: 10, month_id: 3, beginning_stock: 0, received_m19: 0, issued_apts_m22: 0, issued_lab: 0, issued_other_sdu: 0, expired_damaged_transferred: 0, physical_soh: 0 });
  const [newPwd, setNewPwd] = useState('');

  const t = dict[lang];
  const fiscalYears = [...new Set(meta.months.map((month) => month.fiscal_year))];
  const reportMonthsForYear = meta.months
    .filter((month) => month.fiscal_year === reportFiscalYear)
    .sort((a, b) => a.month_order - b.month_order);
  const selectedReportMonths = getReportPeriodMonths(reportMonthsForYear, reportPeriod, reportPeriodValue);
  const reportPeriodOptions = reportPeriod === 'month'
    ? reportMonthsForYear.map((month) => ({ value: String(month.id), label: `${month.code}` }))
    : reportPeriod === 'quarter'
      ? [1, 2, 3, 4].map((quarter) => {
        const quarterMonths = reportMonthsForYear.filter((month) => Math.ceil(month.month_order / 3) === quarter);
        return { value: String(quarter), label: `Quarter ${quarter} · ${quarterMonths[0]?.code || '—'}–${quarterMonths[quarterMonths.length - 1]?.code || '—'}` };
      })
      : reportPeriod === 'half'
        ? [1, 2].map((half) => {
          const halfMonths = reportMonthsForYear.filter((month) => Number(month.half_year) === half);
          return { value: String(half), label: `${half === 1 ? 'First' : 'Second'} six months · ${halfMonths[0]?.code || '—'}–${halfMonths[halfMonths.length - 1]?.code || '—'}` };
        })
        : [];
  const reportPeriodLabel = reportPeriod === 'annual'
    ? 'Annual report'
    : reportPeriodOptions.find((option) => option.value === reportPeriodValue)?.label || '';
  const monthsForYear = fiscalYear === 'all'
    ? meta.months
    : meta.months.filter((month) => month.fiscal_year === fiscalYear);
  const visibleRotations = rotations.filter((rotation) => fiscalYear === 'all' || rotation.fiscal_year === fiscalYear);
  const yearFilteredTabs = ['dashboard', 'dispEntry', 'storeEntry', 'service', 'printable', 'staff'];
  const notify = (msg) => { setToast(msg); setTimeout(() => setToast(''), 3000); };
  const handleFiscalYearChange = (nextYear) => {
    const nextMonths = nextYear === 'all'
      ? meta.months
      : meta.months.filter((month) => month.fiscal_year === nextYear);
    setFiscalYear(nextYear);
    setMonthId('all');
    setReport(null);
    if (nextMonths.length) {
      const firstMonthId = nextMonths[0].id;
      setDispForm((form) => ({ ...form, month_id: firstMonthId }));
      setStoreForm((form) => ({ ...form, month_id: firstMonthId }));
    }
  };
  const handleMonthChange = (value) => {
    setMonthId(value);
    setReport(null);
    const selectedMonth = meta.months.find((month) => String(month.id) === value);
    if (selectedMonth) {
      setFiscalYear(selectedMonth.fiscal_year);
      setDispForm((form) => ({ ...form, month_id: selectedMonth.id }));
      setStoreForm((form) => ({ ...form, month_id: selectedMonth.id }));
    }
  };
  const handleReportYearChange = (year) => {
    const yearMonths = meta.months.filter((month) => month.fiscal_year === year).sort((a, b) => a.month_order - b.month_order);
    setReportFiscalYear(year);
    setReportPeriodValue(reportPeriod === 'month' ? String(yearMonths[0]?.id || '') : reportPeriod === 'annual' ? 'all' : '1');
    setReport(null);
  };
  const handleReportPeriodChange = (period) => {
    setReportPeriod(period);
    setReportPeriodValue(period === 'month'
      ? String(reportMonthsForYear.find((month) => String(month.id) === monthId)?.id || reportMonthsForYear[0]?.id || '')
      : period === 'annual' ? 'all' : '1');
    setReport(null);
  };

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('apts-dark-mode', String(dark));
  }, [dark]);

  useEffect(() => {
    api.get('/auth/me').then((r) => setUser(r.data.user)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!user) return;
    api.get('/meta').then((r) => {
      setMeta(r.data);
      const hidar = r.data.months.find((m) => m.code === 'Hidar' && m.fiscal_year === '2019 E.C.')
        || r.data.months.find((m) => m.code === 'Hidar');
      if (hidar) {
        setFiscalYear(hidar.fiscal_year);
        setMonthId(String(hidar.id));
        setReportFiscalYear(hidar.fiscal_year);
        setReportPeriodValue(String(hidar.id));
        setDispForm((f) => ({ ...f, month_id: hidar.id, unit_id: user.unit_id || f.unit_id }));
      }
      if (user.role === 'unit_coordinator' || user.role === 'unit_head') {
        setUnitId(String(user.unit_id));
        setDispForm((f) => ({ ...f, unit_id: user.unit_id }));
      }
      setRotationForm((form) => ({
        ...form,
        start_month_code: form.start_month_code || r.data.months[0]?.code || '',
        end_month_code: form.end_month_code || r.data.months[r.data.months.length - 1]?.code || '',
      }));
    });
  }, [user]);

  const loadDashboard = () => {
    if (!user) return;
    api.get('/dashboard', { params: { month_id: monthId, unit_id: unitId, fiscal_year: fiscalYear } }).then((r) => setDash(r.data)).catch(() => {});
  };

  useEffect(() => { loadDashboard(); }, [user, monthId, unitId, fiscalYear]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    if (tab === 'staff') api.get('/staff/rotations').then((r) => setRotations(r.data));
    if (tab === 'printable') {
      setReport(null);
      setReportLoading(false);
      if (selectedReportMonths.length) {
        setReportLoading(true);
        Promise.all(selectedReportMonths.map((month) => api.get('/reports/printable', { params: { month_id: month.id, unit_id: unitId } })))
          .then((responses) => {
            if (!cancelled) {
              setReport(aggregatePeriodReports(responses.map((response) => response.data), selectedReportMonths, reportPeriod, reportPeriodLabel));
            }
          })
          .catch((err) => {
            if (!cancelled) notify(err.response?.data?.error || 'Unable to load printable report.');
          })
          .finally(() => {
            if (!cancelled) setReportLoading(false);
          });
      }
    } else setReportLoading(false);
    if (tab === 'challenges') api.get('/challenges', { params: { month_id: monthId !== 'all' ? monthId : '' } }).then((r) => setChallenges(r.data));
    const serviceMonthId = monthId === 'all' ? monthsForYear[0]?.id : Number(monthId);
    if (tab === 'service' && serviceMonthId) {
      api.get('/service', { params: { month_id: serviceMonthId } }).then((r) => {
        const row = r.data[0];
        setServiceForm({ ...emptyServiceForm, ...row, month_id: serviceMonthId });
      }).catch((err) => notify(err.response?.data?.error || 'Unable to load service data.'));
    }
    if (tab === 'backup' && user.role === 'admin') api.get('/backups').then((r) => setBackups(r.data));
    if (tab === 'users' && user.role === 'admin') {
      api.get('/users').then((r) => setUsersList(r.data));
      api.get('/audit-logs').then((r) => setAuditLogs(r.data));
    }
    return () => { cancelled = true; };
  }, [tab, monthId, unitId, user, meta.months, fiscalYear, reportFiscalYear, reportPeriod, reportPeriodValue]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginErr('');
    setLoginLoading(true);
    try {
      const r = await api.post('/auth/login', { username: loginUser, password: loginPass });
      setUser(r.data.user);
      setCurrentPwd(r.data.user.must_change_password ? loginPass : '');
      setLoginPass('');
    } catch (err) {
      setLoginErr(err.response?.data?.error || 'Login failed');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = async () => {
    await api.post('/auth/logout');
    setUser(null);
  };

  const handleFirstPasswordChange = async (e) => {
    e.preventDefault();
    try {
      await api.post('/auth/change-password', { currentPassword: currentPwd, newPassword: newPwd });
      setUser({ ...user, must_change_password: false });
      setCurrentPwd('');
      setNewPwd('');
      notify('Password updated successfully!');
    } catch (err) {
      notify(err.response?.data?.error || 'Error updating password');
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        ...userForm,
        unit_id: userForm.role === 'unit_coordinator' ? Number(userForm.unit_id) : null,
      };
      await api.post('/users', payload);
      setUserForm({ full_name: '', username: '', password: '', role: 'unit_coordinator', unit_id: '' });
      setUsersList((await api.get('/users')).data);
      notify('User created. They will be asked to change their password at first sign-in.');
    } catch (err) {
      notify(err.response?.data?.error || 'Unable to create user.');
    }
  };

  const handleSaveUser = async (e) => {
    e.preventDefault();
    try {
      await api.put(`/users/${editingUserId}`, {
        role: userEdit.role,
        unit_id: userEdit.role === 'unit_coordinator' ? Number(userEdit.unit_id) : null,
        is_active: userEdit.is_active,
      });
      setUsersList((await api.get('/users')).data);
      setEditingUserId(null);
      setUserEdit(null);
      notify('User access updated.');
    } catch (err) {
      notify(err.response?.data?.error || 'Unable to update user access.');
    }
  };

  const handleSaveService = async (e) => {
    e.preventDefault();
    try {
      await api.put('/service', serviceForm);
      notify('Service data saved.');
    } catch (err) {
      notify(err.response?.data?.error || 'Unable to save service data.');
    }
  };

  const handleSaveAssignment = async (e, rotationId, unitIdValue) => {
    e.preventDefault();
    try {
      await api.put(`/staff/assignments/${rotationId}/${unitIdValue}`, assignmentDraft);
      setRotations((await api.get('/staff/rotations')).data);
      setEditingAssignment(null);
      setAssignmentDraft(null);
      notify('Staff assignment saved.');
    } catch (err) {
      notify(err.response?.data?.error || 'Unable to save staff assignment.');
    }
  };

  const handleCreateRotation = async (e) => {
    e.preventDefault();
    try {
      await api.post('/staff/rotations', rotationForm);
      setRotations((await api.get('/staff/rotations')).data);
      setShowRotationForm(false);
      setRotationForm((form) => ({ ...form, name_en: '', name_am: '', months: [] }));
      notify('Staff rotation created.');
    } catch (err) {
      notify(err.response?.data?.error || 'Unable to create staff rotation.');
    }
  };

  const askDani = (e) => {
    e.preventDefault();
    const question = daniQuestion.trim();
    if (!question) return;
    const answer = answerDani(question);
    setDaniMessages((messages) => [
      ...messages,
      { role: 'user', text: question },
      { role: 'assistant', text: answer.response, source: answer.source },
    ]);
    setDaniQuestion('');
  };

  if (!user) {
    return (
      <div className="login-shell min-h-screen flex items-center justify-center p-4 sm:p-8">
        <div className="login-orb login-orb-one" aria-hidden="true" />
        <div className="login-orb login-orb-two" aria-hidden="true" />
        <div className="login-layout relative z-10 w-full">
          <aside className="login-brand-panel">
            <div className="login-brand-lockup">
              <div className="login-emblem"><Activity size={29} strokeWidth={2.2} /></div>
              <div><p className="login-overline">FDRE · MOH · SRHB</p><p className="text-sm font-bold text-white">Adare General Hospital</p></div>
            </div>
            <div className="login-brand-copy">
              <p className="login-overline">PHARMACY MANAGEMENT</p>
              <h1>Care, coordinated.</h1>
              <p className="login-brand-description">A clear view of medicines, services, and stock — all in one place.</p>
              <div className="login-status-card">
                <span className="login-status-pulse" />
                <div><strong>APTS Management System</strong><span>Secure workspace for hospital teams</span></div>
              </div>
            </div>
            <div className="login-brand-bottom">
              <span className="login-brand-line" />
              <span>ADARE GENERAL HOSPITAL <i>•</i> HAWASSA</span>
            </div>
          </aside>

          <section className="login-form-panel">
            <div className="login-mobile-brand">
              <div className="login-emblem"><Activity size={23} strokeWidth={2.2} /></div>
              <div><p className="login-overline">ADARE GENERAL HOSPITAL</p><p className="text-xs font-semibold text-slate-500">APTS · Hawassa</p></div>
            </div>
            <div className="login-form-heading">
              <div className="login-secure-icon"><ShieldCheck size={23} /></div>
              <p className="login-overline">SECURE STAFF PORTAL</p>
              <h2>{t.loginTitle}</h2>
              <p>Sign in with your hospital account to continue.</p>
            </div>
            <form onSubmit={handleLogin} className="login-form">
              <div className="login-field-group">
                <label htmlFor="login-username">{t.username}</label>
                <div className="login-field">
                  <UserRound size={17} aria-hidden="true" />
                  <input id="login-username" autoComplete="username" value={loginUser} onChange={(e) => setLoginUser(e.target.value)} placeholder="Enter your username" required />
                </div>
              </div>
              <div className="login-field-group">
                <label htmlFor="login-password">{t.password}</label>
                <div className="login-field">
                  <KeyRound size={17} aria-hidden="true" />
                  <input id="login-password" type="password" autoComplete="current-password" value={loginPass} onChange={(e) => setLoginPass(e.target.value)} placeholder="Enter your password" required />
                </div>
              </div>
              {loginErr && <div className="login-alert" role="alert" aria-live="assertive">{loginErr}</div>}
              <button type="submit" className="login-submit" disabled={loginLoading}>
                <span>{loginLoading ? 'Signing in…' : t.signIn}</span>
                {loginLoading ? <LoaderCircle className="login-spinner" size={17} /> : <ArrowRight size={17} />}
              </button>
            </form>
            <div className="login-security-note"><ShieldCheck size={14} /><span>Authorized hospital personnel only</span></div>
          </section>
        </div>
      </div>
    );
  }

  const isCoordinator = ['unit_coordinator', 'unit_head'].includes(user.role);
  const canEditDispensary = ['admin', 'unit_coordinator', 'unit_head', 'pharmacy_head', 'pharmacy_director', 'apts_accountant'].includes(user.role);
  const canEditStores = ['admin', 'pharmacy_head', 'pharmacy_director', 'apts_accountant', 'store_manager'].includes(user.role);
  const canManageStaff = ['admin', 'pharmacy_head', 'pharmacy_director'].includes(user.role);
  const canEditService = ['admin', 'pharmacy_head', 'pharmacy_director', 'apts_accountant'].includes(user.role);
  const canExport = ['admin', 'finance_head', 'finance_director'].includes(user.role);
  const isAdmin = user.role === 'admin';
  const navItems = [
    ['dashboard', t.dashboard, LayoutDashboard, 'bg-sky-400/10 text-sky-300'],
    ...(canEditDispensary ? [['dispEntry', t.dispEntry, FileEdit, 'bg-emerald-400/10 text-emerald-300']] : []),
    ...(canEditStores ? [['storeEntry', t.storeEntry, Warehouse, 'bg-amber-400/10 text-amber-300']] : []),
    ...(canEditService ? [['service', 'Service & Workload', Activity, 'bg-violet-400/10 text-violet-300']] : []),
    ['printable', t.printable, Printer, 'bg-cyan-400/10 text-cyan-300'],
    ['dani', 'Dani', Bot, 'bg-fuchsia-400/10 text-fuchsia-300'],
    ['challenges', t.challenges, AlertTriangle, 'bg-orange-400/10 text-orange-300'],
    ['staff', t.staff, Users, 'bg-teal-400/10 text-teal-300'],
    ['about', t.about, Info, 'bg-blue-400/10 text-blue-300'],
    ...(isAdmin ? [['users', t.users, ShieldCheck, 'bg-indigo-400/10 text-indigo-300'], ['backup', t.backup, Database, 'bg-yellow-400/10 text-yellow-300']] : []),
  ];
  const dispUnits = meta.units.filter((u) => u.category === 'dispensary');
  const storeUnits = meta.units.filter((u) => u.category === 'store');
  const selectedReportUnit = report?.dispensaries.find((dispensary) => String(dispensary.unit_id) === unitId);

  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      {toast && <div className="no-print fixed bottom-4 right-4 z-50 bg-emerald-700 text-white px-4 py-2 rounded-lg shadow-lg text-xs font-bold">{toast}</div>}

      <aside className="no-print w-full lg:w-64 bg-[#0A192F] text-white flex flex-col shrink-0">
        <div className="p-4 border-b border-white/10">
          <div className="text-xs text-emerald-400 font-bold uppercase">FDRE • MOH • SRHB</div>
          <div className="font-extrabold text-sm mt-0.5">{t.appTitle}</div>
          <div className="text-[11px] text-slate-300 mt-1">{user.full_name} ({roleLabel(user.role)})</div>
        </div>
        <nav className="flex flex-row lg:flex-col overflow-x-auto lg:overflow-x-visible p-2 lg:p-3 gap-1 text-sm">
          {navItems.map(([id, label, Icon, iconTone], index) => (
            <button key={id} onClick={() => setTab(id)} aria-current={tab === id ? 'page' : undefined} style={{ animationDelay: `${index * 35}ms` }} className={`navigation-item group w-auto min-w-[136px] shrink-0 lg:w-full whitespace-nowrap flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-left text-[13px] transition-all duration-200 ${tab === id ? 'translate-x-0.5 bg-gradient-to-r from-emerald-500 to-teal-500 font-bold text-white shadow-md shadow-emerald-950/25' : 'text-slate-300 hover:bg-white/10 hover:text-white'}`}>
              <span className={`navigation-item-icon grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-white/5 transition-all duration-200 group-hover:scale-105 ${tab === id ? 'bg-white/20 text-white' : iconTone}`}>
                <Icon size={17} strokeWidth={2.2} />
              </span>
              <span className="flex-1">{label}</span>
              {tab === id && <span className="h-1.5 w-1.5 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)]" />}
            </button>
          ))}
        </nav>
        <div className="p-3 border-t border-white/10 flex gap-2">
          <button onClick={() => setLang(lang === 'am' ? 'en' : 'am')} className="flex-1 py-1.5 rounded bg-white/10 hover:bg-white/20 text-xs font-bold flex items-center justify-center gap-1"><Languages size={14} /> {lang === 'am' ? 'EN' : 'አማ'}</button>
          <button onClick={() => setDark(!dark)} className="px-2.5 py-1.5 rounded bg-white/10 hover:bg-white/20">{dark ? <Sun size={14} /> : <Moon size={14} />}</button>
          <button onClick={handleLogout} className="px-2.5 py-1.5 rounded bg-red-600/30 hover:bg-red-600/60 text-red-200"><LogOut size={14} /></button>
        </div>
      </aside>

      <main className="flex-1 p-3 sm:p-4 lg:p-6 space-y-5 min-w-0">
        {user.must_change_password && (
          <form onSubmit={handleFirstPasswordChange} className="no-print bg-amber-50 border border-amber-400 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-900">
            <span className="font-bold">Security notice: Please change your temporary password (min 8 chars).</span>
            <div className="flex flex-wrap gap-2">
              <input type="password" value={currentPwd} onChange={(e) => setCurrentPwd(e.target.value)} placeholder="Current temporary password" className="min-w-0 px-3 py-1.5 border rounded" required />
              <input type="password" value={newPwd} onChange={(e) => setNewPwd(e.target.value)} placeholder="New password" className="px-3 py-1.5 border rounded" required minLength={8} />
              <button className="px-3 py-1.5 bg-[#0A192F] text-white rounded font-bold">Update</button>
            </div>
          </form>
        )}

        <div className="no-print bg-white dark:bg-slate-900 rounded-xl shadow-sm p-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-3">
            {yearFilteredTabs.includes(tab) && (
              <label className="flex flex-col gap-1 text-[10px] font-bold text-slate-500">
                <span>{tab === 'printable' ? 'Report fiscal year' : 'Fiscal year'}</span>
                <select value={tab === 'printable' ? reportFiscalYear : fiscalYear} onChange={(e) => tab === 'printable' ? handleReportYearChange(e.target.value) : handleFiscalYearChange(e.target.value)} className="px-3 py-1.5 border rounded-lg text-xs font-bold dark:bg-slate-800" aria-label={tab === 'printable' ? 'Report fiscal year' : 'Fiscal year filter'}>
                  {tab !== 'printable' && <option value="all">All fiscal years</option>}
                  {fiscalYears.map((year) => <option key={year} value={year}>{year}</option>)}
                </select>
              </label>
            )}
            {tab === 'printable' ? (
              <>
                <label className="flex flex-col gap-1 text-[10px] font-bold text-slate-500">
                  <span>Report period</span>
                  <select value={reportPeriod} onChange={(e) => handleReportPeriodChange(e.target.value)} className="px-3 py-1.5 border rounded-lg text-xs font-bold dark:bg-slate-800" aria-label="Report period">
                    <option value="month">Monthly</option>
                    <option value="quarter">Quarterly</option>
                    <option value="half">Six months</option>
                    <option value="annual">Annually</option>
                  </select>
                </label>
                {reportPeriod !== 'annual' && <label className="flex flex-col gap-1 text-[10px] font-bold text-slate-500">
                  <span>{reportPeriod === 'month' ? 'Report month' : reportPeriod === 'quarter' ? 'Quarter' : 'Six-month period'}</span>
                  <select value={reportPeriodValue} onChange={(e) => { setReportPeriodValue(e.target.value); setReport(null); }} className="px-3 py-1.5 border rounded-lg text-xs font-bold dark:bg-slate-800" aria-label={reportPeriod === 'month' ? 'Report month' : reportPeriod === 'quarter' ? 'Report quarter' : 'Report six-month period'}>
                    {reportPeriodOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                </label>}
              </>
            ) : <label className="flex flex-col gap-1 text-[10px] font-bold text-slate-500">
              <span>{t.month}</span>
              <select value={monthId} onChange={(e) => handleMonthChange(e.target.value)} className="px-3 py-1.5 border rounded-lg text-xs font-bold dark:bg-slate-800">
                <option value="all">{t.allMonths}</option>
                {monthsForYear.map((m) => <option key={m.id} value={m.id}>{lang === 'am' ? `${m.name_am} (${m.code}) · ${m.fiscal_year}` : `${m.code} · ${m.fiscal_year}`}</option>)}
              </select>
            </label>}
            <label className="flex flex-col gap-1 text-[10px] font-bold text-slate-500">
              <span>{tab === 'printable' ? 'Report unit' : t.unit}</span>
              <select value={unitId} onChange={(e) => setUnitId(e.target.value)} className="px-3 py-1.5 border rounded-lg text-xs font-bold dark:bg-slate-800" aria-label={tab === 'printable' ? 'Monthly report unit filter' : 'Unit filter'}>
                {!isCoordinator && <option value="all">{tab === 'printable' ? 'All units' : t.allUnits}</option>}
                {dispUnits.map((u) => <option key={u.id} value={u.id}>{lang === 'am' ? u.name_am : u.name_en}</option>)}
              </select>
            </label>
          </div>
          <div className="flex gap-2">
            {tab === 'printable' && <button disabled={!report || reportLoading} onClick={() => window.print()} className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-wait"><Printer size={14} />{reportLoading ? 'Preparing…' : t.print}</button>}
            {canExport && <a href="/api/export/xlsx" className="px-3 py-1.5 bg-[#0A192F] text-white rounded-lg text-xs font-bold">Export .xlsx</a>}
          </div>
        </div>

        {tab === 'dashboard' && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {[
                [t.sales, fmt(dash.totals.total_price_dispensed), 'border-[#0A192F]'],
                [t.profit, fmt(dash.totals.gross_profit), 'border-emerald-500 text-emerald-600'],
                [t.available, fmt(dash.totals.stock_available), 'border-amber-500'],
                ...(!isCoordinator ? [[t.patients, Number(dash.patients || 0).toLocaleString(), 'border-sky-500']] : []),
              ].map(([lbl, val, cls]) => (
                <div key={lbl} className={`bg-white dark:bg-slate-900 rounded-xl shadow-sm p-4 border-t-4 ${cls}`}>
                  <div className="text-[11px] font-bold text-slate-500 uppercase">{lbl}</div>
                  <div className="text-2xl font-extrabold mt-1">{val}</div>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              <div className="bg-white dark:bg-slate-900 rounded-xl shadow-sm p-4">
                <h3 className="text-xs font-bold uppercase mb-3">Sales vs Profit by Unit</h3>
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={dash.byUnit}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="name_en" tick={{ fontSize: 10 }} />
                      <YAxis />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="sales" fill="#0A192F" name="Sales" />
                      <Bar dataKey="profit" fill="#10B981" name="Profit" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <div className="bg-white dark:bg-slate-900 rounded-xl shadow-sm p-4">
                <h3 className="text-xs font-bold uppercase mb-3">Monthly Trend (Hamle–Sene)</h3>
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={dash.trend}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                      <YAxis />
                      <Tooltip />
                      <Legend />
                      <Line type="monotone" dataKey="sales" stroke="#0A192F" strokeWidth={2} name="Sales" />
                      <Line type="monotone" dataKey="profit" stroke="#10B981" strokeWidth={2} name="Profit" />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'about' && (
          <section className="max-w-3xl mx-auto overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
            <div className="bg-gradient-to-r from-[#0A192F] to-emerald-800 px-6 py-7 text-white sm:px-8">
              <div className="mb-3 inline-flex rounded-xl bg-white/10 p-3"><Activity size={25} /></div>
              <p className="text-[10px] font-bold tracking-[0.18em] text-emerald-200 uppercase">Adare General Hospital</p>
              <h2 className="mt-1 text-2xl font-extrabold">{t.about}</h2>
              <p className="mt-2 max-w-xl text-sm text-slate-200">{t.aboutDescription}</p>
            </div>
            <div className="p-6 sm:p-8">
              <div className="flex flex-col items-center gap-5 rounded-xl border border-emerald-100 bg-emerald-50/70 p-5 text-center dark:border-emerald-900 dark:bg-emerald-950/30 sm:flex-row sm:text-left">
                <img src={`${import.meta.env.BASE_URL}dr-daniel-mk.png`} alt="Portrait of Dr. Daniel M.K" loading="lazy" decoding="async" className="h-28 w-28 shrink-0 rounded-full border-4 border-white object-cover shadow-lg ring-1 ring-emerald-200 dark:border-slate-800 dark:ring-emerald-800" />
                <div>
                  <p className="text-[10px] font-bold tracking-[0.14em] text-emerald-800 uppercase dark:text-emerald-300">{t.developerCredit}</p>
                  <p className="mt-2 text-lg font-extrabold text-[#0A192F] dark:text-white">Dr. Daniel M.K</p>
                  <p className="mt-1 text-sm font-semibold text-slate-600 dark:text-slate-300">APTS Expert</p>
                </div>
              </div>
            </div>
          </section>
        )}

        {tab === 'dispEntry' && (
          <form onSubmit={async (e) => { e.preventDefault(); await api.put('/dispensaries', dispForm); notify('Dispensary saved!'); loadDashboard(); }} className="bg-white dark:bg-slate-900 rounded-xl shadow-sm p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div><label className="block text-xs font-bold mb-1">Unit</label><select value={dispForm.unit_id} onChange={(e) => setDispForm({ ...dispForm, unit_id: Number(e.target.value) })} className="w-full px-3 py-2 border rounded dark:bg-slate-800">{dispUnits.map((u) => <option key={u.id} value={u.id}>{u.name_en}</option>)}</select></div>
            <div><label className="block text-xs font-bold mb-1">Month</label><select value={dispForm.month_id} onChange={(e) => setDispForm({ ...dispForm, month_id: Number(e.target.value) })} className="w-full px-3 py-2 border rounded dark:bg-slate-800">{monthsForYear.map((m) => <option key={m.id} value={m.id}>{m.name_am} ({m.code}) · {m.fiscal_year}</option>)}</select></div>
            {[['beginning_stock','Beginning Stock'],['stock_received','Stock Received'],['sales_cash','Cash Sales'],['sales_credit','Credit Sales'],['sales_free','Free Sales'],['sales_cbhi','CBHI Sales'],['sales_maternity','Maternity / RMNCH'],['sales_oi_program','OI & Program'],['expired_damaged','Expired & Damaged'],['physical_soh','Physical SOH']].map(([k, l]) => (
              <div key={k}><label className="block text-xs font-bold mb-1">{l}</label><input type="number" step="0.01" value={dispForm[k]} onChange={(e) => setDispForm({ ...dispForm, [k]: Number(e.target.value) })} className="w-full px-3 py-2 border border-amber-400 bg-amber-50 rounded text-sm font-mono text-slate-900" /></div>
            ))}
            <div className="sm:col-span-2 lg:col-span-3 flex justify-end"><button className="px-5 py-2 rounded-lg bg-[#0A192F] text-white font-bold text-xs">{t.save}</button></div>
          </form>
        )}

        {tab === 'storeEntry' && (
          <form onSubmit={async (e) => { e.preventDefault(); await api.put('/stores', storeForm); notify('Store saved!'); }} className="bg-white dark:bg-slate-900 rounded-xl shadow-sm p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div><label className="block text-xs font-bold mb-1">Store</label><select value={storeForm.unit_id} onChange={(e) => setStoreForm({ ...storeForm, unit_id: Number(e.target.value) })} className="w-full px-3 py-2 border rounded dark:bg-slate-800">{storeUnits.map((u) => <option key={u.id} value={u.id}>{u.name_en}</option>)}</select></div>
            <div><label className="block text-xs font-bold mb-1">Month</label><select value={storeForm.month_id} onChange={(e) => setStoreForm({ ...storeForm, month_id: Number(e.target.value) })} className="w-full px-3 py-2 border rounded dark:bg-slate-800">{monthsForYear.map((m) => <option key={m.id} value={m.id}>{m.name_am} ({m.code}) · {m.fiscal_year}</option>)}</select></div>
            {[['beginning_stock','Beginning Stock'],['received_m19','Received (Model 19)'],['issued_apts_m22','Issued APTS (Model 22)'],['issued_lab','Issued Lab'],['issued_other_sdu','Issued Other SDUs'],['expired_damaged_transferred','Expired / Damaged'],['physical_soh','Physical SOH']].map(([k, l]) => (
              <div key={k}><label className="block text-xs font-bold mb-1">{l}</label><input type="number" step="0.01" value={storeForm[k]} onChange={(e) => setStoreForm({ ...storeForm, [k]: Number(e.target.value) })} className="w-full px-3 py-2 border border-amber-400 bg-amber-50 rounded text-sm font-mono text-slate-900" /></div>
            ))}
            <div className="sm:col-span-2 lg:col-span-3 flex justify-end"><button className="px-5 py-2 rounded-lg bg-emerald-600 text-white font-bold text-xs">{t.save}</button></div>
          </form>
        )}

        {tab === 'service' && canEditService && (
          <form onSubmit={handleSaveService} className="bg-white dark:bg-slate-900 rounded-xl shadow-sm p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-xs font-bold mb-1">Month</label>
              <select value={monthId === 'all' ? monthsForYear[0]?.id || '' : monthId} onChange={(e) => handleMonthChange(e.target.value)} className="w-full sm:w-auto px-3 py-2 border rounded dark:bg-slate-800">
                {monthsForYear.map((m) => <option key={m.id} value={m.id}>{m.name_am} ({m.code}) · {m.fiscal_year}</option>)}
              </select>
            </div>
            {serviceFields.map(([key, label]) => (
              <div key={key}>
                <label className="block text-xs font-bold mb-1">{label}</label>
                <input type="number" step={['active_dispensers', 'key_meds_available_pct'].includes(key) ? 'any' : '1'} min={key === 'working_days' ? 1 : 0} max={key === 'key_meds_available_pct' ? 100 : undefined} value={serviceForm[key]} onChange={(e) => setServiceForm({ ...serviceForm, [key]: Number(e.target.value) })} className="w-full px-3 py-2 border rounded text-sm dark:bg-slate-800" />
              </div>
            ))}
            <div className="sm:col-span-2 lg:col-span-3 flex justify-end">
              <button className="w-full sm:w-auto px-5 py-2 rounded-lg bg-[#0A192F] text-white font-bold text-xs">{t.save}</button>
            </div>
          </form>
        )}

        {tab === 'printable' && reportLoading && <div className="no-print rounded-xl border border-emerald-100 bg-white dark:bg-slate-900 p-5 text-sm font-semibold text-slate-500">Preparing your report…</div>}
        {tab === 'printable' && !reportLoading && !report && <div className="no-print rounded-xl border border-dashed border-slate-300 bg-white dark:bg-slate-900 p-5 text-sm text-slate-500">Choose a fiscal year and report period to load the report.</div>}
        {tab === 'printable' && report && (
          selectedReportUnit ? (
            <article className="unit-print-sheet print-report bg-white text-slate-900 rounded-xl shadow-sm border p-4">
              <header className="unit-print-heading">
                <div>
                  <p className="unit-print-agency">FEDERAL DEMOCRATIC REPUBLIC OF ETHIOPIA | MINISTRY OF HEALTH | SIDAMA REGION HEALTH BUREAU</p>
                  <h2>ADARE GENERAL HOSPITAL — OFFICIAL APTS {report.period?.type === 'month' ? 'MONTHLY' : 'PERIOD'} UNIT REPORT ({report.period?.label})</h2>
                  <p>PHARMACY UNIT: {selectedReportUnit.name_en} <span>|</span> FISCAL PERIOD: {report.period?.label} ({report.month?.fiscal_year}) <span>|</span> APTS MANAGEMENT SYSTEM</p>
                </div>
                <div className="unit-print-brand">ADARE<br /><span>GENERAL HOSPITAL</span></div>
              </header>
              <div className="unit-print-controls">
                <strong>REPORTING UNIT</strong><span>{selectedReportUnit.name_en}</span>
                <strong>REPORTING PERIOD</strong><span>{report.period?.label}{report.period?.range ? ` · ${report.period.range}` : ''}</span>
                <b>OFFICIAL APTS REPORT</b>
              </div>
              {report.period?.monthCount > 1 && <p className="unit-print-period-note">Flows are summed for the selected period; beginning stock is from the first month and physical SOH is from the final month.</p>}
              <div className="unit-print-kpis">
                <div><b>DISPENSED SALES (BIRR)</b><strong>{fmt(selectedReportUnit.computed.total_price_dispensed)}</strong><small>Cost of medicines: {fmt(selectedReportUnit.computed.cost_of_medicines)} Birr</small></div>
                <div><b>GROSS PROFIT</b><strong>{fmt(selectedReportUnit.computed.gross_profit)}</strong><small>Markup: {fmt(selectedReportUnit.markup_rate * 100)}%</small></div>
                <div><b>STOCK AVAILABLE</b><strong>{fmt(selectedReportUnit.computed.stock_available)}</strong><small>Beginning stock + receipts</small></div>
                <div><b>CALCULATED ENDING INVENTORY</b><strong>{fmt(selectedReportUnit.computed.calculated_ending_balance)}</strong><small>Expired / damaged: {fmt(selectedReportUnit.expired_damaged)} Birr</small></div>
              </div>
              <div className="unit-print-finding">
                <strong>REPORT SUMMARY</strong>
                <span>Sales {fmt(selectedReportUnit.computed.total_price_dispensed)} Birr; gross profit {fmt(selectedReportUnit.computed.gross_profit)} Birr; non-cash sales {fmt(selectedReportUnit.computed.non_cash_total)} Birr; physical SOH variance {fmt(selectedReportUnit.computed.inventory_discrepancy)} Birr.</span>
              </div>
              <table className="unit-accounting-table">
                <colgroup><col className="line-col" /><col className="description-col" /><col className="classification-col" /><col className="amount-col" /><col className="share-col" /></colgroup>
                <thead><tr><th>Line #</th><th>APTS Financial & Inventory Line Item Description</th><th>Accounting Classification</th><th>{report.period?.label} Amount (Birr)</th><th>% Share</th></tr></thead>
                <tbody>
                  {(() => {
                    const d = selectedReportUnit;
                    const c = d.computed;
                    const stockAvailable = Number(c.stock_available || 0);
                    const sales = Number(c.total_price_dispensed || 0);
                    const rows = [
                      { section: 'SECTION A: INVENTORY INFLOWS & STOCK AVAILABLE FOR SALE' },
                      { label: 'Beginning Stock', classification: 'Opening inventory balance', amount: d.beginning_stock, base: stockAvailable },
                      { label: 'Stock Received', classification: 'Monthly stock received', amount: d.stock_received, base: stockAvailable },
                      { label: 'Stock Available for Sale', classification: 'Total stock available (1 + 2)', amount: c.stock_available, base: stockAvailable, total: true },
                      { label: 'Profit Margin Markup', classification: 'Standard markup rate', amount: `${fmt(Number(d.markup_rate || 0) * 100)}%`, share: `${fmt(Number(d.markup_rate || 0) * 100)}%` },
                      { section: 'SECTION B: DISPENSED MEDICINES REVENUE BY PAYMENT CHANNEL & GROSS PROFIT' },
                      { label: 'Sales — On Cash', classification: 'Revenue channel — cash sales', amount: d.sales_cash, base: sales },
                      { label: 'Sales — On Credit', classification: 'Revenue channel — credit', amount: d.sales_credit, base: sales },
                      { label: 'Sales — For Free', classification: 'Revenue channel — free / waived', amount: d.sales_free, base: sales },
                      { label: 'Sales — CBHI Insurance', classification: 'Revenue channel — CBHI', amount: d.sales_cbhi, base: sales },
                      { label: 'Sales — Maternity / RMNCH', classification: 'Revenue channel — maternity', amount: d.sales_maternity, base: sales },
                      { label: 'Sales — OI & Program', classification: 'Revenue channel — program / OI', amount: d.sales_oi_program, base: sales },
                      { label: 'Total Price Dispensed', classification: 'Total gross dispensed sales', amount: c.total_price_dispensed, base: sales, total: true },
                      { label: 'Cost of Medicines Dispensed', classification: 'Cost of goods sold (COGS)', amount: c.cost_of_medicines, base: sales },
                      { label: 'Gross Profit', classification: 'Net monthly gross profit', amount: c.gross_profit, base: sales, total: true },
                      { section: 'SECTION C: STOCK LOSSES, ENDING BALANCE & PHYSICAL RECONCILIATION' },
                      { label: 'Expired & Damaged Stock', classification: 'Expired / damaged write-offs', amount: d.expired_damaged, base: stockAvailable },
                      { label: 'Total Cost Dispensed + Expired', classification: 'Total inventory outflow (cost)', amount: c.total_outflow_cost, base: stockAvailable },
                      { label: 'Calculated Ending Balance', classification: 'Auditable ending book balance', amount: c.calculated_ending_balance, base: stockAvailable, total: true },
                      { label: 'Physical Stock on Hand', classification: 'Physical inventory count (SOH)', amount: d.physical_soh, base: stockAvailable },
                      { label: 'Inventory Discrepancy', classification: 'Net inventory variance', amount: c.inventory_discrepancy, base: stockAvailable, total: true },
                    ];
                    let lineNumber = 0;
                    return rows.map((row, index) => {
                      if (row.section) return <tr className="accounting-section" key={row.section}><td colSpan="5">{row.section}</td></tr>;
                      lineNumber += 1;
                      const share = row.share || (row.base ? `${fmt((Number(row.amount || 0) / row.base) * 100)}%` : '0.00%');
                      return <tr className={row.total ? 'accounting-total' : ''} key={`${row.label}-${index}`}><td>{lineNumber}</td><td>{row.label}</td><td>{row.classification}</td><td>{typeof row.amount === 'string' ? row.amount : fmt(row.amount)}</td><td>{share}</td></tr>;
                    });
                  })()}
                </tbody>
              </table>
              <footer className="unit-print-signatures">
                <h3>RESPONSIBLE PERSONNEL & SIGNATURES — {selectedReportUnit.name_en}</h3>
                <table>
                  <thead><tr><th>#</th><th>Staff Dispenser / Pharmacist Name</th><th>Official Clinical Role</th><th>Handwritten Signature</th><th>Verification Date</th></tr></thead>
                  <tbody>
                    {(() => {
                      const staff = report.staff.find((assignment) => assignment.unit_id === selectedReportUnit.unit_id);
                      const people = staff ? [
                        ...(staff.coordinator_name ? [{ name: staff.coordinator_name, role: 'Coordinator' }] : []),
                        ...[staff.pharmacist_1, staff.pharmacist_2, staff.pharmacist_3, staff.pharmacist_4, staff.pharmacist_5, staff.pharmacist_6, staff.pharmacist_7, staff.pharmacist_8, staff.pharmacist_9, staff.pharmacist_10]
                          .map((name, index) => name ? ({ name, role: `Pharmacist ${index + 1}` }) : null)
                          .filter(Boolean),
                      ] : [];
                      return people.map((person, index) => <tr key={`${person.role}-${person.name}`}><td>{index + 1}</td><td>{person.name}</td><td>{person.role} / Dispenser</td><td>Signature: __________________________</td><td>Date: __________________</td></tr>);
                    })()}
                    {!report.staff.some((assignment) => assignment.unit_id === selectedReportUnit.unit_id) && <tr><td colSpan="5">Staff assignment is not available for this reporting period.</td></tr>}
                  </tbody>
                </table>
                <div className="unit-approval-grid">
                  <div><strong>APPROVED BY UNIT HEAD: {report.staff.find((assignment) => assignment.unit_id === selectedReportUnit.unit_id)?.head_name || '____________________________'}</strong><span>Signature: __________________________ | Date: __________________</span></div>
                  <div><strong>CC: PHARMACY DIRECTOR</strong><span>Verified signature: __________________________</span></div>
                  <div><strong>OFFICIAL HOSPITAL STAMP & SEAL</strong><span>ADARE GENERAL HOSPITAL — HAWASSA</span></div>
                </div>
              </footer>
            </article>
          ) : (
          <div className="print-report bg-white text-slate-900 rounded-xl shadow-sm border p-5 space-y-4">
            <header className="border-b-2 border-[#0A192F] pb-3 flex justify-between items-center">
              <div>
                <p className="text-[10px] font-bold tracking-[0.18em] text-emerald-700 uppercase">Adare General Hospital · APTS</p>
                <h2 className="font-extrabold text-lg text-[#0A192F]">{report.period?.type === 'quarter' ? 'Quarterly' : report.period?.type === 'half' ? 'Six-Month' : report.period?.type === 'annual' ? 'Annual' : 'Monthly'} Pharmacy & Stock Report</h2>
                <p className="text-xs text-slate-600">Period: {report.period?.label}{report.period?.type === 'annual' ? ` · ${report.period.range}` : ''} · Fiscal year: {report.month?.fiscal_year} · Unit: {unitId === 'all' ? 'All units' : dispUnits.find((u) => String(u.id) === unitId)?.name_en || 'Selected unit'} · Staff at period end: {report.activeRotation?.name_en || '—'}</p>
                {unitId !== 'all' && <p className="text-[9px] text-slate-500">Single-unit view; hospital-wide service and central-store figures are shown only in All units view.</p>}
              </div>
              <span className="text-xs font-bold px-3 py-1 bg-amber-100 rounded">A4 LANDSCAPE</span>
            </header>
            {report.period?.monthCount > 1 && <p className="period-notes text-[8px] text-slate-500">Period flows are summed; opening stock is the first month and physical SOH is the last month. Service counts are summed and availability metrics averaged.</p>}
            <section>
              <h3 className="text-xs font-extrabold text-[#0A192F] mb-2">Dispensary {report.period?.monthCount > 1 ? 'period totals' : 'monthly figures'} (Birr)</h3>
              <div className="overflow-x-auto">
                <table className="report-table w-full min-w-[900px] text-[9px] border-collapse">
                  <thead><tr className="bg-[#0A192F] text-white"><th className="p-1.5 border text-left">Unit</th>{reportColumns.map(([key, label]) => <th key={key} className="p-1.5 border text-right">{key === 'physical_soh' && report.period?.monthCount > 1 ? 'End-period SOH' : label}</th>)}<th className="p-1.5 border text-right">Total sales</th></tr></thead>
                  <tbody>
                    {report.dispensaries.map((d) => <tr key={d.id} className="even:bg-slate-50"><td className="p-1.5 border font-semibold">{d.name_en}</td>{reportColumns.map(([key]) => <td key={key} className="p-1.5 border text-right font-mono">{fmt(d[key])}</td>)}<td className="p-1.5 border text-right font-mono font-bold">{fmt(d.computed.total_price_dispensed)}</td></tr>)}
                    <tr className="bg-emerald-50 font-extrabold"><td className="p-1.5 border">TOTAL</td>{reportColumns.map(([key]) => <td key={key} className="p-1.5 border text-right font-mono">{fmt(report.dispensaries.reduce((sum, d) => sum + Number(d[key] || 0), 0))}</td>)}<td className="p-1.5 border text-right font-mono">{fmt(report.dispensaries.reduce((sum, d) => sum + d.computed.total_price_dispensed, 0))}</td></tr>
                  </tbody>
                </table>
              </div>
            </section>
            <div className="print-summary-grid grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <div className="rounded border border-slate-200 px-3 py-2"><span className="text-slate-500">Stock available</span><strong className="block text-[#0A192F]">{fmt(report.dispensaries.reduce((sum, d) => sum + d.computed.stock_available, 0))} Birr</strong></div>
              <div className="rounded border border-slate-200 px-3 py-2"><span className="text-slate-500">Gross profit</span><strong className="block text-emerald-700">{fmt(report.dispensaries.reduce((sum, d) => sum + d.computed.gross_profit, 0))} Birr</strong></div>
              <div className="rounded border border-slate-200 px-3 py-2"><span className="text-slate-500">Reporting units</span><strong className="block text-[#0A192F]">{report.dispensaries.length}</strong></div>
            </div>
            {report.stores.length > 0 && <section>
              <h3 className="text-xs font-extrabold text-[#0A192F] mb-2">Central store {report.period?.monthCount > 1 ? 'period movement' : 'movement'} (Birr)</h3>
              <div className="overflow-x-auto"><table className="report-table w-full min-w-[720px] text-[9px] border-collapse">
                <thead><tr className="bg-[#1E3A5F] text-white">{['Store', 'Beginning stock', 'Stock received (M19)', 'Issued APTS (M22)', 'Issued Lab', 'Issued other SDUs', 'Expired / damaged / transferred', 'Physical SOH'].map((label) => <th key={label} className="p-1.5 border text-right first:text-left">{label}</th>)}</tr></thead>
                <tbody>{report.stores.map((s) => <tr key={s.id} className="even:bg-slate-50"><td className="p-1.5 border font-semibold">{s.name_en}</td>{['beginning_stock', 'received_m19', 'issued_apts_m22', 'issued_lab', 'issued_other_sdu', 'expired_damaged_transferred', 'physical_soh'].map((key) => <td key={key} className="p-1.5 border text-right font-mono">{fmt(s[key])}</td>)}</tr>)}</tbody>
              </table></div>
            </section>}
            {report.service && unitId === 'all' && <section className="rounded border border-slate-200 p-3">
              <h3 className="text-xs font-extrabold text-[#0A192F] mb-2">Service & workload summary</h3>
              <div className="print-service-grid grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2 text-[10px]">{[['Cash patients', 'pts_cash'], ['Credit patients', 'pts_credit'], ['Free patients', 'pts_free'], ['CBHI patients', 'pts_cbhi'], ['Maternity / RMNCH', 'pts_maternity'], ['OI / ART patients', 'pts_art_oi'], ['Prescriptions', 'total_prescriptions'], ['Medicines dispensed', 'total_medicines_dispensed'], ['Counseling sessions', 'counseling_sessions'], ['Key medicines available', 'key_meds_available_pct']].map(([label, key]) => <div key={key}><span className="text-slate-500">{label}</span><strong className="block">{key === 'key_meds_available_pct' ? `${fmt(report.service[key])}%` : fmt(report.service[key])}</strong></div>)}</div>
            </section>}
            <section>
              <h3 className="text-xs font-extrabold text-[#0A192F] mb-1">Recorded entry history</h3>
              <p className="print-only text-[8px] text-slate-600">Audit trail: {report.transactions.length} saved-entry records. Full details are available in the on-screen report.</p>
              <div className="print-history-details">
                <p className="text-[9px] text-slate-500 mb-2">Monthly record saves from the audit trail; item-level dispensing transactions are not captured by the current system.</p>
                {report.transactions.length ? <div className="overflow-x-auto"><table className="report-table w-full text-[9px] border-collapse"><thead><tr className="bg-slate-100"><th className="p-1 border text-left">Date / time</th><th className="p-1 border text-left">Unit</th><th className="p-1 border text-left">Record</th><th className="p-1 border text-left">Action</th><th className="p-1 border text-left">Saved by</th></tr></thead><tbody>{report.transactions.map((transaction) => <tr key={transaction.id}><td className="p-1 border">{transaction.created_at}</td><td className="p-1 border">{transaction.unit_name}</td><td className="p-1 border">{transaction.entity_table === 'store_entries' ? 'Store' : 'Dispensary'}</td><td className="p-1 border">{transaction.action}</td><td className="p-1 border">{transaction.username || '—'}</td></tr>)}</tbody></table></div> : <p className="text-[9px] text-slate-500">No saved entry history is available for this report.</p>}
              </div>
            </section>
            <footer className="print-signatures pt-2 border-t text-[10px]">
              <div className="font-bold text-[#0A192F] mb-2">Responsible persons & Unit Head approval — {report.activeRotation?.name_en || '—'}{report.period?.monthCount > 1 ? ' (period end)' : ''}</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {report.staff.filter((s) => s.category === 'dispensary').map((s) => {
                  const responsiblePeople = [
                    ...(s.coordinator_name ? [{ role: 'Coordinator', name: s.coordinator_name }] : []),
                    ...[s.pharmacist_1, s.pharmacist_2, s.pharmacist_3, s.pharmacist_4, s.pharmacist_5, s.pharmacist_6, s.pharmacist_7, s.pharmacist_8, s.pharmacist_9, s.pharmacist_10]
                      .map((name, index) => name ? ({ role: `Pharmacist ${index + 1}`, name }) : null)
                      .filter(Boolean),
                  ];
                  return (
                    <div key={s.id} className="unit-signature-card border rounded p-2">
                      <strong>{s.name_en}</strong>
                      <div className="signature-roster-text mt-1 text-[9px]">
                        <div><b>Coordinator:</b> {s.coordinator_name || '—'}</div>
                        <div><b>Head:</b> {s.head_name || '—'}</div>
                        <div><b>Pharmacists (1–10):</b> {responsiblePeople.filter((person) => person.role.startsWith('Pharmacist')).map((person) => person.name).join(', ') || '—'}</div>
                      </div>
                      <div className="signature-person-grid grid grid-cols-2 sm:grid-cols-3 gap-3 mt-2">
                        {(responsiblePeople.length ? responsiblePeople : [{ role: 'Responsible person', name: '' }]).map((person) => (
                          <div key={person.role} className="signature-person">
                            <div className="font-bold">{person.role}</div>
                            <div>Name: {person.name || '________________________'}</div>
                            <div className="signature-line mt-5 border-b border-dotted border-slate-500" />
                            <div className="signature-label text-[9px] text-slate-500">Signature</div>
                          </div>
                        ))}
                        <div className="signature-person">
                          <div className="font-bold">Approved by Unit Head</div>
                          <div>Name: {s.head_name || '________________________'}</div>
                          <div className="signature-line mt-5 border-b border-dotted border-slate-500" />
                          <div className="signature-label text-[9px] text-slate-500">Signature</div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="mt-2 text-[8px] text-slate-500 text-right">Generated {new Date().toLocaleString()}</div>
            </footer>
          </div>
          )
        )}

        {tab === 'dani' && (
          <section className="max-w-3xl mx-auto bg-white dark:bg-slate-900 rounded-xl shadow-sm border dark:border-slate-700 overflow-hidden">
            <header className="bg-gradient-to-r from-[#0A192F] to-emerald-800 text-white px-5 py-4 flex items-center gap-3">
              <div className="rounded-full bg-white/15 p-2"><Bot size={22} /></div>
              <div className="min-w-0 flex-1"><h2 className="font-extrabold">Dani · APTS Guide</h2><p className="text-xs text-emerald-100">Offline manual guide · answers stay on this device</p></div>
              {daniMessages.length > 0 && <button type="button" onClick={() => setDaniMessages([])} className="rounded-lg border border-white/40 px-3 py-1.5 text-xs font-bold hover:bg-white/10">New chat</button>}
            </header>
            <div className="p-4 sm:p-5 space-y-3 min-h-56 max-h-[60vh] overflow-y-auto" aria-live="polite">
              {!daniMessages.length && <div className="max-w-xl rounded-xl bg-slate-100 dark:bg-slate-800 p-3 text-sm">
                <p className="font-bold mb-1">Hello, I’m Dani.</p><p>I can help explain APTS reporting, stock analysis, transaction documentation and monitoring based on the training manual. This offline guide does not use a generative AI model.</p>
                <div className="flex flex-wrap gap-2 mt-3">{['What should a monthly report include?', 'How should stock be reconciled?', 'What records support an audit?'].map((prompt) => <button key={prompt} onClick={() => setDaniQuestion(prompt)} className="rounded-full border border-emerald-600 px-3 py-1 text-xs text-emerald-800 dark:text-emerald-300">{prompt}</button>)}</div>
              </div>}
              {daniMessages.map((message, index) => <div key={index} className={`max-w-xl rounded-xl p-3 text-sm ${message.role === 'user' ? 'ml-auto bg-emerald-700 text-white' : 'bg-slate-100 dark:bg-slate-800'}`}><p className="whitespace-pre-line">{message.text}</p>{message.source && <p className="mt-2 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">Source: {message.source}</p>}</div>)}
            </div>
            <form onSubmit={askDani} className="border-t dark:border-slate-700 p-3 flex gap-2">
              <input value={daniQuestion} onChange={(e) => setDaniQuestion(e.target.value)} placeholder="Ask Dani about the APTS manual…" className="min-w-0 flex-1 rounded-lg border px-3 py-2 text-sm dark:bg-slate-800 dark:border-slate-600" aria-label="Ask Dani a question" />
              <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 text-white flex items-center gap-2 text-sm font-bold"><Send size={15} /><span className="hidden sm:inline">Ask</span></button>
            </form>
          </section>
        )}

        {tab === 'challenges' && (
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-sm p-5 space-y-3">
            <h3 className="font-extrabold text-sm">Automatic Audit Flags</h3>
            {challenges.autoFlags.length === 0 ? <p className="text-xs text-slate-500">Select a single month to inspect automatic flags.</p> : challenges.autoFlags.map((f, i) => <div key={i} className={`p-2.5 rounded text-xs border-l-4 ${f.severity==='high'?'bg-red-50 border-red-500 text-red-900':'bg-amber-50 border-amber-500 text-amber-900'}`}><strong>{f.unit}:</strong> {f.issue}</div>)}
          </div>
        )}

        {tab === 'staff' && (
          <div className="space-y-4">
            {canManageStaff && (
              <div className="flex flex-wrap justify-end gap-2">
                <button onClick={() => setShowRotationForm(!showRotationForm)} className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-xs font-bold">
                  {showRotationForm ? 'Cancel' : 'Add staff rotation'}
                </button>
              </div>
            )}
            {showRotationForm && canManageStaff && (
              <form onSubmit={handleCreateRotation} className="bg-white dark:bg-slate-900 rounded-xl shadow-sm p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div><label className="block text-xs font-bold mb-1">Fiscal year</label><input value={rotationForm.fiscal_year} onChange={(e) => setRotationForm({ ...rotationForm, fiscal_year: e.target.value })} className="w-full px-3 py-2 border rounded dark:bg-slate-800" required /></div>
                <div><label className="block text-xs font-bold mb-1">Rotation name (English)</label><input value={rotationForm.name_en} onChange={(e) => setRotationForm({ ...rotationForm, name_en: e.target.value })} className="w-full px-3 py-2 border rounded dark:bg-slate-800" required /></div>
                <div><label className="block text-xs font-bold mb-1">Rotation name (Amharic)</label><input value={rotationForm.name_am} onChange={(e) => setRotationForm({ ...rotationForm, name_am: e.target.value })} className="w-full px-3 py-2 border rounded dark:bg-slate-800" /></div>
                <div><label className="block text-xs font-bold mb-1">Start month</label><select value={rotationForm.start_month_code} onChange={(e) => setRotationForm({ ...rotationForm, start_month_code: e.target.value })} className="w-full px-3 py-2 border rounded dark:bg-slate-800" required>{meta.months.map((m) => <option key={m.id} value={m.code}>{m.name_am} ({m.code})</option>)}</select></div>
                <div><label className="block text-xs font-bold mb-1">End month</label><select value={rotationForm.end_month_code} onChange={(e) => setRotationForm({ ...rotationForm, end_month_code: e.target.value })} className="w-full px-3 py-2 border rounded dark:bg-slate-800" required>{meta.months.map((m) => <option key={m.id} value={m.code}>{m.name_am} ({m.code})</option>)}</select></div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <span className="block text-xs font-bold mb-2">Months included</span>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                    {meta.months.map((m) => <label key={m.id} className="flex items-center gap-2 text-xs"><input type="checkbox" checked={rotationForm.months.includes(m.code)} onChange={(e) => setRotationForm({ ...rotationForm, months: e.target.checked ? [...rotationForm.months, m.code] : rotationForm.months.filter((code) => code !== m.code) })} />{m.name_am} ({m.code})</label>)}
                  </div>
                </div>
                <div className="sm:col-span-2 lg:col-span-3 flex justify-end"><button className="w-full sm:w-auto px-4 py-2 bg-[#0A192F] text-white rounded-lg text-xs font-bold">Create rotation</button></div>
              </form>
            )}
            {visibleRotations.length === 0 && <p className="rounded-lg bg-white dark:bg-slate-900 p-4 text-sm text-slate-500">No staff rotations are recorded for {fiscalYear}.</p>}
            {visibleRotations.map((rot) => (
              <div key={rot.id} className="bg-white dark:bg-slate-900 rounded-xl shadow-sm overflow-hidden border">
                <div className="px-4 py-2.5 bg-[#0A192F] text-white text-xs font-bold flex justify-between">
                  <span>{rot.name_en} ({rot.name_am})</span>
                  <span className="text-emerald-400">{rot.start_month_code} – {rot.end_month_code}</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-amber-400 text-[#0A192F] font-bold"><tr><th className="p-2 text-left">Unit</th><th className="p-2 text-left">Coordinator</th><th className="p-2 text-left">Head</th><th className="p-2 text-left">Pharmacists (1–10)</th>{canManageStaff && <th className="p-2 text-left">Actions</th>}</tr></thead>
                    <tbody>{rot.assignments.map((a) => {
                      const assignmentKey = `${rot.id}:${a.unit_id}`;
                      return (
                        <React.Fragment key={a.id}>
                          <tr className="border-b">
                            <td className="p-2 font-semibold">{a.name_en}</td>
                            <td className="p-2 bg-amber-50 text-slate-900">{a.coordinator_name || '—'}</td>
                            <td className="p-2 bg-amber-50 font-semibold text-slate-900">{a.head_name || '—'}</td>
                            <td className="p-2 bg-amber-50 text-slate-900">{[a.pharmacist_1,a.pharmacist_2,a.pharmacist_3,a.pharmacist_4,a.pharmacist_5,a.pharmacist_6,a.pharmacist_7,a.pharmacist_8,a.pharmacist_9,a.pharmacist_10].filter(Boolean).join(', ') || '—'}</td>
                            {canManageStaff && <td className="p-2"><button onClick={() => { setEditingAssignment(assignmentKey); setAssignmentDraft({ ...a }); }} className="text-emerald-700 font-bold underline">Edit</button></td>}
                          </tr>
                          {editingAssignment === assignmentKey && (
                            <tr><td colSpan={canManageStaff ? 5 : 4} className="p-3 bg-slate-50 dark:bg-slate-800">
                              <form onSubmit={(e) => handleSaveAssignment(e, rot.id, a.unit_id)} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                {[['coordinator_name', 'Coordinator'], ['head_name', 'Head'], ...Array.from({ length: 10 }, (_, i) => [`pharmacist_${i + 1}`, `Pharmacist ${i + 1}`])].map(([key, label]) => (
                                  <label key={key} className="text-xs font-bold">{label}<input value={assignmentDraft[key] || ''} onChange={(e) => setAssignmentDraft({ ...assignmentDraft, [key]: e.target.value })} className="mt-1 w-full px-3 py-2 border rounded dark:bg-slate-900" /></label>
                                ))}
                                <div className="sm:col-span-2 lg:col-span-3 flex justify-end gap-2"><button type="button" onClick={() => { setEditingAssignment(null); setAssignmentDraft(null); }} className="px-4 py-2 border rounded-lg text-xs font-bold">Cancel</button><button className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-xs font-bold">Save assignment</button></div>
                              </form>
                            </td></tr>
                          )}
                        </React.Fragment>
                      );
                    })}</tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'users' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-slate-900 rounded-xl shadow-sm p-4">
              <h3 className="font-bold text-sm mb-3">Create user and assign access</h3>
              <form onSubmit={handleCreateUser} className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5">
                <label className="text-xs font-bold">Full name<input value={userForm.full_name} onChange={(e) => setUserForm({ ...userForm, full_name: e.target.value })} className="mt-1 w-full px-3 py-2 border rounded dark:bg-slate-800" required minLength={2} /></label>
                <label className="text-xs font-bold">Username<input value={userForm.username} onChange={(e) => setUserForm({ ...userForm, username: e.target.value })} className="mt-1 w-full px-3 py-2 border rounded dark:bg-slate-800" required minLength={3} /></label>
                <label className="text-xs font-bold">Temporary password<input type="password" value={userForm.password} onChange={(e) => setUserForm({ ...userForm, password: e.target.value })} className="mt-1 w-full px-3 py-2 border rounded dark:bg-slate-800" required minLength={8} /></label>
                <label className="text-xs font-bold">Role<select value={userForm.role} onChange={(e) => setUserForm({ ...userForm, role: e.target.value, unit_id: e.target.value === 'unit_coordinator' ? String(dispUnits[0]?.id || '') : '' })} className="mt-1 w-full px-3 py-2 border rounded dark:bg-slate-800">{userRoles.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                {userForm.role === 'unit_coordinator' && <label className="text-xs font-bold sm:col-span-2">Assigned unit<select value={userForm.unit_id} onChange={(e) => setUserForm({ ...userForm, unit_id: e.target.value })} className="mt-1 w-full px-3 py-2 border rounded dark:bg-slate-800" required><option value="">Select a dispensary</option>{dispUnits.map((unit) => <option key={unit.id} value={unit.id}>{unit.name_en}</option>)}</select></label>}
                <div className="sm:col-span-2"><button className="w-full sm:w-auto px-4 py-2 bg-emerald-600 text-white rounded-lg text-xs font-bold">Create user</button></div>
              </form>
              <h3 className="font-bold text-sm mb-2">Users and assigned roles</h3>
              <div className="space-y-2">
                {usersList.map((u) => (
                  <div key={u.id} className="border rounded-lg p-3">
                    {editingUserId === u.id ? (
                      <form onSubmit={handleSaveUser} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="sm:col-span-2"><strong className="text-sm">{u.full_name}</strong> <span className="text-xs text-slate-500">({u.username})</span></div>
                        <label className="text-xs font-bold">Role<select value={userEdit.role} onChange={(e) => setUserEdit({ ...userEdit, role: e.target.value, unit_id: e.target.value === 'unit_coordinator' ? String(dispUnits[0]?.id || '') : '' })} className="mt-1 w-full px-3 py-2 border rounded dark:bg-slate-800">{userRoles.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                        {userEdit.role === 'unit_coordinator' && <label className="text-xs font-bold">Assigned unit<select value={userEdit.unit_id} onChange={(e) => setUserEdit({ ...userEdit, unit_id: e.target.value })} className="mt-1 w-full px-3 py-2 border rounded dark:bg-slate-800" required><option value="">Select a dispensary</option>{dispUnits.map((unit) => <option key={unit.id} value={unit.id}>{unit.name_en}</option>)}</select></label>}
                        <label className="flex items-center gap-2 text-xs font-bold"><input type="checkbox" checked={userEdit.is_active} onChange={(e) => setUserEdit({ ...userEdit, is_active: e.target.checked })} />Account active</label>
                        <div className="sm:col-span-2 flex flex-wrap gap-2"><button className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-xs font-bold">Save access</button><button type="button" onClick={() => { setEditingUserId(null); setUserEdit(null); }} className="px-4 py-2 border rounded-lg text-xs font-bold">Cancel</button></div>
                      </form>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0"><div className="text-sm font-bold">{u.full_name}</div><div className="text-xs text-slate-500">{u.username} · {roleLabel(u.role)} {u.unit_id ? `· ${dispUnits.find((unit) => unit.id === u.unit_id)?.name_en || 'Assigned unit'}` : ''} · {u.is_active ? 'Active' : 'Inactive'}</div></div>
                        {u.id !== user.id && <button onClick={() => { setEditingUserId(u.id); setUserEdit({ role: legacyRoleMap[u.role] || u.role, unit_id: String(u.unit_id || ''), is_active: Boolean(u.is_active) }); }} className="px-3 py-1.5 border rounded text-xs font-bold">Edit access</button>}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl shadow-sm p-4 max-h-96 overflow-y-auto">
              <h3 className="font-bold text-sm mb-2">Audit Log</h3>
              {auditLogs.map((l) => <div key={l.id} className="border-b py-1.5 text-[11px]"><strong>{l.username}</strong> — {l.action} on <code>{l.entity_table}</code> <span className="text-slate-400">{l.created_at}</span></div>)}
            </div>
          </div>
        )}

        {tab === 'backup' && (
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-sm p-5 space-y-3">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <h3 className="font-bold text-sm">SQLite Backups (.backup() API)</h3>
              <button onClick={async () => { await api.post('/backups'); const r = await api.get('/backups'); setBackups(r.data); notify('Backup created!'); }} className="px-4 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-bold">Create Manual Backup</button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-xs"><thead><tr className="border-b"><th className="text-left p-2">Type</th><th className="text-left p-2">File</th><th className="text-right p-2">Size</th><th className="text-right p-2">Download</th></tr></thead><tbody>{backups.map((b) => <tr key={b.id} className="border-b"><td className="p-2 font-bold uppercase">{b.backup_type}</td><td className="p-2 font-mono">{b.file_name}</td><td className="p-2 text-right">{Math.round(b.file_size_bytes / 1024)} KB</td><td className="p-2 text-right"><a href={`/api/backups/download/${b.file_name}`} className="text-emerald-600 font-bold underline">Download</a></td></tr>)}</tbody></table>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
