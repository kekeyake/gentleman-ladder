import test from "node:test";
import assert from "node:assert/strict";
import {
  refundFor, BOOKING_HEADER, bookingPrompt, parseBookingTable, diffBookings, importPayload, bookingFlag, monthSummary,
} from "../courts.js";

const accounts = [
  { id: "acc-a", label: "클럽A", holder_name: "홍길동", archived: false },
  { id: "acc-b", label: "클럽B", holder_name: "김철수", archived: false },
  { id: "acc-t", label: "팀클럽", holder_name: null, archived: false },
  { id: "acc-x", label: "클럽X", holder_name: "이영희", archived: true },
];

test("환불 계산", () => {
  const r = (reason, canceled_on, applied_on = "2026-11-25", amount = 2500) =>
    refundFor({ amount, play_date: "2026-12-24", canceled_on, applied_on, reason });
  assert.deepEqual(r("rain", "2026-12-23"), { refund: 2500, deduction: 0 });
  assert.deepEqual(r("club", "2026-12-19"), { refund: 2500, deduction: 0 });
  assert.deepEqual(r("club", "2026-12-20"), { refund: 2250, deduction: 250 });
  assert.deepEqual(r("club", "2026-12-23"), { refund: 2250, deduction: 250 });
  assert.deepEqual(r("club", "2026-12-24", "2026-12-24"), { refund: 2500, deduction: 0 });
  assert.deepEqual(r("club", "2026-12-24", "2026-11-25"), { refund: 2250, deduction: 250 });
  assert.deepEqual(r("club", "2026-12-20", "2026-11-25", 1250), { refund: 1125, deduction: 125 });
  assert.equal(r(null, "2026-12-20"), null);
});

const tsv = "홍길동\t클럽A\t342296\t2026-12-31\t20\t22\t3\t2,500\t결제완료\t2026-11-25";
const expected = { holder: "홍길동", booking_no: "342296", account_id: "acc-a", play_date: "2026-12-31", starts_at: "20:00", ends_at: "22:00", court: 3, amount: 2500, status: "paid", applied_on: "2026-11-25" };

test("탭 구분 한 줄", () => {
  const { rows, errors } = parseBookingTable(tsv, accounts);
  assert.deepEqual(errors, []);
  assert.equal(rows.length, 1);
  assert.deepEqual({ ...rows[0], line: undefined }, { ...expected, line: undefined });
});

test("마크다운 표도 같은 결과", () => {
  const md = [
    "| " + BOOKING_HEADER.join(" | ") + " |",
    "|---|---|---|---|---|---|---|---|---|---|",
    "| 홍길동 | 클럽A | 342296 | 2026-12-31 | 20 | 22 | 3 | 2,500 | 결제완료 | 2026-11-25 |",
  ].join("\n");
  const a = parseBookingTable(md, accounts);
  const b = parseBookingTable(tsv, accounts);
  assert.deepEqual(a.errors, []);
  assert.deepEqual(a.rows.map((x) => ({ ...x, line: 0 })), b.rows.map((x) => ({ ...x, line: 0 })));
});

test("머리줄·빈 줄 무시, 쉼표 구분, 시각·금액 표기", () => {
  const text = `${BOOKING_HEADER.join("\t")}\n\n홍길동,클럽A,342148,2026-12-03,20,22,4,2500,결제완료,2026-11-25\n홍길동\t클럽A\t1\t2026-12-03\t20시\t21:00\t4\t2500원\t예약취소\t2026-11-25`;
  const { rows, errors } = parseBookingTable(text, accounts);
  assert.deepEqual(errors, []);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].booking_no, "342148");
  assert.equal(rows[1].starts_at, "20:00");
  assert.equal(rows[1].ends_at, "21:00");
  assert.equal(rows[1].amount, 2500);
  assert.equal(rows[1].status, "canceled");
});

test("오류 줄", () => {
  const bad = (line) => parseBookingTable(line, accounts).errors;
  assert.match(bad("박모름\t\t1\t2026-12-03\t20\t22\t4\t2500\t결제완료\t2026-11-25")[0].reason, /예약자/);
  assert.match(bad("이영희\t\t1\t2026-12-03\t20\t22\t4\t2500\t결제완료\t2026-11-25")[0].reason, /예약자/);
  assert.equal(bad("홍길동\t클럽A\t1\t2026-12-03\t22\t20\t4\t2500\t결제완료\t2026-11-25").length, 1);
  assert.equal(bad("홍길동\t클럽A\t1\t2026-12-03\t20\t22\t21\t2500\t결제완료\t2026-11-25").length, 1);
  assert.match(bad("홍길동\t클럽A\t1\t2026-12-03\t20\t22\t4\t2500\t대기\t2026-11-25")[0].reason, /상태/);
  assert.match(bad("홍길동\t클럽A\t1\t12/03\t20\t22\t4\t2500\t결제완료\t2026-11-25")[0].reason, /날짜/);
  assert.match(bad("홍길동\t클럽A\t1\t2026-12-03")[0].reason, /칸/);
  const dup = parseBookingTable(`${tsv}\n${tsv}`, accounts);
  assert.equal(dup.rows.length, 1);
  assert.equal(dup.errors.length, 1);
  assert.equal(dup.errors[0].line, 2);
});

test("예약자로 계정이 정해진다(계정 칸은 비어도 됨)", () => {
  const { rows, errors } = parseBookingTable(tsv.replace("\t클럽A\t", "\t\t"), accounts);
  assert.deepEqual(errors, []);
  assert.equal(rows[0].account_id, "acc-a");
  assert.equal(parseBookingTable(tsv.replace("홍길동\t클럽A", "김철수\t클럽B"), accounts).rows[0].account_id, "acc-b");
});

test("예약자 공백 차이 무시, 계정 칸 공백도 무시", () => {
  for (const name of [" 홍길동 ", "홍 길동", "홍길동\u00a0"]) {
    const { rows, errors } = parseBookingTable(tsv.replace("홍길동", name).replace("클럽A", " 클럽A "), accounts);
    assert.deepEqual(errors, []);
    assert.equal(rows[0].account_id, "acc-a");
  }
});

test("AI가 적은 계정이 예약자의 계정과 다르면 오류", () => {
  const { rows, errors } = parseBookingTable(tsv.replace("클럽A", "클럽B"), accounts);
  assert.equal(rows.length, 0);
  assert.equal(errors[0].reason, "예약자 불일치(클럽B ↔ 예약자 계정 클럽A)");
  assert.match(parseBookingTable(tsv.replace("클럽A", "없는클럽"), accounts).errors[0].reason, /예약자 불일치\(없는클럽/);
});

test("대응표에 없는 예약자는 오류", () => {
  assert.match(parseBookingTable(tsv.replace("홍길동", "박모름"), accounts).errors[0].reason, /대응표에 없는 예약자입니다\(박모름\)/);
  assert.match(parseBookingTable(tsv.replace("홍길동", "").replace("클럽A", ""), accounts).errors[0].reason, /예약자와 계정이 모두 비었습니다/);
  assert.match(parseBookingTable(tsv.replace("홍길동", "").replace("클럽A", "클럽X"), accounts).errors[0].reason, /모르는 계정/);
});

test("예약자가 비면 예약자 이름이 없는 계정에만 계정 칸을 쓴다", () => {
  const blank = tsv.replace("홍길동", "");
  const noHolder = parseBookingTable(blank.replace("클럽A", "팀클럽"), accounts);
  assert.deepEqual(noHolder.errors, []);
  assert.equal(noHolder.rows[0].account_id, "acc-t");
  const withHolder = parseBookingTable(blank, accounts);
  assert.equal(withHolder.rows.length, 0);
  assert.equal(withHolder.errors[0].reason, "예약자 이름이 없습니다(클럽A: 예약자 확인 계정)");
  const emptyString = accounts.map((a) => (a.holder_name === null ? { ...a, holder_name: "" } : a));
  assert.equal(parseBookingTable(blank.replace("클럽A", "팀클럽"), emptyString).rows[0].account_id, "acc-t");
});

test("예약자 이름이 같은 계정이 둘 이상이면 오류", () => {
  const twin = [...accounts, { id: "acc-c", label: "클럽C", holder_name: "홍 길동", archived: false }];
  const { rows, errors } = parseBookingTable(tsv, twin);
  assert.equal(rows.length, 0);
  assert.match(errors[0].reason, /같은 계정이 둘 이상.*클럽A.*클럽C/);
});

test("예약자 이름은 저장 본문에 들어가지 않는다", () => {
  const { rows } = parseBookingTable(tsv, accounts);
  const { inserts } = importPayload(diffBookings(rows, []), { today: "2027-01-01", reimburseNew: false });
  assert.equal(rows[0].holder, "홍길동");
  assert.ok(!("holder" in inserts[0]) && !("line" in inserts[0]));
});

test("AI 요청문에 머리줄과 보관 안 된 계정만 들어간다", () => {
  const p = bookingPrompt(accounts);
  assert.ok(p.includes(BOOKING_HEADER.join("\t")));
  assert.ok(p.includes("클럽A") && p.includes("클럽B"));
  assert.ok(!p.includes("클럽X") && !p.includes("이영희"));
});

test("AI 요청문에 예약자 → 클럽 명칭 대응표와 규칙이 들어간다", () => {
  const p = bookingPrompt(accounts);
  assert.ok(p.includes("홍길동 → 클럽A") && p.includes("김철수 → 클럽B"));
  assert.ok(!p.includes("팀클럽 ←") && !p.includes("null"));
  assert.match(p, /예약자 칸에 그대로/);
  assert.match(p, /대응표에 없는 이름이면 계정 칸을 비워/);
  assert.equal(BOOKING_HEADER[0], "예약자");
});

const stored = (extra = {}) => ({
  id: "row1", updated_at: "2026-12-01T00:00:00Z", booking_no: "342296", account_id: "acc-a", play_date: "2026-12-31",
  starts_at: "20:00:00", ends_at: "22:00:00", court: 3, amount: 2500, status: "paid", applied_on: "2026-11-25",
  canceled_on: null, cancel_reason: null, refund_amount: null, reimbursed_on: null, returned_on: null, note: "", ...extra,
});
const parsed = (extra = {}) => ({ line: 1, ...expected, ...extra });

test("비교: 새 예약·상태 변경·지급 칸이 있어도 변화 없음", () => {
  const added = diffBookings([parsed({ booking_no: "999" })], [stored()]);
  assert.equal(added.added.length, 1);
  const changed = diffBookings([parsed({ status: "canceled" })], [stored()]);
  assert.deepEqual(changed.changed[0].fields, ["status"]);
  const keep = stored({ reimbursed_on: "2026-11-26", returned_on: "2026-12-30", cancel_reason: "club", refund_amount: 2250 });
  const same = diffBookings([parsed()], [keep]);
  assert.equal(same.same, 1);
  assert.equal(same.changed.length, 0);
  assert.equal(diffBookings([parsed({ booking_no: null })], [stored()]).added.length, 1);
});

test("저장 내용", () => {
  const today = "2026-12-28";
  const canceledNew = importPayload(diffBookings([parsed({ booking_no: "7", status: "canceled" })], []), { today, reimburseNew: true });
  assert.equal(canceledNew.inserts[0].status, "canceled");
  assert.equal(canceledNew.inserts[0].canceled_on, today);
  assert.ok(!("cancel_reason" in canceledNew.inserts[0]) || canceledNew.inserts[0].cancel_reason == null);
  assert.equal(bookingFlag({ ...canceledNew.inserts[0] }), "reason");
  const paidNew = importPayload(diffBookings([parsed({ booking_no: "8" })], []), { today, reimburseNew: true });
  assert.equal(paidNew.inserts[0].reimbursed_on, today);
  const noReimburse = importPayload(diffBookings([parsed({ booking_no: "8" })], []), { today, reimburseNew: false });
  assert.ok(!noReimburse.inserts[0].reimbursed_on);
  const toCanceled = importPayload(diffBookings([parsed({ status: "canceled" })], [stored({ reimbursed_on: "2026-11-26" })]), { today, reimburseNew: true });
  assert.deepEqual(toCanceled.updates[0].body, { status: "canceled", canceled_on: today });
  assert.equal(toCanceled.updates[0].id, "row1");
  assert.equal(toCanceled.updates[0].updated_at, "2026-12-01T00:00:00Z");
  const toPaid = importPayload(diffBookings([parsed()], [stored({ status: "canceled", canceled_on: "2026-12-10", cancel_reason: "club", refund_amount: 2250, returned_on: "2026-12-12" })]), { today, reimburseNew: true });
  assert.deepEqual(toPaid.updates[0].body, { status: "paid", canceled_on: null, cancel_reason: null, refund_amount: null, returned_on: null });
});

test("배지 상태", () => {
  assert.equal(bookingFlag({ status: "canceled", cancel_reason: null }), "reason");
  assert.equal(bookingFlag({ status: "canceled", cancel_reason: "club", refund_amount: 2250, returned_on: null }), "return");
  assert.equal(bookingFlag({ status: "paid", reimbursed_on: null }), "unpaid");
  assert.equal(bookingFlag({ status: "canceled", cancel_reason: "rain", refund_amount: 2500, returned_on: "2027-01-20", reimbursed_on: "2027-01-01" }), null);
  assert.equal(bookingFlag({ status: "canceled", cancel_reason: "club", refund_amount: 0, returned_on: null }), null);
  assert.equal(bookingFlag({ status: "paid", reimbursed_on: "2027-01-02" }), null);
});

test("월 합계", () => {
  const b = (id, account_id, play_date, extra = {}) => ({ id, account_id, play_date, amount: 2500, status: "paid", reimbursed_on: "2026-12-20", refund_amount: null, returned_on: null, ...extra });
  const list = [
    b(1, "acc-a", "2027-01-06"),
    b(2, "acc-b", "2027-01-13"),
    b(3, "acc-b", "2027-01-27", { status: "canceled", cancel_reason: "club", refund_amount: 2250 }),
    b(4, "acc-a", "2027-02-03"),
  ];
  const s = monthSummary(list, "2027-01", accounts);
  assert.deepEqual({ sent: s.sent, refunds: s.refunds, returned: s.returned, toReturn: s.toReturn, clubCost: s.clubCost },
    { sent: 7500, refunds: 2250, returned: 0, toReturn: 2250, clubCost: 5250 });
  assert.equal(s.byAccount.reduce((n, x) => n + x.sent, 0), s.sent);
  assert.equal(s.byAccount.reduce((n, x) => n + x.toReturn, 0), s.toReturn);
  assert.equal(s.byAccount.find((x) => x.account_id === "acc-b").label, "클럽B");
  const done = monthSummary([{ ...list[2], returned_on: "2027-01-29" }], "2027-01", accounts);
  assert.deepEqual({ returned: done.returned, toReturn: done.toReturn, clubCost: done.clubCost }, { returned: 2250, toReturn: 0, clubCost: 250 });
});
