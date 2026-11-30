// Spoken/written replies. hi = Hinglish (Roman). en = English.
// ta / te / kn are NOT written yet: they fall back to English until a native speaker supplies reviewed phrases.
// Rule: short, warm, plain. Never "error" / "invalid". Never blame the user.

export const TTS_LANG = { hi: 'hi-IN', en: 'en-IN', ta: 'ta-IN', te: 'te-IN', kn: 'kn-IN' };

export const spoken = (n, large = false) => {
  const s = String(Math.round(n));
  return large ? s.split('').join(' ') : s;
};

const payLabel = (lang, p, large) => {
  if (!p) return '';
  if (p.mode === 'cash') return lang === 'hi' ? 'Cash' : 'Cash';
  if (p.mode === 'online') return 'Online';
  return lang === 'hi'
    ? `Cash ${spoken(p.cash_amount, large)}, online ${spoken(p.online_amount, large)}`
    : `Cash ${spoken(p.cash_amount, large)}, online ${spoken(p.online_amount, large)}`;
};

const lines = (d, large) =>
  d.items.map((i) => `${i.qty > 1 ? i.qty + ' ' : ''}${i.service} ${spoken(i.line_total, large)}`).join(', ');

const R = {
  en: {
    saved: (t) => `Saved. Today's total is ₹${t}.`,
    askPayment: () => 'Was it cash or online?',
    askPrice: (s) => `What price should I put for ${s}?`,
    askUnclearPrice: (s) => `I didn't catch the amount for ${s}. How much was it?`,
    askSplit: () => 'How much was cash and how much online?',
    askTotal: (a, b) => `The services add up to ${a}, but you said ${b}. What is the right total?`,
    askAmount: () => 'How much was it?',
    unclear: () => "I couldn't hear that clearly. Please say it again, or type it.",
    retryTyping: () => 'Let us try typing it. You can also tap an amount below.',
    discarded: () => 'Okay, removed. Please say it again.',
    again: () => 'Please say yes to save, or tell me what to change.',
    readbackSale: (d, large) => `${d.customer?.name ? 'For ' + d.customer.name + ': ' : ''}${lines(d, large)}. Total ${spoken(d.total, large)}. ${payLabel('en', d.payment, large)}. Is that right?`,
    readbackExpense: (d) => `Expense: ${d.note || 'item'} ${spoken(d.total)}. Is that right?`,
    readbackDue: (d) => `${d.customer?.name || 'Customer'} owes ${spoken(d.total)}. Is that right?`,
    answer: ({ metric, value, staff, empty }) => {
      if (empty) return 'Nothing recorded yet today.';
      if (staff) return `${staff} has done ₹${value} today.`;
      return { total: `Today's total is ₹${value}.`, cash: `Cash today is ₹${value}.`, online: `Online today is ₹${value}.`, count: `${value} bills today.` }[metric];
    },
  },
  hi: {
    saved: (t) => `Likh diya. Aaj ka total ₹${t}.`,
    askPayment: () => 'Payment cash tha ya online?',
    askPrice: (s) => `${s} ka price kitna rakhoon?`,
    askUnclearPrice: (s) => `${s} ka amount saaf nahi suna. Kitna tha?`,
    askSplit: () => 'Cash kitna aur online kitna?',
    askTotal: (a, b) => `Services ka total ${a} ban raha hai, aapne ${b} bola. Sahi total kya hai?`,
    askAmount: () => 'Kitna tha?',
    unclear: () => 'Awaaz saaf nahi aayi. Dobara bolo, ya type kar do.',
    retryTyping: () => 'Chalo type kar dete hain. Neeche se amount bhi chun sakte ho.',
    discarded: () => 'Theek hai, hata diya. Dobara bolo.',
    again: () => 'Save karne ke liye haan bolo, ya bolo kya badalna hai.',
    readbackSale: (d, large) => `${d.customer?.name ? d.customer.name + ' ke liye ' : ''}${lines(d, large)}. Total ${spoken(d.total, large)}. ${payLabel('hi', d.payment, large)}. Sahi hai?`,
    readbackExpense: (d) => `Kharcha: ${d.note || 'item'} ${spoken(d.total)}. Sahi hai?`,
    readbackDue: (d) => `${d.customer?.name || 'Customer'} ka udhaar ${spoken(d.total)}. Sahi hai?`,
    answer: ({ metric, value, staff, empty }) => {
      if (empty) return 'Aaj abhi tak kuch likha nahi hai.';
      if (staff) return `${staff} ne aaj ₹${value} kiya.`;
      return { total: `Aaj ka total ₹${value}.`, cash: `Aaj cash ₹${value} aaya.`, online: `Aaj online ₹${value} aaya.`, count: `Aaj ${value} bill bane.` }[metric];
    },
  },
};

export function t(lang, key, ...args) {
  const L = R[lang] && R[lang][key] ? R[lang] : R.en;
  return L[key](...args);
}
