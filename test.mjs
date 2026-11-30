// Run: node test.mjs
import { createSession, handle } from './engine.js';
import { createLedger } from './ledger.js';
import { parseNumbers } from './numbers.js';
import { DEFAULT_SHOP } from './lexicon.js';

let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  -> ' + extra}`); if (!cond) fails++; };
const fresh = () => ({ s: createSession(structuredClone(DEFAULT_SHOP)), l: createLedger(null) });
const num = (t) => parseNumbers(t).find((x) => x.t === 'n')?.v;

// --- number normalizer ---
const N = { 'paanch sau': 500, 'dedh sau': 150, 'dhai sau': 250, 'saade teen sau': 350, 'do hazaar': 2000,
  'dedh hazaar': 1500, 'ondu nooru': 100, 'aayiram': 1000, '2k': 2000, 'five sau': 500, 'chhe sau': 600,
  'saade chaar sau': 450, 'munnuru': 300, 'aivattu': 50, 'do hazaar paanch sau': 2500, 'one lakh': 100000,
  'twenty five hundred': 2500, '1,500': 1500 };
for (const [k, v] of Object.entries(N)) ok(`number "${k}" = ${v}`, num(k) === v, String(num(k)));

// --- 1. cash sale, two services
{
  const { s, l } = fresh();
  const r = handle(s, 'Rahul ke liye haircut paanch sau aur shave do sau, cash', l);
  ok('1 total 700 cash, customer Rahul', s.pending.total === 700 && s.pending.payment.mode === 'cash' && s.pending.customer.name === 'Rahul', JSON.stringify(s.pending));
  ok('1 reads back in Hinglish', /Sahi hai\?$/.test(r.say), r.say);
  const r2 = handle(s, 'haan', l);
  ok('1 saves on "haan"', !!r2.saved && l.summary().total === 700, JSON.stringify(r2.say));
}
// --- 2. online
{
  const { s, l } = fresh();
  handle(s, 'Anita ke liye facial dedh hazaar, online', l);
  ok('2 facial 1500 online', s.pending.total === 1500 && s.pending.payment.mode === 'online', JSON.stringify(s.pending));
}
// --- 3. Tanglish
{
  const { s, l } = fresh();
  handle(s, 'Oru haircut munnuru roopai, GPay', l);
  ok('3 haircut 300 online (Tamil)', s.pending.total === 300 && s.pending.payment.mode === 'online', JSON.stringify(s.pending));
}
// --- 4. Kannada/Hinglish mix, half-half split
{
  const { s, l } = fresh();
  handle(s, 'Hair cut nooru, beard trim aivattu, half cash half online', l);
  const p = s.pending;
  ok('4 total 150, split 75/75', p.total === 150 && p.payment.cash_amount === 75 && p.payment.online_amount === 75, JSON.stringify(p.payment) + p.total);
}
// --- 5. stated total disagrees with menu-priced lines -> asks, never silently picks
{
  const { s, l } = fresh();
  const r = handle(s, 'Do threading, ek bleach, total saade chaar sau', l);
  ok('5 qty 2 threading + bleach, mismatch asked', s.awaiting.type === 'total' && s.pending.items[0].qty === 2, r.say);
  const r2 = handle(s, 'cash', l); // not a total -> should re-ask
  const r3 = handle(s, 'total chaar sau pachaas', l);
  ok('5b owner total accepted, then asks payment', s.pending.total === 450 && s.awaiting.type === 'payment', r3.say);
}
// --- 6. correction of previous card
{
  const { s, l } = fresh();
  handle(s, 'Haircut paanch sau cash', l);
  const r = handle(s, 'nahi, total chhe sau', l);
  ok('6 correction updates only the total', s.pending.total === 600 && s.awaiting.type === 'confirm', r.say);
}
// --- 7. inaudible amount -> ask, never guess
{
  const { s, l } = fresh();
  const r = handle(s, 'Haircut … [noise] … sau', l);
  ok('7 unclear amount -> asks "kitna tha"', s.awaiting.type === 'price' && /Kitna tha|how much/i.test(r.say), r.say);
  handle(s, 'paanch sau', l);
  ok('7b answer fills the price', s.pending.items[0].line_total === 500, JSON.stringify(s.pending.items));
}
// --- 8. owner query from ledger
{
  const { s, l } = fresh();
  handle(s, 'haircut paanch sau cash', l); handle(s, 'haan', l);
  handle(s, 'facial hazaar online', l); handle(s, 'haan', l);
  ok('8a online query', /1000/.test(handle(s, 'aaj ka online kitna hua', l).say));
  ok('8b cash query', /500/.test(handle(s, 'aaj cash kitna aaya', l).say));
}
// --- 9. expense, 10. due
{
  const { s, l } = fresh();
  handle(s, 'shampoo kharida paanch sau', l);
  ok('9 expense 500', s.pending.type === 'expense' && s.pending.total === 500, JSON.stringify(s.pending));
  s.pending = null;
  handle(s, 'Suresh ka udhaar do sau likh do', l);
  ok('10 due 200 for Suresh', s.pending.type === 'customer_due' && s.pending.total === 200 && s.pending.customer.name === 'Suresh', JSON.stringify(s.pending));
}
// --- 12. unknown service
{
  const { s, l } = fresh();
  const r = handle(s, 'ek keratin cash', l);
  ok('12 unknown service -> asks price', s.awaiting.type === 'price' && /keratin/i.test(r.say), r.say);
  handle(s, 'dedh hazaar', l);
  const r2 = handle(s, 'haan', l);
  ok('12b saved and learned into menu', !!r2.saved && s.shop.services.Keratin?.price === 1500, JSON.stringify(s.shop.services.Keratin));
}
// --- safety: nothing saves without confirmation; never default to cash
{
  const { s, l } = fresh();
  handle(s, 'haircut paanch sau', l);
  ok('S1 missing payment is asked, not defaulted', s.awaiting.type === 'payment' && l.all().length === 0);
}
console.log(fails ? `\n${fails} FAILED` : '\nAll passed');
process.exit(fails ? 1 : 0);
