import test from "node:test";
import assert from "node:assert/strict";
import {
  refundFor, BOOKING_HEADER, bookingPrompt, parseBookingTable, diffBookings, importPayload, bookingFlag, monthSummary,
  courtBoard, usualTime, accountTones, courtTodos, freeBookingPayload, EXTRA_COURT, publicCourtDays, splitCourts, joinCourts, bookedCourtNames,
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

test("탭이 공백으로 바뀐 표도 같은 결과", () => {
  const spaced = (line) => line.replace(/\t+/g, " ");
  const strip = (r) => r.rows.map((x) => ({ ...x, line: 0 }));
  const text = `\`\`\`tsv\n${BOOKING_HEADER.join(" ")}\n${spaced(tsv)}\n\`\`\``;
  const got = parseBookingTable(text, accounts);
  assert.deepEqual(got.errors, []);
  assert.deepEqual(strip(got), [{ ...expected, line: 0 }]);
  // 빈 칸(계정, 예약자, 예약번호, 신청일)과 이름·명칭 안의 공백
  const variants = [
    [tsv.replace("클럽A", ""), {}],
    [tsv.replace("홍길동", "홍 길동"), { holder: "홍 길동" }],
    [tsv.replace("홍길동", "홍 길동").replace("클럽A", ""), { holder: "홍 길동" }],
    [tsv.replace("홍길동\t클럽A", "팀클럽"), { holder: "", account_id: "acc-t" }],
    [tsv.replace("342296", ""), { booking_no: null }],
    [tsv.replace(/\t2026-11-25$/, ""), { applied_on: null }],
    [tsv.replace("2,500", "2500"), {}],
  ];
  for (const [line, change] of variants) {
    const r = parseBookingTable(spaced(line), accounts);
    assert.deepEqual(r.errors, [], line);
    assert.deepEqual(strip(r), [{ ...expected, ...change, line: 0 }]);
  }
  const named = accounts.map((a) => (a.id === "acc-a" ? { ...a, label: "클럽 A 2" } : a));
  assert.deepEqual(strip(parseBookingTable(spaced(tsv.replace("클럽A", "클럽 A 2")), named)), [{ ...expected, line: 0 }]);
});

test("공백으로 바뀐 표도 틀린 줄은 저장하지 않는다", () => {
  const bad = (line) => {
    const r = parseBookingTable(line, accounts);
    assert.equal(r.rows.length, 0, line);
    return r.errors[0].reason;
  };
  assert.match(bad("홍길동 클럽A 342296 2026-12-31 20 22 2500 결제완료 2026-11-25"), /칸/);
  assert.match(bad("홍길동 클럽B 342296 2026-12-31 20 22 3 2500 결제완료 2026-11-25"), /예약자 불일치/);
  assert.match(bad("박모름 클럽A 342296 2026-12-31 20 22 3 2500 결제완료 2026-11-25"), /대응표에 없는/);
  assert.match(bad("클럽A 342296 2026-12-31 20 22 3 2500 결제완료 2026-11-25"), /예약자 이름이 없습니다/);
  assert.match(bad("홍길동 클럽A 342296 2026-12-31 20 22 3 2500 대기 2026-11-25"), /상태/);
  assert.match(bad("홍길동 클럽A 342296 12/31 20 22 3 2500 결제완료 2026-11-25"), /날짜/);
});

test("요청문은 코드 블록으로 답하게 한다", () => {
  assert.match(bookingPrompt(accounts), /코드 블록 하나로만/);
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

test("취소 줄 금액이 0원이면 이미 등록된 금액을 유지", () => {
  const canceledZero = parsed({ status: "canceled", amount: 0 });
  const first = diffBookings([canceledZero], [stored({ reimbursed_on: "2026-11-26" })]);
  assert.deepEqual(first.changed[0].fields, ["status"]);
  assert.equal(first.changed[0].row.amount, 2500);
  assert.deepEqual(importPayload(first, { today: "2026-12-28", reimburseNew: true }).updates[0].body, { status: "canceled", canceled_on: "2026-12-28" });
  const again = diffBookings([canceledZero], [stored({ status: "canceled", canceled_on: "2026-12-28", cancel_reason: "rain", refund_amount: 2500 })]);
  assert.equal(again.same, 1);
  assert.equal(again.changed.length, 0);
});

test("취소 줄 금액이 0원이 아니거나 결제완료면 붙여넣은 금액을 따름", () => {
  assert.deepEqual(diffBookings([parsed({ status: "canceled", amount: 3500 })], [stored()]).changed[0].fields, ["amount", "status"]);
  assert.deepEqual(diffBookings([parsed({ amount: 0 })], [stored()]).changed[0].fields, ["amount"]);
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

// ───────── 날짜 × 코트 판 ─────────
const boardAccounts = [
  { id: "acc-a", label: "클럽A", sort_order: 1, club_expense: true, archived: false },
  { id: "acc-b", label: "클럽B", sort_order: 2, club_expense: true, archived: false },
  { id: "acc-c", label: "클럽C", sort_order: 3, club_expense: true, archived: false },
  { id: "acc-d", label: "클럽D", sort_order: 4, club_expense: true, archived: false },
  { id: "acc-s", label: "클럽S", sort_order: 5, club_expense: false, archived: false },
];
const bk = (id, account_id, play_date, court, extra = {}) => ({
  id, account_id, play_date, court, starts_at: "20:00:00", ends_at: "22:00:00", amount: 2500, status: "paid",
  reimbursed_on: "2026-12-01", canceled_on: null, cancel_reason: null, refund_amount: null, returned_on: null, ...extra,
});
// 12월 예시: 11건(취소 2건, 5번 코트 클럽 비용 아님 1건 포함)
const december = [
  bk("1", "acc-a", "2026-12-02", 3),
  bk("2", "acc-b", "2026-12-02", 4),
  bk("3", "acc-c", "2026-12-09", 3),
  bk("4", "acc-a", "2026-12-09", 4, { status: "canceled", canceled_on: "2026-12-08" }),
  bk("5", "acc-d", "2026-12-16", 3),
  bk("6", "acc-b", "2026-12-16", 4, { starts_at: "19:00:00", ends_at: "20:00:00", amount: 1250 }),
  bk("7", "acc-a", "2026-12-23", 3, { status: "canceled", canceled_on: "2026-12-20", cancel_reason: "rain", refund_amount: 2500 }),
  bk("8", "acc-c", "2026-12-23", 4),
  bk("9", "acc-b", "2026-12-30", 3),
  bk("10", "acc-c", "2026-12-30", 3, { starts_at: "19:00:00", ends_at: "20:00:00", amount: 1250, reimbursed_on: null }),
  bk("11", "acc-s", "2026-12-30", 5, { amount: 0, reimbursed_on: null }),
];

test("판: 행은 예약이 있는 날짜, 열은 쓴 코트(+5번 열 항상), 같은 칸은 시간순으로 쌓는다", () => {
  const board = courtBoard(december, "2026-12");
  assert.deepEqual(board.courts, [3, 4, 5]);
  assert.deepEqual(board.days.map((d) => d.date), ["2026-12-02", "2026-12-09", "2026-12-16", "2026-12-23", "2026-12-30"]);
  assert.deepEqual(board.days[0].cells.map((l) => l.map((b) => b.id)), [["1"], ["2"], []]);
  assert.deepEqual(board.days[4].cells.map((l) => l.map((b) => b.id)), [["10", "9"], [], ["11"]]);
  // 다른 달 예약은 섞이지 않는다
  assert.equal(courtBoard([...december, bk("x", "acc-a", "2027-01-06", 9)], "2026-12").courts.includes(9), false);
});

test("판: 예약이 없는 달도 5번 열은 남고, 5번 밖 코트는 오름차순", () => {
  assert.deepEqual(courtBoard([], "2027-02"), { days: [], courts: [EXTRA_COURT], usual: null });
  const board = courtBoard([bk("a", "acc-a", "2027-02-03", 7), bk("b", "acc-a", "2027-02-03", 2)], "2027-02");
  assert.deepEqual(board.courts, [2, 5, 7]);
});

test("평소 시간: 그 달에 가장 많은 시간대, 같으면 빠른 시작 → 긴 쪽", () => {
  assert.deepEqual(usualTime(december), { starts_at: "20:00", ends_at: "22:00" });
  const tie = [bk("a", "acc-a", "2026-12-02", 1, { starts_at: "21:00:00", ends_at: "22:00:00" }), bk("b", "acc-a", "2026-12-02", 2, { starts_at: "19:00:00", ends_at: "20:00:00" })];
  assert.deepEqual(usualTime(tie), { starts_at: "19:00", ends_at: "20:00" });
  assert.equal(usualTime([]), null);
  assert.deepEqual(courtBoard(december, "2026-12").usual, { starts_at: "20:00", ends_at: "22:00" });
});

test("계정 색: club_expense 계정은 sort_order 순서로 4색, 아닌 계정은 회색", () => {
  const tones = accountTones(boardAccounts);
  assert.deepEqual(["acc-a", "acc-b", "acc-c", "acc-d", "acc-s"].map((id) => tones.get(id)), ["c0", "c1", "c2", "c3", "free"]);
  const five = accountTones([...boardAccounts, { id: "acc-e", label: "클럽E", sort_order: 6, club_expense: true, archived: false }]);
  assert.equal(five.get("acc-e"), "c0");
  // sort_order가 뒤섞여 들어와도, 보관해도 색은 그대로
  const shuffled = accountTones([...boardAccounts].reverse().map((a) => (a.id === "acc-a" ? { ...a, archived: true } : a)));
  assert.equal(shuffled.get("acc-a"), "c0");
  assert.equal(shuffled.get("acc-d"), "c3");
});

test("클럽 비용 아님 계정은 요약·계정별 합계에서 빠진다", () => {
  const summary = monthSummary(december, "2026-12", boardAccounts);
  assert.deepEqual({ sent: summary.sent, refunds: summary.refunds, returned: summary.returned, toReturn: summary.toReturn, clubCost: summary.clubCost },
    { sent: 21250, refunds: 2500, returned: 0, toReturn: 2500, clubCost: 18750 });
  assert.deepEqual(summary.byAccount.map((a) => [a.label, a.count, a.amount]), [["클럽A", 1, 2500], ["클럽B", 3, 6250], ["클럽C", 3, 6250], ["클럽D", 1, 2500]]);
  // 금액이 있고 지급일이 있어도 클럽 비용 아님 계정은 세지 않는다
  const withCost = monthSummary([...december, bk("12", "acc-s", "2026-12-30", 5, { amount: 2500 })], "2026-12", boardAccounts);
  assert.equal(withCost.sent, 21250);
  assert.ok(!withCost.byAccount.some((a) => a.account_id === "acc-s"));
});

test("할 일: 사유 선택·반환 받음·보냄이 필요한 예약만 날짜·코트 순", () => {
  const todos = courtTodos(december, "2026-12", boardAccounts);
  assert.deepEqual(todos.map((t) => [t.booking.id, t.flag]), [["4", "reason"], ["7", "return"], ["10", "unpaid"]]);
  assert.deepEqual(courtTodos(december, "2027-01", boardAccounts), []);
  // 클럽 비용 아님(지급일 없음)은 할 일이 아니다
  assert.ok(!todos.some((t) => t.booking.account_id === "acc-s"));
});

test("빈 칸 → 클럽 비용 아님 저장 내용", () => {
  const usual = { starts_at: "20:00", ends_at: "22:00" };
  assert.deepEqual(freeBookingPayload({ account_id: "acc-s", play_date: "2026-12-16", court: 5, usual }), {
    account_id: "acc-s", play_date: "2026-12-16", court: 5, starts_at: "20:00", ends_at: "22:00",
    amount: 0, status: "paid", booking_no: null, applied_on: null, reimbursed_on: null, note: "",
  });
  assert.equal(freeBookingPayload({ account_id: "acc-s", play_date: "2026-12-16", court: 4, usual: null }).starts_at, "20:00");
  assert.equal(freeBookingPayload({ account_id: "acc-s", play_date: "2026-12-16", court: 4, usual: { starts_at: "19:00", ends_at: "21:00" } }).ends_at, "21:00");
});

test("붙여넣기 저장: 클럽 비용 아님 계정은 오늘 보낸 것으로 기록하지 않는다", () => {
  const rows = [
    { line: 1, booking_no: "n1", account_id: "acc-a", play_date: "2026-12-02", starts_at: "20:00", ends_at: "22:00", court: 3, amount: 2500, status: "paid", applied_on: null },
    { line: 2, booking_no: "n2", account_id: "acc-s", play_date: "2026-12-02", starts_at: "20:00", ends_at: "22:00", court: 5, amount: 0, status: "paid", applied_on: null },
  ];
  const { inserts } = importPayload(diffBookings(rows, []), { today: "2026-12-28", reimburseNew: true, accounts: boardAccounts });
  assert.equal(inserts[0].reimbursed_on, "2026-12-28");
  assert.ok(!inserts[1].reimbursed_on);
});

test("AI 요청문 클럽 명칭 목록에서 클럽 비용 아님 계정은 뺀다", () => {
  const p = bookingPrompt(boardAccounts);
  assert.ok(p.includes("클럽D") && !p.includes("클럽S"));
});

test("회원 달력: 날짜별로 같은 시간대의 코트를 묶고 다른 달은 뺀다", () => {
  const row = (play_date, court, starts_at = "20:00", ends_at = "22:00") => ({ play_date, court, starts_at, ends_at });
  const rows = [row("2027-01-13", 5), row("2027-01-06", 5), row("2027-01-06", 4), row("2027-01-06", 3, "19:00", "20:00"), row("2027-01-06", 3), row("2027-02-03", 4)];
  assert.deepEqual(publicCourtDays(rows, "2027-01"), [
    { date: "2027-01-06", slots: [{ starts_at: "19:00", ends_at: "20:00", courts: [3] }, { starts_at: "20:00", ends_at: "22:00", courts: [3, 4, 5] }] },
    { date: "2027-01-13", slots: [{ starts_at: "20:00", ends_at: "22:00", courts: [5] }] },
  ]);
  assert.deepEqual(publicCourtDays([], "2027-01"), []);
});

test("모임 코트: 저장된 이름 나누고 합치면 그대로", () => {
  for (const saved of [["3코트", "4코트"], ["5코트", "3번"], ["1코트", "4코트"], ["A", "B"], ["3코트", "3번"]]) {
    const { boxes, others } = splitCourts(saved);
    const checked = boxes.filter(box => box.checked).map(box => box.value);
    assert.deepEqual(joinCourts(checked, others.join(", "), saved), saved);
  }
  assert.deepEqual(splitCourts(["1코트", "4번"]).others, ["1코트"]);
  assert.deepEqual(splitCourts(["1코트", "4번"]).boxes.filter(b => b.checked).map(b => b.value), ["4번"]);
});

test("모임 코트: 합칠 때 공백·빈 칸·중복 제거", () => {
  assert.deepEqual(joinCourts(["4코트"], " 1코트 ,, 4코트, 1코트"), ["4코트", "1코트"]);
  assert.deepEqual(joinCourts([], " , "), []);
});

test("모임 코트: 예약된 코트는 취소 제외, 번호순, 한 번만", () => {
  const b = (play_date, court, status = "paid") => ({ play_date, court, status });
  const list = [b("2027-01-07", 5), b("2027-01-07", 1), b("2027-01-07", 5), b("2027-01-07", 4, "canceled"), b("2027-01-14", 3, "canceled")];
  assert.deepEqual(bookedCourtNames(list, "2027-01-07"), ["1코트", "5코트"]);
  assert.deepEqual(bookedCourtNames(list, "2027-01-14"), []);
  assert.deepEqual(bookedCourtNames([], "2027-01-07"), []);
});
