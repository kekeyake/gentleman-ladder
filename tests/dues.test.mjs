import test from "node:test";
import assert from "node:assert/strict";
import {
  DUES_START, monthOf, quarterMonths, quarterOf, shiftQuarter, rateFor,
  duesRows, quarterSummary, suggestPayment, paymentMismatch,
} from "../dues.js";

const players = ["A", "B", "C", "D", "E", "F", "G", "H"].map((n) => ({ id: n, nickname: `선수${n}`, kind: "member", archived: false }));
const mem = (player_id, dues_from, dues_until = null) => ({ player_id, dues_from, dues_until });
const pay = (player_id, from_month, to_month, amount, paid_on = "2026-11-02") => ({ id: `${player_id}${from_month}`, player_id, from_month, to_month, amount, paid_on });
const members = [
  mem("A", "2026-11-01"), mem("B", "2026-12-01"), mem("C", "2027-01-01"),
  mem("D", "2027-03-01"), mem("E", "2027-04-01"), mem("F", "2026-11-01", "2027-02-01"),
];
const payments = [pay("A", "2026-11-01", "2027-01-01", 60000), pay("B", "2026-12-01", "2027-01-01", 40000)];
const rows = (quarter, extra = {}) => duesRows({ members, payments, players, quarter, ...extra });
const find = (list, id) => list.find((r) => r.player_id === id);

test("월·분기 변환", () => {
  assert.equal(DUES_START, "2026-11");
  assert.equal(monthOf("2027-01-01"), "2027-01");
  assert.deepEqual(quarterMonths("2027-Q1"), ["2027-01", "2027-02", "2027-03"]);
  assert.equal(quarterOf("2027-05"), "2027-Q2");
  assert.equal(shiftQuarter("2027-Q1", -1), "2026-Q4");
  assert.equal(shiftQuarter("2026-Q4", 1), "2027-Q1");
  assert.equal(rateFor("2027-01"), 20000);
});

test("기존 회원 A: 2027년 1분기에 2~3월분 4만원", () => {
  const a = find(rows("2027-Q1"), "A");
  assert.deepEqual(a.paidMonths, ["2027-01"]);
  assert.deepEqual(a.unpaidMonths, ["2027-02", "2027-03"]);
  assert.equal(a.unpaidAmount, 40000);
});

test("12월 가입 B 4만원, 1월 시작 C 6만원", () => {
  const r = rows("2027-Q1");
  assert.equal(find(r, "B").unpaidAmount, 40000);
  assert.equal(find(r, "C").unpaidAmount, 60000);
});

test("2월 가입 D는 3월분만, 3월 가입 E는 1분기에 없다", () => {
  const r = rows("2027-Q1");
  assert.deepEqual(find(r, "D").dueMonths, ["2027-03"]);
  assert.equal(find(r, "D").unpaidAmount, 20000);
  assert.equal(find(r, "E"), undefined);
});

test("이월: 1분기에 안 낸 달이 2분기에 넘어온다", () => {
  const a = find(rows("2027-Q2"), "A");
  assert.deepEqual(a.carriedMonths, ["2027-02", "2027-03"]);
  assert.equal(a.unpaidAmount, 100000);
});

test("종료: 마지막 월까지만 낸다", () => {
  assert.deepEqual(find(rows("2027-Q1"), "F").dueMonths, ["2027-01", "2027-02"]);
});

test("분기를 걸친 입금은 2026년 4분기에서 11·12월 납부", () => {
  const a = find(rows("2026-Q4"), "A");
  assert.deepEqual(a.dueMonths, ["2026-11", "2026-12"]);
  assert.deepEqual(a.paidMonths, ["2026-11", "2026-12"]);
  assert.equal(a.unpaidAmount, 0);
});

test("게스트 제외, 보관 선수는 미납이 있을 때만", () => {
  const ps = [
    { id: "G", nickname: "게스트G", kind: "guest", archived: false },
    { id: "H", nickname: "보관H", kind: "member", archived: true },
    { id: "A", nickname: "보관A", kind: "member", archived: true },
    { id: "C", nickname: "C", kind: "member", archived: true },
  ];
  const ms = [mem("G", "2026-11-01"), mem("H", "2026-11-01"), mem("A", "2026-11-01"), mem("C", "2027-01-01")];
  const r = duesRows({ members: ms, payments, players: ps, quarter: "2026-Q4" });
  assert.equal(find(r, "G"), undefined);
  assert.ok(find(r, "H"));
  assert.equal(find(r, "A"), undefined);
  assert.equal(find(r, "C"), undefined);
  const r2 = duesRows({ members: ms, payments, players: ps, quarter: "2027-Q1" });
  assert.ok(find(r2, "C"));
  assert.ok(find(r2, "A"));
});

test("정렬: 미납 금액 큰 순", () => {
  const r = rows("2027-Q1");
  const amounts = r.map((x) => x.unpaidAmount);
  assert.deepEqual(amounts, [...amounts].sort((x, y) => y - x));
});

test("회비 인상은 바뀐 달부터", () => {
  const rates = [{ from: "2026-11", monthly: 20000 }, { from: "2027-04", monthly: 25000 }];
  assert.equal(rateFor("2027-03", rates), 20000);
  assert.equal(rateFor("2027-04", rates), 25000);
  assert.equal(find(rows("2027-Q2", { rates }), "C").unpaidAmount, 60000 + 75000);
});

test("입금액 확인", () => {
  assert.equal(paymentMismatch({ from_month: "2027-02-01", to_month: "2027-03-01", amount: 40000 }), false);
  assert.equal(paymentMismatch({ from_month: "2027-02-01", to_month: "2027-03-01", amount: 30000 }), true);
});

test("입금 제안", () => {
  const a = find(rows("2027-Q1"), "A");
  assert.deepEqual(suggestPayment(a), { from_month: "2027-02-01", to_month: "2027-03-01", amount: 40000 });
  assert.equal(suggestPayment(find(rows("2026-Q4"), "A")), null);
  const gap = { carriedMonths: ["2027-01"], unpaidMonths: ["2027-03"] };
  assert.deepEqual(suggestPayment(gap), { from_month: "2027-01-01", to_month: "2027-01-01", amount: 20000 });
});

test("분기 요약", () => {
  const s = quarterSummary(rows("2027-Q1"));
  assert.equal(s.total, 5);
  assert.equal(s.paidCount, 0);
  assert.equal(s.received, 40000);
  // F는 입금이 없어 2026년 11·12월 이월 4만원이 더해진다.
  assert.equal(s.remaining, 40000 + 40000 + 60000 + 20000 + (40000 + 40000));
});
