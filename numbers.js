// Rule-based spoken-number normalizer (Roman-script transcripts).
// Covers English + Hindi/Marathi/Bengali/Tamil/Telugu/Kannada number words in common shop usage.
// Arithmetic happens HERE, never in the LLM.

const UNIT = {
  // English
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70,
  eighty: 80, ninety: 90,
  // Hindi / Marathi / Bengali (Roman)
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, chhah: 6, chheh: 6,
  saat: 7, aath: 8, nau: 9, das: 10, gyarah: 11, barah: 12, terah: 13, chaudah: 14, pandrah: 15,
  solah: 16, satrah: 17, atharah: 18, unnis: 19, bees: 20, pachchis: 25, pachees: 25, tees: 30,
  chalis: 40, pachaas: 50, sattar: 70, assi: 80, nabbe: 90, dui: 2, tin: 3, chhoy: 6, noy: 9, dosh: 10,
  // Tamil
  oru: 1, onnu: 1, rendu: 2, irandu: 2, moonu: 3, munnu: 3, naalu: 4, anju: 5, aindhu: 5, aaru: 6,
  ezhu: 7, ettu: 8, onbadhu: 9, pathu: 10, irupadhu: 20, muppadhu: 30, naarpadhu: 40, ambadhu: 50, aimbadhu: 50,
  // Telugu
  okati: 1, moodu: 3, naalugu: 4, aidu: 5, edu: 7, enimidi: 8, tommidi: 9, padi: 10,
  iravai: 20, muppai: 30, nalabhai: 40, yabhai: 50,
  // Kannada
  ondu: 1, eradu: 2, mooru: 3, naalku: 4, elu: 7, entu: 8, ombattu: 9, hattu: 10,
  ippattu: 20, muvattu: 30, nalavattu: 40, aivattu: 50,
};
const MULT = {
  sau: 100, sou: 100, hundred: 100, nooru: 100, noru: 100, vanda: 100, shambhar: 100, sho: 100,
  hazaar: 1000, hazar: 1000, hajar: 1000, thousand: 1000, aayiram: 1000, ayiram: 1000,
  veyyi: 1000, saavira: 1000, savira: 1000,
  lakh: 100000, lac: 100000, lakhs: 100000, crore: 10000000,
};
const FRAC = { dedh: 1.5, derh: 1.5, dhai: 2.5, dhaai: 2.5, adhai: 2.5 };
const SAADE = new Set(['saade', 'sade', 'saadhe']);
const COMPOUND = { munnuru: 300, munnooru: 300, irunooru: 200, naanooru: 400, naanuru: 400, ainnooru: 500 };

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

function kind(w) {
  if (/^\d+(\.\d+)?$/.test(w)) return { k: 'num', v: parseFloat(w) };
  const m = /^(\d+(?:\.\d+)?)k$/.exec(w);
  if (m) return { k: 'num', v: parseFloat(m[1]) * 1000 };
  if (has(UNIT, w)) return { k: 'num', v: UNIT[w] };
  if (has(COMPOUND, w)) return { k: 'num', v: COMPOUND[w] };
  if (has(FRAC, w)) return { k: 'num', v: FRAC[w] };
  if (has(MULT, w)) return { k: 'mult', v: MULT[w] };
  if (SAADE.has(w)) return { k: 'saade' };
  return null;
}

export function tokenize(text) {
  let s = String(text).toLowerCase();
  s = s.replace(/\[[^\]]*\]|…|\.{2,}/g, ' ? ');          // [noise] / … = inaudible gap
  s = s.replace(/(\d),(\d)/g, '$1$2').replace(/₹/g, ' ').replace(/\/-/g, ' ');
  s = s.replace(/[,;:!"“”()]/g, ' ').replace(/\?(?!\s|$)/g, ' ? ').replace(/\.(?!\d)/g, ' ');
  s = s.replace(/(\d)([a-z]{2,})/g, '$1 $2');            // "500rs" -> "500 rs"
  return s.split(/\s+/).filter(Boolean);
}

function feed(run, k) {
  if (k.k === 'num') {
    run.cur += run.saade ? k.v + 0.5 : k.v;
    run.saade = false;
  } else if (k.k === 'saade') {
    run.saade = true;
  } else if (k.k === 'mult') {
    if (k.v >= 1000) { run.total += (run.cur || 1) * k.v; run.cur = 0; }
    else run.cur = (run.cur || 1) * k.v;
  }
}

// -> [{t:'w', s}, {t:'n', v, raw, uncertain}, {t:'gap'}]
export function parseNumbers(text) {
  const out = [];
  let run = null;
  let gap = false;
  const flush = () => {
    if (!run) return;
    out.push({ t: 'n', v: run.total + run.cur, raw: run.raw.join(' '), uncertain: run.uncertain });
    run = null;
  };
  for (const w of tokenize(text)) {
    if (w === '?') { flush(); out.push({ t: 'gap' }); gap = true; continue; }
    const k = kind(w);
    if (!k) { flush(); out.push({ t: 'w', s: w }); continue; }
    if (!run) { run = { total: 0, cur: 0, raw: [], saade: false, uncertain: gap }; gap = false; }
    run.raw.push(w);
    feed(run, k);
  }
  flush();
  return out;
}

export const normalizedText = (toks) =>
  toks.filter((t) => t.t !== 'gap').map((t) => (t.t === 'n' ? String(t.v) : t.s)).join(' ');
