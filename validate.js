// Validation + arithmetic. All money maths lives here (code), never in the LLM.

export function finalize(d) {
  if (d.type === 'sale') {
    d.items_sum = d.items.length && d.items.every((i) => i.line_total != null)
      ? d.items.reduce((s, i) => s + i.line_total, 0) : null;
    d.total = d.total_override != null ? d.total_override : d.items_sum;
    d.adjustment = d.total_override != null && d.items_sum != null ? d.total_override - d.items_sum : 0;
  }
  const p = d.payment;
  if (p && d.total != null) {
    if (p.mode === 'cash') { p.cash_amount = d.total; p.online_amount = 0; }
    else if (p.mode === 'online') { p.cash_amount = 0; p.online_amount = d.total; }
    else if (p.mode === 'cash+online') {
      if (p.half) { p.cash_amount = Math.round(d.total / 2); p.online_amount = d.total - p.cash_amount; p.half = false; }
      else if (p.cash_amount != null && p.online_amount == null) p.online_amount = d.total - p.cash_amount;
      else if (p.online_amount != null && p.cash_amount == null) p.cash_amount = d.total - p.online_amount;
    }
  }
  return d;
}

export function validate(d) {
  const issues = [];
  const add = (code, extra = {}, blocking = true) => issues.push({ code, blocking, ...extra });
  if (d.type === 'sale') {
    if (!d.items.length) add('NO_ITEMS');
    d.items.forEach((it, idx) => {
      if (it.line_total == null) add('MISSING_PRICE', { idx, service: it.service, unclear: !!it.unclear });
      else if (it.price_source === 'menu') add('MENU_PRICE', { idx, service: it.service }, false);
      if (!it.known) add('NEW_SERVICE', { idx, service: it.service }, false);
    });
    if (d.items_sum != null && d.stated_total != null && d.total_override == null && d.stated_total !== d.items_sum)
      add('TOTAL_MISMATCH', { sum: d.items_sum, stated: d.stated_total });
    if (!d.payment) add('MISSING_PAYMENT');
    else if (d.payment.mode === 'cash+online' && d.total != null) {
      const { cash_amount: c, online_amount: o } = d.payment;
      if (c == null && o == null) add('SPLIT_AMOUNTS_MISSING');
      else if (c + o !== d.total) add('SPLIT_MISMATCH', { cash: c, online: o, total: d.total });
    }
  } else if (d.total == null) {
    add('MISSING_AMOUNT');
  }
  if (d.total != null && d.total > 20000) add('LARGE_TOTAL', {}, false);
  const blocking = issues.some((i) => i.blocking);
  return { issues, status: blocking ? 'needs_review' : 'ready' };
}
