// 코트 예약 계산: DOM·네트워크 없는 순수 모듈. 명세 docs/dues-courts-spec.md.
// 날짜는 "YYYY-MM-DD" 문자열, 시각은 "HH:00".
export const BOOKING_HEADER = ["예약자", "계정", "예약번호", "이용일", "시작", "끝", "코트", "금액", "상태", "신청일"];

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

// 예약자 이름 비교는 공백(중간 포함)을 모두 무시한다.
const nameKey = (s) => String(s ?? "").replace(/\s+/g, "");

// 클럽 돈이 나가지 않는 계정(club_expense=false). 다른 계정이 예약해 줄 뿐 우리 모임이 쓰는 코트이므로
// 돈 계산·캡처 등록에서만 빼고, 코트 판과 회원 달력에는 보인다.
export const isClubExpense = (account) => account?.club_expense !== false;

export function bookingPrompt(accounts) {
  const active = accounts.filter((a) => !a.archived && isClubExpense(a));
  const pairs = active.filter((a) => nameKey(a.holder_name)).map((a) => `${a.holder_name.trim()} → ${a.label}`);
  return [
    "첨부한 코트 예약 내역 캡처를 표로 정리해줘.",
    "",
    "예약자 이름 → 클럽 명칭 대응표:",
    ...pairs,
    "",
    `클럽 명칭은 다음 중 하나만 써: ${active.map((a) => a.label).join(", ")}`,
    "",
    "머리줄을 포함해 실제 탭으로 구분한 표를 코드 블록 하나로만 답해(설명 금지). 열 순서:",
    BOOKING_HEADER.join("\t"),
    "",
    "규칙:",
    "- 캡처에 보이는 예약자 본명을 예약자 칸에 그대로 적고, 계정 칸에는 대응표의 클럽 명칭을 적어라. 대응표에 없는 이름이면 계정 칸을 비워라.",
    "- 같은 예약의 이어지는 시간대(예: 20-21시, 21-22시)는 한 줄로 합쳐 시작 20, 끝 22로 써. 이어지지 않으면 줄을 나눠.",
    "- 시작·끝은 시(0~23) 숫자만, 코트는 번호만 써.",
    "- 금액은 숫자만 써(쉼표·원 빼기).",
    "- 상태는 결제완료, 예약취소 중 하나만 써.",
    "- 날짜(이용일, 신청일)는 YYYY-MM-DD로 써.",
    "- 학익배수지 외 장소의 예약은 빼.",
    "- 예: 예약자 이름\t클럽 명칭\t342296\t2026-12-31\t20\t22\t3\t2500\t결제완료\t2026-11-25",
  ].join("\n");
}

const hourOf = (s) => {
  const m = /^(\d{1,2})(?::00|시)?$/.exec(s);
  return m && +m[1] <= 24 ? `${m[1].padStart(2, "0")}:00` : null;
};

// 채팅 화면에서 복사하면 탭이 공백으로 바뀌므로, 공백으로만 나뉜 줄은 날짜·숫자·상태의 순서로 칸을 찾는다.
// 순서가 맞지 않으면 null(칸 부족 오류). 빈 칸이 사라져 있으므로 앞의 예약자·계정은 등록된 이름과 견줘 나눈다.
const DATE_LIKE = String.raw`\d+[-./]\d+(?:[-./]\d+)?`;
const SPACED_ROW = new RegExp(String.raw`^(.+?)\s+(?:(\d{4,})\s+)?(${DATE_LIKE})\s+(\d\S*)\s+(\d\S*)\s+(\d\S*)\s+(\d\S*)\s+([^\s\d]\S*)(?:\s+(${DATE_LIKE}))?$`);

function spacedCells(t, byLabel, byHolder) {
  const m = SPACED_ROW.exec(t);
  if (!m) return null;
  const [, head, no = "", ...rest] = m;
  const applied = rest.pop() ?? "";
  const names = () => {
    if (byHolder.has(nameKey(head))) return [head, ""];
    if (byLabel.has(head)) return ["", head];
    const label = [...byLabel.keys()].filter((l) => l && head.endsWith(` ${l}`)).sort((a, b) => b.length - a.length)[0];
    if (label) return [head.slice(0, -label.length).trim(), label];
    const [holder, ...others] = head.split(/\s+/);
    return [holder, others.join(" ")];
  };
  return [...names(), no, ...rest, applied];
}

export function parseBookingTable(text, accounts) {
  const rows = [];
  const errors = [];
  const seen = new Set();
  const active = accounts.filter((a) => !a.archived);
  const byLabel = new Map(active.map((a) => [a.label.trim(), a]));
  const byHolder = new Map();
  for (const a of active) if (nameKey(a.holder_name)) byHolder.set(nameKey(a.holder_name), [...(byHolder.get(nameKey(a.holder_name)) ?? []), a]);
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = i + 1;
    const t = raw.trim();
    if (!t || t.startsWith("```") || /^\|?[\s:|-]*-[\s:|-]*\|?$/.test(t)) return;
    let cells;
    if (raw.includes("\t")) cells = raw.split("\t");
    else if (t.includes("|")) cells = t.replace(/^\|/, "").replace(/\|$/, "").split("|");
    else {
      if (t.split(/\s+/)[0] === BOOKING_HEADER[0]) return;
      cells = t.split(",");
      if (cells.length < BOOKING_HEADER.length) cells = spacedCells(t, byLabel, byHolder) ?? cells;
    }
    cells = cells.map((c) => c.trim());
    if (cells[0] === BOOKING_HEADER[0]) return;
    const fail = (reason) => errors.push({ line, text: t, reason });
    if (cells.length < BOOKING_HEADER.length) return fail("칸이 부족합니다");
    const [holder, label, no, play_date, s, e, c, a, st, applied] = cells;
    // 예약자 이름이 있으면 그 이름으로 계정을 정하고 AI가 적은 계정은 확인용으로만 본다.
    // 예약자 칸이 비면 계정 칸을 쓰되, 예약자 이름(holder_name)이 없는 계정에만 허용한다.
    let account_id;
    if (holder) {
      const owners = byHolder.get(nameKey(holder)) ?? [];
      if (!owners.length) return fail(`대응표에 없는 예약자입니다(${holder})`);
      if (owners.length > 1) return fail(`예약자 이름이 같은 계정이 둘 이상입니다(${owners.map((o) => o.label).join(", ")})`);
      if (label && label !== owners[0].label.trim()) return fail(`예약자 불일치(${label} ↔ 예약자 계정 ${owners[0].label})`);
      account_id = owners[0].id;
    } else {
      const account = byLabel.get(label);
      if (!account) return fail(label ? `모르는 계정입니다(${label})` : "예약자와 계정이 모두 비었습니다");
      if (nameKey(account.holder_name)) return fail(`예약자 이름이 없습니다(${account.label}: 예약자 확인 계정)`);
      account_id = account.id;
    }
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
    rows.push({ line, holder, booking_no: no || null, account_id, play_date, starts_at, ends_at, court, amount, status, applied_on: applied || null });
  });
  return { rows, errors };
}

const COMPARE = ["account_id", "play_date", "starts_at", "ends_at", "court", "amount", "status", "applied_on"];
const norm = (key, value) => (key === "starts_at" || key === "ends_at" ? String(value ?? "").slice(0, 5) : value ?? null);

// 지급일·반환일·사유·환불액·메모는 비교하지 않는다(다시 붙여넣어도 지워지지 않게).
// 취소된 예약은 캡처에 금액이 0원으로 나올 수 있어, 취소 줄이 0원이면 이미 등록된 금액을 유지한다(환불액이 0원이 되지 않게).
export function diffBookings(rows, existing) {
  const byNo = new Map(existing.filter((b) => b.booking_no).map((b) => [b.booking_no, b]));
  const result = { added: [], changed: [], same: 0 };
  for (const pasted of rows) {
    const before = pasted.booking_no ? byNo.get(pasted.booking_no) : null;
    if (!before) { result.added.push(pasted); continue; }
    const row = pasted.status === "canceled" && pasted.amount === 0 ? { ...pasted, amount: before.amount } : pasted;
    const fields = COMPARE.filter((k) => norm(k, row[k]) !== norm(k, before[k]));
    if (fields.length) result.changed.push({ row, before, fields });
    else result.same += 1;
  }
  return result;
}

export function importPayload(diff, { today, reimburseNew, accounts = [] }) {
  const free = new Set(accounts.filter((a) => !isClubExpense(a)).map((a) => a.id));
  const inserts = diff.added.map(({ line, holder, ...row }) => {
    const body = { ...row };
    if (row.status === "canceled") body.canceled_on = today;
    else if (reimburseNew && !free.has(row.account_id)) body.reimbursed_on = today;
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

const inMonth = (b, month) => b.play_date.slice(0, 7) === month;

// 클럽 비용 아님 계정의 예약은 합계에서 모두 뺀다. 계정별 count·amount는 취소를 뺀 건수와 대관료 합이다.
export function monthSummary(bookings, month, accounts) {
  const free = new Set(accounts.filter((a) => !isClubExpense(a)).map((a) => a.id));
  const list = bookings.filter((b) => inMonth(b, month) && !free.has(b.account_id));
  const byAccount = accounts
    .filter(isClubExpense)
    .map((a) => ({ account_id: a.id, label: a.label, list: list.filter((b) => b.account_id === a.id) }))
    .filter((a) => a.list.length)
    .map(({ list: mine, ...rest }) => {
      const live = mine.filter((b) => b.status !== "canceled");
      return { ...rest, count: live.length, amount: live.reduce((n, b) => n + b.amount, 0), ...totals(mine) };
    });
  return { ...totals(list), byAccount };
}

// ───────── 날짜 × 코트 판 ─────────
export const EXTRA_COURT = 5; // 그 달 예약이 없어도 열을 보이는 코트(클럽 비용 아님 예약을 화면에서 넣는 자리)
const hhmm = (t) => String(t ?? "").slice(0, 5);

// 그 달에 가장 많은 시간대. 같으면 빠른 시작, 그다음 긴 쪽.
export function usualTime(bookings) {
  const counts = new Map();
  for (const b of bookings) {
    const key = `${hhmm(b.starts_at)}|${hhmm(b.ends_at)}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const best = [...counts].sort(([ka, na], [kb, nb]) => nb - na || ka.localeCompare(kb) || 0)[0];
  if (!best) return null;
  const [starts_at, ends_at] = best[0].split("|");
  return { starts_at, ends_at };
}

export function courtBoard(bookings, month) {
  const list = bookings.filter((b) => inMonth(b, month));
  const courts = [...new Set([EXTRA_COURT, ...list.map((b) => b.court)])].sort((a, b) => a - b);
  const dates = [...new Set(list.map((b) => b.play_date))].sort();
  const days = dates.map((date) => ({
    date,
    cells: courts.map((court) => list.filter((b) => b.play_date === date && b.court === court)
      .sort((a, b) => hhmm(a.starts_at).localeCompare(hhmm(b.starts_at)))),
  }));
  return { days, courts, usual: usualTime(list) };
}

// 계정 색: 클럽 비용 계정을 sort_order 순(보관 포함, 그래야 보관해도 색이 안 바뀜)으로 4색에 돌려 쓴다.
export function accountTones(accounts) {
  const tones = new Map();
  accounts.filter(isClubExpense).sort((a, b) => a.sort_order - b.sort_order).forEach((a, i) => tones.set(a.id, `c${i % 4}`));
  for (const a of accounts) if (!isClubExpense(a)) tones.set(a.id, "free");
  return tones;
}

// 판 위 "할 일": 사유 선택 / 반환 받음 / 보냄이 필요한 예약(클럽 비용 아님 계정 제외).
export function courtTodos(bookings, month, accounts) {
  const free = new Set(accounts.filter((a) => !isClubExpense(a)).map((a) => a.id));
  return bookings.filter((b) => inMonth(b, month) && !free.has(b.account_id))
    .map((booking) => ({ booking, flag: bookingFlag(booking) }))
    .filter((t) => t.flag)
    .sort((a, b) => a.booking.play_date.localeCompare(b.booking.play_date) || a.booking.court - b.booking.court);
}

// 빈 칸 → 클럽 비용 아님 예약(캡처 없이 화면에서만 넣는다). 시간은 그 달 평소 시간, 금액 0, 지급일 없음.
export function freeBookingPayload({ account_id, play_date, court, usual }) {
  return {
    account_id, play_date, court, starts_at: usual?.starts_at ?? "20:00", ends_at: usual?.ends_at ?? "22:00",
    amount: 0, status: "paid", booking_no: null, applied_on: null, reimbursed_on: null, note: "",
  };
}

// ───────── 회원 달력의 예약된 코트 ─────────
// 공개 함수가 준 줄(날짜·시간·코트)을 날짜별로, 같은 시간대끼리 코트를 묶는다: [{date, slots: [{starts_at, ends_at, courts}]}]
export function publicCourtDays(rows, month) {
  const days = new Map();
  for (const row of rows.filter((b) => inMonth(b, month))) {
    if (!days.has(row.play_date)) days.set(row.play_date, new Map());
    const slots = days.get(row.play_date);
    const key = `${hhmm(row.starts_at)}|${hhmm(row.ends_at)}`;
    if (!slots.has(key)) slots.set(key, new Set());
    slots.get(key).add(row.court);
  }
  return [...days].sort(([a], [b]) => a.localeCompare(b)).map(([date, slots]) => ({
    date,
    slots: [...slots].sort(([a], [b]) => a.localeCompare(b)).map(([key, courts]) => {
      const [starts_at, ends_at] = key.split("|");
      return { starts_at, ends_at, courts: [...courts].sort((a, b) => a - b) };
    }),
  }));
}

// ── 모임 폼의 코트 선택(모임의 courts는 이름 문자열 배열) ──
export const MEETING_COURTS = [3, 4, 5];
export const courtName = (number) => `${number}코트`;

// "3코트"·"3번"·"3"처럼 3·4·5번으로 읽히면 그 번호, 아니면 null.
const courtNumber = (name) => {
  const number = Number(/^\s*(\d+)\s*(?:번\s*코트|번|코트)?\s*$/.exec(name)?.[1]);
  return MEETING_COURTS.includes(number) ? number : null;
};

// 저장된 이름을 체크박스(번호별 저장값)와 "다른 코트"로 나눈다. 저장된 표기는 그대로 값으로 쓴다.
export function splitCourts(names) {
  const boxes = MEETING_COURTS.map((number) => {
    const saved = names.find((name) => courtNumber(name) === number);
    return { number, value: saved ?? courtName(number), checked: saved !== undefined };
  });
  const used = new Set(boxes.filter((box) => box.checked).map((box) => box.value));
  return { boxes, others: names.filter((name) => !used.has(name)) };
}

// 체크한 이름과 직접 쓴 이름을 합친다. previous에 있던 이름은 그 순서를 지켜, 안 바꾸고 저장하면 배열이 그대로다.
export function joinCourts(checked, otherText = "", previous = []) {
  const chosen = new Set([...checked, ...otherText.split(",").map((name) => name.trim()).filter(Boolean)]);
  return [...new Set([...previous.filter((name) => chosen.has(name)), ...chosen])];
}

// 그 날짜에 취소되지 않은 예약이 있는 코트 이름(번호순, 중복 제거).
export function bookedCourtNames(bookings, date) {
  const numbers = bookings.filter((b) => b.play_date === date && b.status === "paid").map((b) => b.court);
  return [...new Set(numbers)].sort((a, b) => a - b).map(courtName);
}
