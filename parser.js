// Language Understanding (rule-based, works offline). Maps a transcript to a draft schema object.
// An LLM structured-output call can replace/augment parseUtterance(); validation stays in code.
import { parseNumbers, normalizedText } from './numbers.js';
import {
  CASH_WORDS, ONLINE_WORDS, HALF_WORDS, TOTAL_WORDS, QUERY_WORDS, EXPENSE_WORDS, DUE_WORDS, CONFIRM_WORDS,
  REJECT_WORDS, FILLERS, STOP, detectLanguage, matchServices, matchStaff, wordMatch,
} from './lexicon.js';

const isW = (t, set) => t && t.t === 'w' && set.has(t.s);
const anyW = (toks, set) => toks.some((t) => isW(t, set));
const smallInt = (v) => Number.isInteger(v) && v >= 1 && v <= 20;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export function detectPayment(toks, skip = new Set()) {
  const cashIdx = [], onIdx = [];
  toks.forEach((t, i) => {
    if (isW(t, CASH_WORDS)) cashIdx.push(i);
    if (isW(t, ONLINE_WORDS)) onIdx.push(i);
  });
  if (!cashIdx.length && !onIdx.length) return null;
  if (cashIdx.length && onIdx.length) {
    const amt = (i) => {
      const p = toks[i - 1], n = toks[i + 1];
      if (p && p.t === 'n' && !skip.has(i - 1)) return p.v;
      if (n && n.t === 'n' && !skip.has(i + 1)) return n.v;
      return null;
    };
    const cash_amount = amt(cashIdx[0]);
    const online_amount = amt(onIdx[0]);
    return { mode: 'cash+online', cash_amount, online_amount, half: anyW(toks, HALF_WORDS) && cash_amount == null && online_amount == null };
  }
  return { mode: cashIdx.length ? 'cash' : 'online' };
}

function findName(toks, markers, exclude) {
  for (let i = 0; i < toks.length - 1; i++) {
    const t = toks[i];
    if (t.t !== 'w' || STOP.has(t.s) || exclude.has(i)) continue;
    const nx = toks[i + 1];
    if (nx && nx.t === 'w' && markers.includes(nx.s)) return cap(t.s);
  }
  return null;
}

export function parseQuery(toks, shop) {
  let metric = 'total';
  if (anyW(toks, ONLINE_WORDS)) metric = 'online';
  else if (anyW(toks, CASH_WORDS)) metric = 'cash';
  else if (toks.some((t) => t.t === 'w' && ['kitne', 'many'].includes(t.s))) metric = 'count';
  return { metric, staff: matchStaff(toks, shop), period: 'today' };
}

export function parseUtterance(raw, shop) {
  const toks = parseNumbers(raw);
  const lang = detectLanguage(raw);
  const base = {
    raw_transcript: raw,
    normalized_transcript: normalizedText(toks),
    language_detected: lang.list.length ? lang.list : ['en'],
    primary_language: lang.primary,
    field_confidence: {},
  };
  const nums = toks.filter((t) => t.t === 'n');

  if (anyW(toks, QUERY_WORDS) && nums.length === 0) return { ...base, type: 'query', query: parseQuery(toks, shop) };

  if (anyW(toks, EXPENSE_WORDS) && nums.length) {
    const note = toks.filter((t) => t.t === 'w' && !STOP.has(t.s)).map((t) => t.s).join(' ');
    return { ...base, type: 'expense', note, total: nums[0].v, staff_name: matchStaff(toks, shop), payment: detectPayment(toks) };
  }
  if (anyW(toks, DUE_WORDS)) {
    const name = findName(toks, ['ka', 'ki', 'ke'], new Set());
    return { ...base, type: 'customer_due', customer: { name }, total: nums.length ? nums[0].v : null };
  }

  // ---- sale ----
  const { mentions, used } = matchServices(toks, shop);
  const staff_name = matchStaff(toks, shop);

  // unknown services: a content word right next to a number (e.g. "ek keratin 1500")
  toks.forEach((t, i) => {
    if (t.t !== 'w' || used.has(i) || STOP.has(t.s) || t.s.length < 4) return;
    if (matchStaff([t], shop)) return;
    const nx = toks[i + 1], pv = toks[i - 1];
    if (nx && nx.t === 'w' && ['ke', 'ka', 'ki', 'ne'].includes(nx.s)) return;
    if ((pv && pv.t === 'n' && smallInt(pv.v)) || (nx && nx.t === 'n')) {
      mentions.push({ start: i, end: i, canon: cap(t.s), known: false });
      used.add(i);
    }
  });
  mentions.sort((a, b) => a.start - b.start);

  const usedNum = new Set();
  for (const m of mentions) {
    const p = toks[m.start - 1];
    if (p && p.t === 'n' && smallInt(p.v) && !p.uncertain) { m.qty = p.v; usedNum.add(m.start - 1); } else m.qty = 1;
  }
  let stated_total = null;
  for (let i = 0; i < toks.length; i++) {
    if (!isW(toks[i], TOTAL_WORDS)) continue;
    for (let j = i + 1; j < toks.length; j++) {
      if (isW(toks[j], FILLERS)) continue;
      if (toks[j].t === 'n') { stated_total = toks[j].v; usedNum.add(j); }
      break;
    }
  }
  const items = mentions.map((m, k) => {
    const stop = k + 1 < mentions.length ? mentions[k + 1].start : toks.length;
    let price = null, unclear = false;
    for (let j = m.end + 1; j < stop; j++) {
      const t = toks[j];
      if (t.t === 'gap') continue;
      if (t.t === 'n') {
        if (usedNum.has(j)) continue;
        usedNum.add(j);
        if (t.uncertain) unclear = true; else price = t.v;
        break;
      }
      if (isW(t, FILLERS)) continue;
      break;
    }
    // number spoken BEFORE the service and large (e.g. "500 haircut") = price
    if (price == null && !unclear) {
      const p = toks[m.start - 1];
      if (p && p.t === 'n' && !usedNum.has(m.start - 1) && p.v > 20) { price = p.v; usedNum.add(m.start - 1); }
    }
    const def = shop.services[m.canon];
    let line_total = null, unit_price = null, price_source = null;
    if (price != null) {
      // A spoken amount is treated as the LINE total ("do threading sau" = 2 threadings for 100).
      line_total = price; unit_price = price / m.qty; price_source = 'spoken';
    } else if (m.known && def && !unclear) {
      unit_price = def.price; line_total = def.price * m.qty; price_source = 'menu';
    }
    return { service: m.canon, known: m.known, qty: m.qty, unit_price, line_total, price_source, unclear };
  });

  let customer = findName(toks, ['ke'], new Set());
  if (customer && matchStaff([{ t: 'w', s: customer.toLowerCase() }], shop)) customer = null;
  const payment = detectPayment(toks, usedNum);
  const fc = {};
  items.forEach((it, i) => { fc[`items.${i}.price`] = it.price_source === 'spoken' ? 1 : it.price_source === 'menu' ? 0.7 : 0; });
  fc.payment = payment ? 1 : 0;
  return { ...base, type: 'sale', items, stated_total, payment, staff_name, customer: { name: customer }, field_confidence: fc };
}

// Short answers while the app is waiting for something (confirm / price / payment / total).
export function interpretFollowup(raw) {
  const toks = parseNumbers(raw);
  const f = {};
  const nums = toks.filter((t) => t.t === 'n' && !t.uncertain);
  if (anyW(toks, CONFIRM_WORDS) && !anyW(toks, REJECT_WORDS)) f.confirm = true;
  if (anyW(toks, REJECT_WORDS)) f.reject = true;
  for (let i = 0; i < toks.length; i++) {
    if (!isW(toks[i], TOTAL_WORDS)) continue;
    for (let j = i + 1; j < toks.length; j++) {
      if (isW(toks[j], FILLERS)) continue;
      if (toks[j].t === 'n') f.total = toks[j].v;
      break;
    }
  }
  const pay = detectPayment(toks, new Set());
  if (pay) f.payment = pay;
  if (nums.length) f.firstNumber = nums[0].v;
  f.numbers = nums.map((n) => n.v);
  if (f.total != null || f.payment) delete f.reject; // "nahi, total chhe sau" is a correction, not a cancel
  return f;
}
