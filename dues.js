// 회비 계산: DOM·네트워크 없는 순수 모듈. 명세 docs/dues-courts-spec.md 5장.
// 월은 "YYYY-MM", 분기는 "YYYY-Qn". 날짜는 문자열로만 다룬다(Date 시간대 함정 피함).
export const DUES_START = "2026-11";
export const DUES_RATES = [{ from: "2026-11", monthly: 20000 }];

const index = (month) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;
const fromIndex = (i) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
const range = (from, to) => {
  const months = [];
  for (let i = index(from); i <= index(to); i += 1) months.push(fromIndex(i));
  return months;
};

export const monthOf = (date) => date.slice(0, 7);

export function quarterMonths(quarter) {
  const first = (Number(quarter.slice(6)) - 1) * 3;
  const year = quarter.slice(0, 4);
  return [0, 1, 2].map((i) => `${year}-${String(first + i + 1).padStart(2, "0")}`);
}

export const quarterOf = (month) => `${month.slice(0, 4)}-Q${Math.floor((Number(month.slice(5, 7)) - 1) / 3) + 1}`;

export function shiftQuarter(quarter, delta) {
  const n = Number(quarter.slice(0, 4)) * 4 + Number(quarter.slice(6)) - 1 + delta;
  return `${Math.floor(n / 4)}-Q${(n % 4) + 1}`;
}

export function rateFor(month, rates = DUES_RATES) {
  let monthly = 0;
  for (const rate of rates) if (rate.from <= month) monthly = rate.monthly;
  return monthly;
}

const sumRates = (months, rates) => months.reduce((sum, month) => sum + rateFor(month, rates), 0);

export function duesRows({ members, payments, players, quarter, rates = DUES_RATES }) {
  const byId = new Map(players.map((p) => [p.id, p]));
  const [qFirst, , qLast] = quarterMonths(quarter).map((m) => index(m));
  const rows = [];
  for (const member of members) {
    const player = byId.get(member.player_id);
    if (!player || player.kind === "guest") continue;
    const start = Math.max(index(monthOf(member.dues_from)), index(DUES_START));
    const end = member.dues_until ? index(monthOf(member.dues_until)) : Infinity;
    const mine = payments.filter((p) => p.player_id === member.player_id);
    const paidSet = new Set(mine.flatMap((p) => range(monthOf(p.from_month), monthOf(p.to_month))));
    const dueMonths = [];
    for (let i = Math.max(start, qFirst); i <= Math.min(end, qLast); i += 1) dueMonths.push(fromIndex(i));
    const carriedMonths = [];
    for (let i = start; i <= Math.min(end, qFirst - 1); i += 1) if (!paidSet.has(fromIndex(i))) carriedMonths.push(fromIndex(i));
    if (!dueMonths.length && !carriedMonths.length) continue;
    const paidMonths = dueMonths.filter((m) => paidSet.has(m));
    const unpaidMonths = dueMonths.filter((m) => !paidSet.has(m));
    const unpaidAmount = sumRates([...carriedMonths, ...unpaidMonths], rates);
    if (player.archived && unpaidAmount <= 0) continue;
    const lastPaidOn = mine.reduce((last, p) => (p.paid_on > last ? p.paid_on : last), "") || null;
    rows.push({ player_id: member.player_id, nickname: player.nickname, dueMonths, paidMonths, unpaidMonths, carriedMonths, unpaidAmount, lastPaidOn });
  }
  return rows.sort((a, b) => b.unpaidAmount - a.unpaidAmount || a.nickname.localeCompare(b.nickname, "ko"));
}

export function quarterSummary(rows, rates = DUES_RATES) {
  return {
    paidCount: rows.filter((r) => r.unpaidAmount === 0).length,
    total: rows.length,
    received: rows.reduce((sum, r) => sum + sumRates(r.paidMonths, rates), 0),
    remaining: rows.reduce((sum, r) => sum + r.unpaidAmount, 0),
  };
}

// 이월+미납 달 중 가장 이른 연속 구간. 없으면 null.
export function suggestPayment(row, rates = DUES_RATES) {
  const months = [...row.carriedMonths, ...row.unpaidMonths].sort();
  if (!months.length) return null;
  let end = 0;
  while (end + 1 < months.length && index(months[end + 1]) === index(months[end]) + 1) end += 1;
  const run = months.slice(0, end + 1);
  return { from_month: `${run[0]}-01`, to_month: `${run[end]}-01`, amount: sumRates(run, rates) };
}

export function paymentMismatch(payment, rates = DUES_RATES) {
  return payment.amount !== sumRates(range(monthOf(payment.from_month), monthOf(payment.to_month)), rates);
}
