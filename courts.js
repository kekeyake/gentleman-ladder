// 코트 예약 계산: DOM·네트워크 없는 순수 모듈. 명세 docs/dues-courts-spec.md 6장.
// 날짜는 "YYYY-MM-DD" 문자열, 시각은 "HH:00".
export const BOOKING_HEADER = ["계정", "예약번호", "이용일", "시작", "끝", "코트", "금액", "상태", "신청일"];

const dayNumber = (date) => Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) / 86400000;
const validDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

// 반환 규정: 우천 전액 / 클럽 사정 5일 전까지 전액, 4~1일 전 10% 공제(원 단위 버림),
// 당일 신청·당일 취소 전액, 미리 예약 후 당일 취소 10% 공제.
export function refundFor({ amount, play_date, canceled_on, applied_on, reason }) {
  if (reason !== "rain" && reason !== "club") return null;
  const full = { refund: amount, deduction: 0 };
  if (reason === "rain") return full;
  const days = dayNumber(play_date) - dayNumber(canceled_on);
  if (days >= 5) return full;
  if (days <= 0 && applied_on === play_date) return full;
  const deduction = Math.floor(amount * 0.1);
  return { refund: amount - deduction, deduction };
}

export function bookingPrompt(accounts) {
  const labels = accounts.filter((a) => !a.archived).map((a) => a.label);
  return [
    "첨부한 코트 예약 내역 캡처를 표로 정리해줘.",
    "",
    `클럽 명칭은 다음 중 하나만 써: ${labels.join(", ")}`,
    "캡처마다 맨 위에 클럽 명칭이 한 줄 적혀 있어. 그 이름을 계정 열에 써줘.",
    "",
    "머리줄을 포함해 탭으로 구분한 표로만 답해(설명 금지). 열 순서:",
    BOOKING_HEADER.join("\t"),
    "",
    "규칙:",
    "- 같은 예약의 이어지는 시간대(예: 20-21시, 21-22시)는 한 줄로 합쳐 시작 20, 끝 22로 써. 이어지지 않으면 줄을 나눠.",
    "- 시작·끝은 시(0~23) 숫자만, 코트는 번호만 써.",
    "- 금액은 숫자만 써(쉼표·원 빼기).",
    "- 상태는 결제완료, 예약취소 중 하나만 써.",
    "- 날짜(이용일, 신청일)는 YYYY-MM-DD로 써.",
    "- 학익배수지 외 장소의 예약은 빼.",
    "- 예: 클럽 명칭\t342296\t2026-12-31\t20\t22\t3\t2500\t결제완료\t2026-11-25",
  ].join("\n");
}

const hourOf = (s) => {
  const m = /^(\d{1,2})(?::00|시)?$/.exec(s);
  return m && +m[1] <= 24 ? `${m[1].padStart(2, "0")}:00` : null;
};

export function parseBookingTable(text, accounts) {
  const rows = [];
  const errors = [];
  const seen = new Set();
  const byLabel = new Map(accounts.filter((a) => !a.archived).map((a) => [a.label.trim(), a.id]));
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = i + 1;
    const t = raw.trim();
    if (!t || /^\|?[\s:|-]*-[\s:|-]*\|?$/.test(t)) return;
    let cells;
    if (raw.includes("\t")) cells = raw.split("\t");
    else if (t.includes("|")) cells = t.replace(/^\|/, "").replace(/\|$/, "").split("|");
    else cells = t.split(",");
    cells = cells.map((c) => c.trim());
    if (cells[0] === BOOKING_HEADER[0]) return;
    const fail = (reason) => errors.push({ line, text: t, reason });
    if (cells.length < BOOKING_HEADER.length) return fail("칸이 부족합니다");
    const [label, no, play_date, s, e, c, a, st, applied] = cells;
    const account_id = byLabel.get(label);
    if (!account_id) return fail(`모르는 계정입니다(${label})`);
    if (!validDate(play_date) || (applied && !validDate(applied))) return fail("날짜는 YYYY-MM-DD로 적어야 합니다");
    const starts_at = hourOf(s);
    const ends_at = hourOf(e);
    if (!starts_at || !ends_at || starts_at >= ends_at) return fail("시작·끝 시각이 올바르지 않습니다");
    const court = /^\d+$/.test(c) ? +c : 0;
    if (court < 1 || court > 20) return fail("코트는 1~20번이어야 합니다");
    const amount = /^\d+$/.test(a.replace(/,/g, "").replace(/원$/, "")) ? +a.replace(/,/g, "").replace(/원$/, "") : null;
    if (amount === null) return fail("금액은 숫자여야 합니다");
    const status = { 결제완료: "paid", 예약취소: "canceled" }[st];
    if (!status) return fail(`모르는 상태입니다(${st})`);
    if (no) {
      if (seen.has(no)) return fail("붙여넣은 표에 같은 예약번호가 있습니다");
      seen.add(no);
    }
    rows.push({ line, booking_no: no || null, account_id, play_date, starts_at, ends_at, court, amount, status, applied_on: applied || null });
  });
  return { rows, errors };
}

const COMPARE = ["account_id", "play_date", "starts_at", "ends_at", "court", "amount", "status", "applied_on"];
const norm = (key, value) => (key === "starts_at" || key === "ends_at" ? String(value ?? "").slice(0, 5) : value ?? null);

// 지급일·반환일·사유·환불액·메모는 비교하지 않는다(다시 붙여넣어도 지워지지 않게).
export function diffBookings(rows, existing) {
  const byNo = new Map(existing.filter((b) => b.booking_no).map((b) => [b.booking_no, b]));
  const result = { added: [], changed: [], same: 0 };
  for (const row of rows) {
    const before = row.booking_no ? byNo.get(row.booking_no) : null;
    if (!before) { result.added.push(row); continue; }
    const fields = COMPARE.filter((k) => norm(k, row[k]) !== norm(k, before[k]));
    if (fields.length) result.changed.push({ row, before, fields });
    else result.same += 1;
  }
  return result;
}

export function importPayload(diff, { today, reimburseNew }) {
  const inserts = diff.added.map(({ line, ...row }) => {
    const body = { ...row };
    if (row.status === "canceled") body.canceled_on = today;
    else if (reimburseNew) body.reimbursed_on = today;
    return body;
  });
  const updates = diff.changed.map(({ row, before, fields }) => {
    const body = Object.fromEntries(fields.map((k) => [k, row[k]]));
    if (fields.includes("status")) {
      if (row.status === "canceled") body.canceled_on = today;
      else Object.assign(body, { canceled_on: null, cancel_reason: null, refund_amount: null, returned_on: null });
    }
    return { id: before.id, body, updated_at: before.updated_at };
  });
  return { inserts, updates };
}

export function bookingFlag(b) {
  if (b.status === "canceled") {
    if (!b.cancel_reason) return "reason";
    if (b.refund_amount > 0 && !b.returned_on) return "return";
    return null;
  }
  return b.reimbursed_on ? null : "unpaid";
}

const totals = (list) => {
  const sent = list.filter((b) => b.reimbursed_on).reduce((n, b) => n + b.amount, 0);
  const canceled = list.filter((b) => b.status === "canceled");
  const refunds = canceled.reduce((n, b) => n + (b.refund_amount || 0), 0);
  const returned = canceled.filter((b) => b.returned_on).reduce((n, b) => n + (b.refund_amount || 0), 0);
  return { sent, refunds, returned, toReturn: refunds - returned, clubCost: sent - refunds };
};

export function monthSummary(bookings, month, accounts) {
  const list = bookings.filter((b) => b.play_date.slice(0, 7) === month);
  const byAccount = accounts
    .map((a) => ({ account_id: a.id, label: a.label, list: list.filter((b) => b.account_id === a.id) }))
    .filter((a) => a.list.length)
    .map(({ list: mine, ...rest }) => ({ ...rest, ...totals(mine) }));
  return { ...totals(list), byAccount };
}
