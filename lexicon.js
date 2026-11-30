// Per-shop lexicon: menu, aliases, staff + shared word lists.
// The alias list is the main accent/dialect tolerance layer. Edit per shop; it should learn from corrections.

export const DEFAULT_SHOP = {
  id: 'demo-salon',
  name: 'Demo Salon (sample data)',
  staff: ['Priya', 'Arun', 'Meena'],
  services: {
    Haircut: { price: 300, aliases: ['hair cut', 'cutting', 'katting', 'haircuts'] },
    Shave: { price: 100, aliases: ['shaving', 'shav'] },
    'Beard Trim': { price: 100, aliases: ['beard', 'dadhi', 'trim', 'beard set'] },
    Facial: { price: 1000, aliases: ['face facial'] },
    Threading: { price: 50, aliases: ['thredding', 'thread', 'bhaunh', 'eyebrow', 'eyebrows'] },
    Bleach: { price: 400, aliases: ['blech'] },
    'Head Massage': { price: 200, aliases: ['champi', 'massage', 'oil massage'] },
    'Hair Colour': { price: 1200, aliases: ['hair color', 'colour', 'color', 'dye'] },
  },
};

const S = (...a) => new Set(a);
export const CASH_WORDS = S('cash', 'nagad', 'kaasu', 'panam');
export const ONLINE_WORDS = S('online', 'gpay', 'googlepay', 'google', 'phonepe', 'paytm', 'upi', 'scan', 'card');
export const HALF_WORDS = S('half', 'aadha', 'aadhi', 'ardha', 'adha');
export const TOTAL_WORDS = S('total', 'kul', 'motham', 'mottam');
export const QUERY_WORDS = S('kitna', 'kitni', 'kitne', 'much', 'many', 'evvalavu', 'eshtu', 'entha', 'enta');
export const EXPENSE_WORDS = S('kharida', 'kharcha', 'kharch', 'expense', 'bought', 'vaangi', 'vaangineen');
export const DUE_WORDS = S('udhaar', 'udhar', 'baaki', 'baki', 'due', 'kadan', 'appu');
export const CONFIRM_WORDS = S('haan', 'han', 'ha', 'sahi', 'theek', 'thik', 'ok', 'okay', 'yes', 'yeah', 'correct',
  'save', 'done', 'aamam', 'avunu', 'houdu', 'hou');
export const REJECT_WORDS = S('nahi', 'nahin', 'no', 'venda', 'vendam', 'kaadu', 'illa', 'galat', 'wrong', 'cancel');
export const FILLERS = S('ke', 'ka', 'ki', 'ko', 'for', 'price', 'rate', 'rupaye', 'rupees', 'rupee', 'roopai',
  'rupai', 'rupayi', 'rs', 'only', 'at', 'of', 'hai', 'tha', 'liya', 'li', 'hua', 'was');
export const STOP = new Set([
  ...FILLERS, ...CASH_WORDS, ...ONLINE_WORDS, ...HALF_WORDS, ...TOTAL_WORDS, ...QUERY_WORDS, ...EXPENSE_WORDS,
  ...DUE_WORDS, ...CONFIRM_WORDS, ...REJECT_WORDS,
  'aur', 'and', 'plus', 'with', 'also', 'ne', 'liye', 'se', 'me', 'mein', 'main', 'aaj', 'abhi', 'bhi', 'pay',
  'phone', 'pe', 'today', 'bill', 'customer', 'the', 'a', 'an', 'is', 'to', 'kiya', 'kar', 'likh', 'karo', 'diya',
]);

export const LANG_HINTS = {
  hi: ['sau', 'hazaar', 'ke', 'liye', 'aur', 'nahi', 'haan', 'kitna', 'aaj', 'ka', 'ki', 'hai', 'kar', 'dedh',
    'dhai', 'paanch', 'nagad', 'sahi', 'kitne', 'likh', 'udhaar', 'kharida', 'chhe', 'saade', 'aadha'],
  ta: ['oru', 'roopai', 'rupai', 'nooru', 'aayiram', 'munnuru', 'aamam', 'vendam', 'evvalavu', 'kaasu', 'panam',
    'irandu', 'moonu', 'irunooru'],
  te: ['avunu', 'veyyi', 'vanda', 'rendu', 'kaadu', 'entha', 'enta', 'dabbulu', 'okati'],
  kn: ['ondu', 'eradu', 'saavira', 'houdu', 'aivattu', 'eshtu', 'ippattu', 'nooru', 'mooru', 'hanna'],
};

export function detectLanguage(text) {
  const words = String(text).toLowerCase().split(/[^a-z]+/).filter(Boolean);
  const counts = {};
  for (const [lang, hints] of Object.entries(LANG_HINTS)) {
    const c = words.filter((w) => hints.includes(w)).length;
    if (c) counts[lang] = c;
  }
  const list = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
  return { primary: list[0] || 'en', list };
}

export function lev(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}
export const wordMatch = (a, b) => a === b || (b.length >= 6 && lev(a, b) <= 1);

export function matchServices(toks, shop) {
  const aliases = [];
  for (const [canon, def] of Object.entries(shop.services))
    for (const a of [canon.toLowerCase(), ...(def.aliases || [])]) aliases.push({ canon, words: a.toLowerCase().split(' ') });
  aliases.sort((x, y) => y.words.length - x.words.length);
  const mentions = [];
  const used = new Set();
  for (let i = 0; i < toks.length; i++) {
    if (used.has(i) || toks[i].t !== 'w') continue;
    for (const al of aliases) {
      const n = al.words.length;
      if (i + n > toks.length) continue;
      let ok = true;
      for (let k = 0; k < n; k++) {
        const tk = toks[i + k];
        if (tk.t !== 'w' || used.has(i + k) || !wordMatch(tk.s, al.words[k])) { ok = false; break; }
      }
      if (ok) {
        mentions.push({ start: i, end: i + n - 1, canon: al.canon, known: true });
        for (let k = 0; k < n; k++) used.add(i + k);
        break;
      }
    }
  }
  return { mentions, used };
}

export function matchStaff(toks, shop) {
  for (const t of toks) {
    if (t.t !== 'w') continue;
    for (const name of shop.staff) if (wordMatch(t.s, name.toLowerCase()) || (t.s.length >= 4 && lev(t.s, name.toLowerCase()) <= 1)) return name;
  }
  return null;
}
