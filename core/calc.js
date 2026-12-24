// Calculs de gestion. Fonctions pures, partagées par le serveur, l'interface et les tests.
export const sum = (a, g = (x) => x) => a.reduce((t, x) => t + (Number(g(x)) || 0), 0);
export const byId = (a, id) => a?.find((x) => x.id === id);
export const addDays = (d, n) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
export const addMonths = (d, n) => { const [y, m, j] = d.split('-').map(Number); const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate(); return new Date(Date.UTC(y, m - 1 + n, Math.min(j, last))).toISOString().slice(0, 10); };
export const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const pad = (n) => String(n).padStart(2, '0');
export const monthEnd = (ym) => { const [y, m] = ym.split('-').map(Number); return `${ym}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`; };
export const within = (d, a, b) => !!d && d >= a && d <= b;
export const months = (from, to) => { const r = []; let m = from.slice(0, 7); while (m <= to.slice(0, 7)) { r.push(m); m = addMonths(m + '-01', 1).slice(0, 7); } return r; };

export function period(kind, today, custom = {}) {
  const y = +today.slice(0, 4), m = +today.slice(5, 7);
  if (kind === 'semaine') { const wd = (new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7; const a = addDays(today, -wd); return { from: a, to: addDays(a, 6) }; }
  if (kind === 'mois') return { from: `${y}-${pad(m)}-01`, to: monthEnd(`${y}-${pad(m)}`) };
  if (kind === 'trimestre') { const s = Math.floor((m - 1) / 3) * 3 + 1; return { from: `${y}-${pad(s)}-01`, to: monthEnd(`${y}-${pad(s + 2)}`) }; }
  if (kind === 'semestre') { const s = m <= 6 ? 1 : 7; return { from: `${y}-${pad(s)}-01`, to: monthEnd(`${y}-${pad(s + 5)}`) }; }
  if (kind === 'libre' && custom.from && custom.to && custom.from <= custom.to) return { from: custom.from, to: custom.to };
  return { from: `${y}-01-01`, to: `${y}-12-31` };
}

export function totals(doc) {
  const line = (l) => Math.round((Number(l.qty) || 0) * (Number(l.price) || 0));
  const ht = sum(doc.lines || [], line);
  const tva = Math.round((ht * (Number(doc.taxRate) || 0)) / 100);
  const nature = { honoraires: 0, media: 0, production: 0 };
  for (const l of doc.lines || []) nature[l.nature || 'honoraires'] += line(l);
  return { ht, tva, ttc: ht + tva, nature };
}
export const issued = (i) => i.status === 'emise';
export const sign = (i) => (i.kind === 'avoir' ? -1 : 1);

export function invoiceState(db, inv, today) {
  const { ttc } = totals(inv);
  const paid = sum(db.payments.filter((p) => p.invoiceId === inv.id), (p) => p.amount);
  const credited = sum(db.invoices.filter((x) => x.kind === 'avoir' && issued(x) && x.refInvoiceId === inv.id), (x) => totals(x).ttc);
  const balance = Math.max(0, ttc - paid - credited);
  const state = !issued(inv) ? 'brouillon' : inv.kind === 'avoir' ? 'avoir' : balance === 0 ? 'soldee' : inv.due < today ? 'en_retard' : paid > 0 ? 'partielle' : 'emise';
  return { ttc, paid, credited, balance, state, late: state === 'en_retard' ? days(inv.due, today) : 0 };
}
export const INVOICE_STATE = { brouillon: 'Brouillon', emise: 'Émise', partielle: 'Payée en partie', soldee: 'Soldée', en_retard: 'En retard', avoir: 'Avoir' };

export function expenseState(db, e, today) {
  const ttc = (e.amount || 0) + (e.tax || 0);
  const paid = sum(db.payments.filter((p) => p.expenseId === e.id), (p) => p.amount);
  const balance = Math.max(0, ttc - paid);
  return { ttc, paid, balance, late: e.status !== 'estimee' && balance > 0 && e.due && e.due < today };
}

// Cible annuelle : répartie par mois si renseignée, sinon à parts égales depuis le mois de démarrage.
export function targetPlan(settings, year) {
  const p = settings.plans?.[year] || {}; const start = p.startMonth || 1; const given = (p.months || []).map(Number);
  const has = given.some((x) => x > 0); const annual = has ? sum(given) : Number(p.target) || 0;
  const list = Array.from({ length: 12 }, (_, i) => (has ? given[i] || 0 : i + 1 < start ? 0 : annual / (13 - start)));
  return { annual, months: list, expenseBudget: Number(p.expenseBudget) || 0 };
}
export function targetBetween(settings, from, to, what = 'months') {
  let t = 0;
  for (const m of months(from, to)) {
    const plan = targetPlan(settings, +m.slice(0, 4)); const v = what === 'months' ? plan.months[+m.slice(5) - 1] : plan.expenseBudget;
    const a = m + '-01', b = monthEnd(m); const s = from > a ? from : a, e = to < b ? to : b;
    if (s <= e) t += (v * (days(s, e) + 1)) / (days(a, b) + 1);
  }
  return Math.round(t);
}

export function finance(db, settings, { from, to, today, clientId, brandId, missionId, pole }) {
  const mission = (id) => byId(db.missions, id);
  const scoped = !!(clientId || brandId || missionId || pole);
  const okM = (m) => (!missionId || m?.id === missionId) && (!pole || m?.pole === pole) && (!clientId || m?.clientId === clientId) && (!brandId || m?.brandId === brandId);
  const okI = (i) => (!clientId || i.clientId === clientId) && (!brandId || i.brandId === brandId) && (!missionId || i.missionId === missionId) && (!pole || mission(i.missionId)?.pole === pole);
  const inv = db.invoices.filter((i) => issued(i) && okI(i));
  const exp = db.expenses.filter((e) => !scoped || okM(mission(e.missionId)));
  const pay = db.payments.filter((p) => (p.invoiceId ? inv.some((i) => i.id === p.invoiceId) : exp.some((e) => e.id === p.expenseId)));
  const ca = (a, b) => sum(inv.filter((i) => within(i.date, a, b)), (i) => sign(i) * totals(i).ht);
  const cost = (a, b, k) => sum(exp.filter((e) => within(e.date, a, b) && (!k || e.kind === k)), (e) => e.amount);
  const flow = (a, b, k) => sum(pay.filter((p) => within(p.date, a, b) && p[k]), (p) => p.amount);
  const upTo = today < to ? today : to;
  const eIn = exp.filter((e) => within(e.date, from, to));
  const firm = eIn.filter((e) => e.status !== 'estimee');
  const revenue = ca(from, to), costs = sum(eIn, (e) => e.amount);
  const nature = { honoraires: 0, media: 0, production: 0 };
  for (const i of inv.filter((x) => within(x.date, from, to))) for (const [k, v] of Object.entries(totals(i).nature)) nature[k] += sign(i) * v;
  const target = targetBetween(settings, from, to), targetToDate = from <= upTo ? targetBetween(settings, from, upTo) : 0;
  const receivable = inv.filter((i) => i.kind !== 'avoir').map((i) => ({ i, ...invoiceState(db, i, today) })).filter((x) => x.balance > 0);
  const payable = exp.filter((e) => e.status !== 'estimee').map((e) => ({ e, ...expenseState(db, e, today) })).filter((x) => x.balance > 0);
  const open = settings.opening || {};
  const cashAt = (d) => (Number(open.amount) || 0) + sum(db.payments.filter((p) => p.date <= d && (!open.date || p.date >= open.date)), (p) => (p.invoiceId ? p.amount : -p.amount));
  let cumul = 0, cumT = 0;
  const series = months(from, to).map((m) => {
    const a = m + '-01' < from ? from : m + '-01', b = monthEnd(m) > to ? to : monthEnd(m); const c = ca(a, b); cumul += c; cumT += targetBetween(settings, a, b);
    return { m, ca: c, cost: cost(a, b), cumul: a <= today ? cumul : null, target: cumT, in: flow(a, b, 'invoiceId'), out: flow(a, b, 'expenseId') };
  });
  const result = revenue - costs; const taxRate = settings.profitTaxRate;
  const tax = taxRate === '' || taxRate == null ? null : Math.round(Math.max(0, result) * taxRate / 100);
  const budget = targetBetween(settings, from, to, 'expense'), budgetToDate = from <= upTo ? targetBetween(settings, from, upTo, 'expense') : 0;
  const costToDate = from <= upTo ? cost(from, upTo) : 0, caToDate = from <= upTo ? ca(from, upTo) : 0;
  const alerts = [];
  if (!scoped && targetToDate && caToDate < targetToDate) alerts.push({ k: 'ca', t: `Chiffre d’affaires sous la cible à date de ${Math.round((1 - caToDate / targetToDate) * 100)} %`, go: 'factures' });
  if (!scoped && budgetToDate && costToDate > budgetToDate) alerts.push({ k: 'budget', t: `Dépenses au-dessus du budget à date de ${Math.round((costToDate / budgetToDate - 1) * 100)} %`, go: 'depenses' });
  const late = receivable.filter((x) => x.state === 'en_retard'); if (late.length) alerts.push({ k: 'retard', t: `${late.length} facture${late.length > 1 ? 's' : ''} échue${late.length > 1 ? 's' : ''} à recouvrer`, amount: sum(late, (x) => x.balance), go: 'factures' });
  const soon = payable.filter((x) => x.e.due && x.e.due <= addDays(today, 7)); if (soon.length) alerts.push({ k: 'echeance', t: `${soon.length} échéance${soon.length > 1 ? 's' : ''} à payer sous 7 jours ou dépassée${soon.length > 1 ? 's' : ''}`, amount: sum(soon, (x) => x.balance), go: 'depenses' });
  const missing = [];
  if (!targetPlan(settings, +from.slice(0, 4)).annual) missing.push('Aucune cible de chiffre d’affaires pour cette année');
  if (!open.date) missing.push('Solde d’ouverture de trésorerie non renseigné');
  if (tax == null) missing.push('Impôt sur le résultat non estimé : taux non renseigné');
  const noProof = firm.filter((e) => !e.fileId).length; if (noProof) missing.push(`${noProof} dépense${noProof > 1 ? 's' : ''} sans justificatif`);
  return {
    revenue, nature, target, targetToDate, caToDate, gap: caToDate - targetToDate, pct: target ? revenue / target : null, left: Math.max(0, target - revenue),
    costs, byKind: Object.fromEntries(['fixe', 'variable', 'directe', 'impot'].map((k) => [k, cost(from, to, k)])),
    costPaid: sum(firm, (e) => { const s = expenseState(db, e, today); return s.ttc ? e.amount * Math.min(1, s.paid / s.ttc) : 0; }), costEstimated: sum(eIn.filter((e) => e.status === 'estimee'), (e) => e.amount),
    result, margin: revenue ? result / revenue : null, tax, net: tax == null ? null : result - tax,
    cash: scoped ? null : cashAt(today), cashIn: flow(from, to, 'invoiceId'), cashOut: flow(from, to, 'expenseId'), receivable, payable, receivableTotal: sum(receivable, (x) => x.balance), payableTotal: sum(payable, (x) => x.balance),
    vat: sum(inv.filter((i) => within(i.date, from, to)), (i) => sign(i) * totals(i).tva) - sum(firm, (e) => e.tax),
    budget, budgetToDate, costToDate, series, alerts, missing, pending: eIn.filter((e) => e.status === 'a_valider').length, updated: [...inv, ...exp, ...pay].map((x) => x.updatedAt || '').sort().pop() || null,
  };
}

// Coût horaire = coûts retenus ÷ heures productives retenues, sur l'année en cours jusqu'à aujourd'hui.
export function hourlyCost(db, settings, today) {
  const h = settings.hourly || {}; if (Number(h.fixed) > 0) return { rate: +h.fixed, basis: 'Coût horaire fixé dans les paramètres', costs: null, hours: null };
  const from = today.slice(0, 4) + '-01-01'; const kinds = h.kinds || ['fixe'];
  const costs = sum(db.expenses.filter((e) => within(e.date, from, today) && kinds.includes(e.kind) && !e.missionId), (e) => e.amount);
  const real = sum(db.times.filter((t) => within(t.date, from, today) && t.kind === 'client'), (t) => t.hours);
  const elapsed = Math.max(1, new Set(db.expenses.filter((e) => within(e.date, from, today)).map((e) => e.date.slice(0, 7))).size);
  const hours = h.method === 'reelles' ? real : (Number(h.monthlyHours) || 0) * elapsed;
  return { rate: hours ? Math.round(costs / hours) : null, costs, hours, basis: `${kinds.length > 1 ? 'Charges fixes et variables' : 'Charges fixes'} hors dépenses de mission depuis le 1er janvier, divisées par les heures ${h.method === 'reelles' ? 'client saisies' : 'productives de référence'}` };
}

export function missionCost(db, settings, m, today) {
  const { rate } = hourlyCost(db, settings, today); const spent = sum(db.times.filter((t) => t.missionId === m.id), (t) => t.hours);
  const open = db.tasks.filter((t) => t.missionId === m.id && t.status !== 'terminee');
  const auto = sum(open, (t) => Math.max(0, (t.hours || 0) - sum(db.times.filter((x) => x.taskId === t.id), (x) => x.hours)));
  const done = m.status === 'terminee'; const left = done ? 0 : m.remainingHours != null && m.remainingHours !== '' ? +m.remainingHours : auto;
  const exp = sum(db.expenses.filter((e) => e.missionId === m.id), (e) => e.amount);
  const expLeft = done ? 0 : Math.max(0, (m.budgetExpenses || 0) - exp);
  const price = m.price || 0, r = rate || 0; const cost = Math.round(spent * r + exp), costEnd = Math.round((spent + left) * r + exp + expLeft);
  const margin = price - costEnd, rateEnd = price ? margin / price : null; const alerts = [];
  if (m.budgetHours && spent > m.budgetHours) alerts.push(`Budget d’heures dépassé de ${String(+(spent - m.budgetHours).toFixed(1)).replace('.', ',')} h`);
  else if (m.budgetHours && spent + left > m.budgetHours) alerts.push(`Dépassement d’heures prévu : ${+(spent + left - m.budgetHours).toFixed(1)} h`);
  if (m.budgetExpenses && exp > m.budgetExpenses) alerts.push('Budget de dépenses dépassé');
  if (price && margin < 0) alerts.push('Mission déficitaire à terminaison');
  else if (rateEnd != null && m.marginThreshold && rateEnd * 100 < m.marginThreshold) alerts.push(`Marge prévue sous le seuil de ${m.marginThreshold} %`);
  return { rate, spent, left, exp, expLeft, cost, costEnd, price, margin, rateEnd, alerts };
}

export function breakEven(db, settings, today) {
  const y = today.slice(0, 4), a = y + '-01-01'; const f = finance(db, settings, { from: a, to: today, today });
  const variable = f.byKind.variable + f.byKind.directe; const seen = new Set(db.expenses.filter((e) => e.kind === 'fixe' && within(e.date, a, today)).map((e) => e.date.slice(0, 7))).size;
  const startM = targetPlan(settings, +y).months.findIndex((v) => v > 0) + 1 || 1; const mLeft = 12 - +today.slice(5, 7);
  const fixed = Math.round(f.byKind.fixe + (seen ? f.byKind.fixe / seen : 0) * mLeft);
  const hyp = [`Charges fixes de l’année : réalisé, puis moyenne mensuelle constatée pour les ${mLeft} mois restants`, 'Taux de marge sur coûts variables constaté depuis le 1er janvier', 'Chiffre d’affaires futur égal à la cible mensuelle', `Activité démarrée en ${pad(startM)}/${y}`];
  if (f.revenue <= 0) return { ok: false, why: 'Calcul impossible : aucun chiffre d’affaires facturé cette année.', fixed, hyp };
  const rate = 1 - variable / f.revenue; if (rate <= 0) return { ok: false, why: 'Calcul impossible : les coûts variables dépassent le chiffre d’affaires.', fixed, rate, hyp };
  const threshold = Math.round(fixed / rate); let cum = 0, date = null; const plan = targetPlan(settings, +y).months; const cur = today.slice(0, 7);
  for (const m of months(a, y + '-12-31')) {
    const real = finance0(db, m); const full = m < cur ? real : m === cur ? Math.max(real, plan[+m.slice(5) - 1]) : plan[+m.slice(5) - 1];
    if (cum + full >= threshold && full > 0) { const n = +monthEnd(m).slice(8); date = `${m}-${pad(Math.max(1, Math.min(n, Math.ceil(((threshold - cum) / full) * n))))}`; break; } cum += full;
  }
  return { ok: true, fixed, rate, threshold, date, why: date ? null : 'Le seuil n’est pas atteint avant le 31 décembre avec ces hypothèses.', hyp };
}
const finance0 = (db, m) => sum(db.invoices.filter((i) => issued(i) && i.date.slice(0, 7) === m), (i) => sign(i) * totals(i).ht);

export function objectiveValue(db, o) {
  const s = (o.quarter - 1) * 3 + 1, from = `${o.year}-${pad(s)}-01`, to = monthEnd(`${o.year}-${pad(s + 2)}`);
  switch (o.source) {
    case 'ca': return sum(db.invoices.filter((i) => issued(i) && within(i.date, from, to)), (i) => sign(i) * totals(i).ht);
    case 'encaissements': return sum(db.payments.filter((p) => p.invoiceId && within(p.date, from, to)), (p) => p.amount);
    case 'opportunites': return db.opportunities.filter((x) => x.stage === 'gagnee' && within(x.closedAt, from, to)).length;
    case 'missions': return db.missions.filter((m) => m.clientId && within(m.start, from, to)).length;
    case 'taches': return db.tasks.filter((t) => t.status === 'terminee' && within(t.doneAt, from, to)).length;
    default: return Number(o.value) || 0;
  }
}
export const objectivePct = (db, o) => { const v = objectiveValue(db, o), a = o.start || 0; return o.target === a ? (v >= o.target ? 1 : 0) : Math.max(0, Math.min(1, (v - a) / (o.target - a))); };
export function objectivesPct(db, list) { const w = list.map((o) => Number(o.weight) || 1), t = sum(w); return t ? sum(list.map((o, i) => objectivePct(db, o) * w[i])) / t : null; }

export function workload(db, u, today) {
  const mine = db.tasks.filter((t) => t.assigneeId === u.id), open = mine.filter((t) => t.status !== 'terminee');
  const week = period('semaine', today); const soon = open.filter((t) => !t.due || t.due <= week.to);
  return { open: open.length, waiting: open.filter((t) => t.status === 'en_attente').length, done: mine.length - open.length, late: open.filter((t) => t.due && t.due < today).length, hours: sum(open, (t) => t.hours), weekHours: sum(soon, (t) => t.hours), capacity: u.weeklyHours || 35, logged: sum(db.times.filter((t) => t.userId === u.id && within(t.date, week.from, week.to)), (t) => t.hours) };
}
export const isLate = (t, today) => t.status !== 'terminee' && t.due && t.due < today;

export function prevMonth(p) { return addMonths(p + '-01', -1).slice(0, 7); }
export const METRICS = { reach: 'Portée', impressions: 'Impressions', interactions: 'Interactions', clicks: 'Clics', conversions: 'Conversions', spend: 'Dépenses' };
export function reportData(db, brandId, p) {
  const of = (q) => db.metrics.filter((m) => m.brandId === brandId && m.period === q); const now = of(p), before = of(prevMonth(p));
  const key = (rows, k) => (rows.some((r) => r[k] != null) ? sum(rows, (r) => r[k]) : null);
  const posts = db.contents.filter((c) => c.brandId === brandId && c.status === 'publie' && (c.publishedAt || c.date || '').startsWith(p));
  return { kpis: Object.keys(METRICS).map((k) => ({ k, label: METRICS[k], value: key(now, k), prev: key(before, k) })), channels: now.map((m) => ({ channel: m.channel, source: m.source || 'Saisie manuelle', sync: m.updatedAt, ...Object.fromEntries(Object.keys(METRICS).map((k) => [k, m[k] ?? null])) })), posts: posts.map((c) => ({ date: c.publishedAt?.slice(0, 10) || c.date, channel: c.channel, theme: c.theme, link: c.link || '' })), campaigns: db.campaigns.filter((c) => c.brandId === brandId && c.start && c.start <= monthEnd(p) && (!c.end || c.end >= p + '-01')).map((c) => ({ name: c.name, platform: c.platform, budget: c.budget, spend: c.spend, result: c.result, resultLabel: c.resultLabel, target: c.targetResult })), missing: Object.keys(METRICS).filter((k) => key(now, k) == null).map((k) => METRICS[k]) };
}
