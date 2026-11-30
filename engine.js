// Dialogue engine: transcript in -> {say, saved?, debug} out. Pure logic, no browser APIs.
// Stages: Language Understanding (parser) -> Schema (draft) -> Validation (validate) -> Ledger -> Reply.
import { parseNumbers } from './numbers.js';
import { detectLanguage } from './lexicon.js';
import { parseUtterance, interpretFollowup } from './parser.js';
import { finalize, validate } from './validate.js';
import { t } from './i18n.js';

export function createSession(shop) {
  return { pending: null, awaiting: null, retries: 0, lang: 'en', shop };
}

const newId = () => `tx_${Date.now()}_${Math.floor(Math.random() * 1e4)}`;

function setPrice(d, idx, n) {
  const it = d.items[idx];
  it.line_total = n; it.unit_price = n / it.qty; it.price_source = 'spoken'; it.unclear = false;
}

// Decide what to say next: ask for the first blocking gap, or read the card back for confirmation.
function step(session, debug) {
  const d = session.pending, L = session.lang;
  finalize(d);
  const v = validate(d);
  d.issues = v.issues; d.status = v.status;
  debug.validation = v;
  const b = v.issues.find((i) => i.blocking);
  if (!b) {
    session.awaiting = { type: 'confirm' };
    const large = d.total > 20000;
    const say = d.type === 'sale' ? t(L, 'readbackSale', d, large) : d.type === 'expense' ? t(L, 'readbackExpense', d) : t(L, 'readbackDue', d);
    return { say, debug };
  }
  switch (b.code) {
    case 'MISSING_PRICE':
      session.awaiting = { type: 'price', idx: b.idx };
      return { say: t(L, b.unclear ? 'askUnclearPrice' : 'askPrice', b.service), debug };
    case 'TOTAL_MISMATCH':
      session.awaiting = { type: 'total' };
      return { say: t(L, 'askTotal', b.sum, b.stated), debug };
    case 'MISSING_PAYMENT':
      session.awaiting = { type: 'payment' };
      return { say: t(L, 'askPayment'), debug };
    case 'SPLIT_AMOUNTS_MISSING':
    case 'SPLIT_MISMATCH':
      session.awaiting = { type: 'split' };
      return { say: t(L, 'askSplit'), debug };
    case 'MISSING_AMOUNT':
      session.awaiting = { type: 'amount' };
      return { say: t(L, 'askAmount'), debug };
    default:
      session.awaiting = null; session.pending = null;
      return { say: t(L, 'unclear'), debug };
  }
}

function save(session, ledger, debug) {
  const d = session.pending, L = session.lang;
  finalize(d);
  const tx = {
    id: newId(), timestamp: new Date().toISOString(), shop_id: session.shop.id,
    type: d.type, staff_name: d.staff_name || null, customer: d.customer || {},
    items: d.items || [], note: d.note, total: d.total, adjustment: d.adjustment || 0, payment: d.payment || null,
    language_detected: d.language_detected, raw_transcript: d.raw_transcript, normalized_transcript: d.normalized_transcript,
    field_confidence: d.field_confidence, status: 'confirmed', via: 'voice',
  };
  ledger.add(tx);
  // learn new services into the shop menu (with the price the owner just confirmed)
  let shopChanged = false;
  for (const it of d.items || []) {
    if (!it.known && it.unit_price != null) {
      session.shop.services[it.service] = { price: Math.round(it.unit_price), aliases: [] };
      shopChanged = true;
    }
  }
  session.pending = null; session.awaiting = null; session.retries = 0;
  const today = ledger.summary().total;
  return { say: t(L, 'saved', today), saved: tx, shopChanged, debug };
}

function reask(session, debug) {
  session.retries++;
  const L = session.lang;
  if (session.retries >= 2) return { say: t(L, 'retryTyping'), debug };
  return step(session, debug);
}

function followup(session, raw, ledger, debug) {
  const L = session.lang, d = session.pending, aw = session.awaiting || {};
  const f = interpretFollowup(raw);
  debug.followup = f;
  const asNewSale = () => {
    const nd = parseUtterance(raw, session.shop);
    return nd.type === 'sale' && nd.items.length > 0;
  };

  if (aw.type === 'price' && f.firstNumber != null) { setPrice(d, aw.idx, f.firstNumber); return step(session, debug); }
  if (aw.type === 'amount' && f.firstNumber != null) { d.total = f.firstNumber; return step(session, debug); }
  if (aw.type === 'total' && f.firstNumber != null) { applyTotal(d, f.firstNumber); return step(session, debug); }
  if (aw.type === 'payment' && f.payment) { d.payment = f.payment; return step(session, debug); }
  if (aw.type === 'split') {
    if (f.payment && f.payment.mode !== 'cash+online') { d.payment = f.payment; return step(session, debug); }
    if (f.numbers.length >= 2) { d.payment = { mode: 'cash+online', cash_amount: f.numbers[0], online_amount: f.numbers[1] }; return step(session, debug); }
    if (f.numbers.length === 1) { d.payment = { mode: 'cash+online', cash_amount: f.numbers[0], online_amount: null }; return step(session, debug); }
  }

  // corrections can arrive at any time ("nahi, total chhe sau", "online tha")
  if (f.total != null) { applyTotal(d, f.total); return step(session, debug); }
  if (f.payment && aw.type === 'confirm') { d.payment = f.payment; return step(session, debug); }

  if (f.reject) { session.pending = null; session.awaiting = null; return { say: t(L, 'discarded'), debug }; }
  if (aw.type === 'confirm' && f.confirm) return save(session, ledger, debug);
  if (asNewSale()) return null; // a fresh sentence replaces the old card
  if (aw.type === 'confirm') return { say: t(L, 'again'), debug };
  return reask(session, debug);
}

function applyTotal(d, n) {
  if (d.type === 'sale' && d.items.length === 1) { setPrice(d, 0, n); d.total_override = null; }
  else if (d.type === 'sale') d.total_override = n; // owner-stated total (e.g. discount) is recorded as an adjustment
  else d.total = n;
}

export function handle(session, raw, ledger, opts = {}) {
  const debug = { raw };
  const lang = detectLanguage(raw);
  if (lang.list.length) session.lang = lang.primary;
  const L = session.lang;
  debug.language = lang;

  if (opts.sttConfidence != null && opts.sttConfidence < 0.6) {
    session.retries++;
    return { say: t(L, session.retries >= 2 ? 'retryTyping' : 'unclear'), debug };
  }
  debug.normalized = parseNumbers(raw).filter((x) => x.t !== 'gap').map((x) => (x.t === 'n' ? x.v : x.s)).join(' ');

  if (session.pending) {
    const r = followup(session, raw, ledger, debug);
    if (r) return r;
  }

  const d = parseUtterance(raw, session.shop);
  debug.parsed = d;
  if (opts.sttConfidence != null && opts.sttConfidence < 0.85) d.field_confidence.overall = opts.sttConfidence;

  if (d.type === 'query') {
    const a = ledger.answer(d.query);
    return { say: t(L, 'answer', a), debug };
  }
  if (d.type === 'sale' && !d.items.length) {
    session.retries++;
    return { say: t(L, session.retries >= 2 ? 'retryTyping' : 'unclear'), debug };
  }
  session.pending = d; session.retries = 0;
  return step(session, debug);
}
