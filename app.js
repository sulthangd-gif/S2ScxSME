import { createSession, handle } from './engine.js';
import { createLedger } from './ledger.js';
import { DEFAULT_SHOP } from './lexicon.js';
import { TTS_LANG } from './i18n.js';
import { createBrowserSTT, browserSTTSupported } from './stt.js';

const $ = (id) => document.getElementById(id);
const SHOP_KEY = 'bigvoice.shop';

const loadShop = () => {
  try { return JSON.parse(localStorage.getItem(SHOP_KEY)) || structuredClone(DEFAULT_SHOP); }
  catch { return structuredClone(DEFAULT_SHOP); }
};
const saveShop = () => { try { localStorage.setItem(SHOP_KEY, JSON.stringify(session.shop)); } catch { /* ignore */ } };

const ledger = createLedger();
const session = createSession(loadShop());

const SAMPLES = [
  'Rahul ke liye haircut paanch sau aur shave do sau, cash',
  'Anita ke liye facial dedh hazaar, online',
  'Oru haircut munnuru roopai, GPay',
  'Hair cut nooru, beard trim aivattu, half cash half online',
  'Do threading, ek bleach, total saade chaar sau',
  'aaj ka online kitna hua',
  'Haircut … [noise] … sau',
  'nahi, total chhe sau',
  'shampoo kharida paanch sau',
  'Suresh ka udhaar do sau likh do',
  'ek keratin cash',
  'haan',
];

// ---------- speech out (with barge-in) ----------
function speak(text) {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = TTS_LANG[session.lang] || 'en-IN';
  u.rate = 0.92;
  speechSynthesis.speak(u);
}

// ---------- rendering ----------
const rupee = (n) => (n == null ? '—' : '₹' + Number(n).toLocaleString('en-IN'));

function renderTotals() {
  const s = ledger.summary();
  $('todayTotal').textContent = s.total.toLocaleString('en-IN');
  $('todayCash').textContent = s.cash.toLocaleString('en-IN');
  $('todayOnline').textContent = s.online.toLocaleString('en-IN');
  $('shopName').textContent = session.shop.name;
}

function renderList() {
  const ul = $('list');
  ul.innerHTML = '';
  const rows = ledger.today().slice(-8).reverse();
  if (!rows.length) { ul.innerHTML = '<li class="muted">Nothing yet today.</li>'; return; }
  for (const t of rows) {
    const li = document.createElement('li');
    const left = document.createElement('div');
    const what = t.type === 'sale' ? t.items.map((i) => `${i.qty > 1 ? i.qty + '× ' : ''}${i.service}`).join(', ')
      : t.type === 'expense' ? `Expense: ${t.note || ''}` : `Due: ${t.customer?.name || ''}`;
    left.textContent = what;
    const b = document.createElement('span'); b.className = 'badge'; b.textContent = 'voice'; left.appendChild(b);
    const right = document.createElement('div');
    const pay = t.payment ? (t.payment.mode === 'cash+online' ? 'cash+online' : t.payment.mode) : '';
    right.textContent = `${rupee(t.total)} ${pay}`;
    li.append(left, right);
    ul.appendChild(li);
  }
}

function renderCard() {
  const el = $('card');
  const d = session.pending;
  if (!d) { el.classList.add('hidden'); el.innerHTML = ''; renderChips(); return; }
  const amberIdx = new Set((d.issues || []).filter((i) => ['MENU_PRICE', 'NEW_SERVICE', 'MISSING_PRICE'].includes(i.code)).map((i) => i.idx));
  const missingPay = (d.issues || []).some((i) => i.code === 'MISSING_PAYMENT');
  let html = '';
  if (d.type === 'sale') {
    if (d.customer?.name) html += `<div class="line"><span>Customer</span><b>${esc(d.customer.name)}</b></div>`;
    if (d.staff_name) html += `<div class="line"><span>Stylist</span><b>${esc(d.staff_name)}</b></div>`;
    d.items.forEach((it, i) => {
      const note = it.price_source === 'menu' ? ' <span class="amber">menu price</span>' : !it.known ? ' <span class="amber">new service</span>' : it.line_total == null ? ' <span class="amber">price?</span>' : '';
      html += `<div class="line"><span>${it.qty > 1 ? it.qty + '× ' : ''}${esc(it.service)}${amberIdx.has(i) ? note : ''}</span><b>${rupee(it.line_total)}</b></div>`;
    });
    if (d.adjustment) html += `<div class="line"><span>Adjustment</span><b>${rupee(d.adjustment)}</b></div>`;
    html += `<div class="line"><span>Total</span><b>${rupee(d.total)}</b></div>`;
    const p = d.payment;
    html += `<div class="line"><span>Payment</span><b>${p ? (p.mode === 'cash+online' ? `Cash ${rupee(p.cash_amount)} + Online ${rupee(p.online_amount)}` : p.mode) : '<span class="amber">?</span>'}</b></div>`;
    if (missingPay) html = html.replace('Payment', 'Payment (needed)');
  } else if (d.type === 'expense') {
    html += `<div class="line"><span>Expense: ${esc(d.note || '')}</span><b>${rupee(d.total)}</b></div>`;
  } else {
    html += `<div class="line"><span>Due: ${esc(d.customer?.name || '?')}</span><b>${rupee(d.total)}</b></div>`;
  }
  const ready = d.status === 'ready';
  html += `<div class="actions"><button class="primary" id="saveBtn" ${ready ? '' : 'disabled'}>Save</button><button id="cancelBtn" class="ghost">Cancel</button></div>`;
  el.innerHTML = html;
  el.classList.remove('hidden');
  $('saveBtn')?.addEventListener('click', () => run('haan'));
  $('cancelBtn')?.addEventListener('click', () => run('nahi'));
  renderChips();
}

function renderChips() {
  const el = $('chips');
  const aw = session.awaiting?.type;
  if (!session.pending || !['price', 'total', 'amount'].includes(aw)) { el.classList.add('hidden'); el.innerHTML = ''; return; }
  el.innerHTML = '';
  for (const n of [50, 100, 200, 300, 500, 1000]) {
    const b = document.createElement('button');
    b.textContent = '₹' + n;
    b.addEventListener('click', () => run(String(n)));
    el.appendChild(b);
  }
  el.classList.remove('hidden');
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function renderAll() { renderTotals(); renderList(); renderCard(); }

// ---------- core run ----------
function run(text, opts = {}) {
  if (!text || !text.trim()) return;
  speechSynthesis?.cancel?.();
  $('live').textContent = '“' + text + '”';
  const out = handle(session, text.trim(), ledger, opts);
  if (out.shopChanged) saveShop();
  $('prompt').textContent = out.say;
  if ($('debugOn').checked) $('debug').textContent = JSON.stringify(out.debug, null, 2);
  renderAll();
  speak(out.say);
}

// ---------- mic ----------
let stt = null;
const setMic = (on) => $('mic').classList.toggle('on', on);

$('mic').addEventListener('click', () => {
  speechSynthesis?.cancel?.(); // barge-in: stop speaking the moment the user wants to talk
  if (!browserSTTSupported()) {
    $('prompt').textContent = 'This browser has no speech recognition. Please type, or use Chrome.';
    return;
  }
  if (stt && $('mic').classList.contains('on')) { stt.stop(); return; }
  stt = createBrowserSTT({
    lang: $('sttLang').value,
    onInterim: (t) => { $('live').textContent = t; },
    onFinal: ({ text, confidence }) => run(text, { sttConfidence: confidence }),
    onEnd: () => setMic(false),
    onError: (e) => { setMic(false); $('prompt').textContent = e === 'not-allowed' ? 'Mic is blocked. You can type instead.' : 'Awaaz nahi mili. Dobara try karo, ya type karo.'; },
  });
  setMic(true);
  stt.start();
});

// ---------- typed fallback + simulate ----------
$('typed').addEventListener('submit', (e) => { e.preventDefault(); const v = $('typedInput').value; $('typedInput').value = ''; run(v); });
$('simRun').addEventListener('click', () => run($('simInput').value));
const sel = $('samples');
sel.innerHTML = '<option value="">Preloaded utterances…</option>' + SAMPLES.map((s, i) => `<option value="${i}">${esc(s)}</option>`).join('');
sel.addEventListener('change', () => { if (sel.value !== '') $('simInput').value = SAMPLES[Number(sel.value)]; });
$('resetBtn').addEventListener('click', () => { ledger.clear(); session.pending = null; session.awaiting = null; renderAll(); $('debug').textContent = ''; });

renderAll();
