// "Business Brain" v0: a local ledger. Swap storage for IndexedDB/SQLite/server later.
const KEY = 'bigvoice.ledger';

export function createLedger(storage = globalThis.localStorage) {
  let mem = [];
  const read = () => {
    try { return storage ? JSON.parse(storage.getItem(KEY) || '[]') : mem; } catch { return mem; }
  };
  const write = (arr) => {
    mem = arr;
    try { if (storage) storage.setItem(KEY, JSON.stringify(arr)); } catch { /* private mode: stay in memory */ }
  };
  const dayOf = (iso) => new Date(iso).toLocaleDateString('en-CA');
  const api = {
    all: () => read(),
    add(tx) { const a = read(); a.push(tx); write(a); return tx; },
    clear() { write([]); },
    today() { const d = new Date().toLocaleDateString('en-CA'); return read().filter((t) => dayOf(t.timestamp) === d); },
    summary(staff = null) {
      let txs = api.today().filter((t) => t.type === 'sale');
      if (staff) txs = txs.filter((t) => t.staff_name === staff);
      const sum = (f) => txs.reduce((s, t) => s + (f(t) || 0), 0);
      const byStaff = {};
      for (const t of txs) byStaff[t.staff_name || '—'] = (byStaff[t.staff_name || '—'] || 0) + t.total;
      const byService = {};
      for (const t of txs) for (const i of t.items) byService[i.service] = (byService[i.service] || 0) + i.line_total;
      const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1])[0] || null;
      return {
        total: sum((t) => t.total), cash: sum((t) => t.payment?.cash_amount), online: sum((t) => t.payment?.online_amount),
        count: txs.length, byStaff, topService: top(byService), topStaff: top(byStaff),
      };
    },
    answer(q) {
      const s = api.summary(q.staff);
      const value = { total: s.total, cash: s.cash, online: s.online, count: s.count }[q.metric];
      return { value, staff: q.staff, metric: q.metric, empty: s.count === 0 };
    },
  };
  return api;
}
