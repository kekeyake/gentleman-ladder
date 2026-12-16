// 실행: node --test tests/tennistown.test.mjs
// 명세: docs/tennistown-spec.md 4장
import test from "node:test";
import assert from "node:assert/strict";
import { judgeTennistown } from "../tennistown.js";

const member = (extra = {}) => ({ id: "a", tt_started_on: "2025-12-01", tt_not_joined: false, ...extra });
const win = (extra = {}) => ({
  player_id: "a", final_date: "2026-01-10", source: "other", tier: null, career_limit_months: null,
  is_pair_sum: false, result: "W", draw_size: 32, main_draw_size: null, event_type: "md", first_tt_entry: false, ...extra
});
const judge = (results, date = "2026-06-15", player = member()) => judgeTennistown(player, results, date);
// 가능한 티어만 모은 문자열. 예) "bronze silver"
const open = (...args) => Object.entries(judge(...args).tiers).filter(([, tier]) => tier.eligible).map(([key]) => key).join(" ");
const reasons = (tier, ...args) => judge(...args).tiers[tier].reasons;

const all = "white iron bronze silver";

// 4.4 검증용 사례
const memberA = member({ tt_started_on: "2024-10-05" });
const resultsA = [
  win({ final_date: "2026-10-25", source: "tennistown", tier: "iron", draw_size: 36 }),
  win({ final_date: "2026-10-25", source: "tennistown", tier: "iron", draw_size: 19 }),
  win({ final_date: "2026-09-20", tier: "white", draw_size: 16 }),
  win({ final_date: "2026-08-01", tier: "iron", draw_size: 12 }),
  win({ final_date: "2026-07-01", tier: "iron", draw_size: 10 })
];

test("4.4 회원 A, 2026-12-20 대회", () => {
  const { tiers } = judge(resultsA, "2026-12-20", memberA);
  assert.deepEqual(tiers.white.reasons, ["구력 24개월 초과", "입상 3회"]);
  assert.deepEqual(tiers.iron.reasons, ["입상 3회"]);
  assert.deepEqual(tiers.bronze.reasons, ["테린이 입상 3회"]);
  assert.deepEqual([tiers.silver.eligible, tiers.silver.reasons], [true, []]);
});

test("4.4 회원 A, 2026-11-05 대회", () => {
  const { tiers, counts } = judge(resultsA, "2026-11-05", memberA);
  assert.deepEqual(tiers.white.reasons, ["구력 24개월 초과", "입상 1회"]);
  assert.deepEqual(tiers.iron.reasons, ["입상 1회"]);
  assert.equal(tiers.bronze.eligible, true);
  assert.equal(tiers.bronze.blockedFrom, "2026-11-10");
  assert.equal(tiers.silver.eligible, true);
  assert.equal(tiers.silver.blockedFrom, null);
  assert.equal(counts.beginner, 1);
});

test("미가입과 시작일 미등록은 판정하지 않는다", () => {
  assert.deepEqual(judge([], "2026-06-15", member({ tt_not_joined: true })), { status: "not_joined" });
  assert.deepEqual(judge([], "2026-06-15", member({ tt_started_on: null })), { status: "no_start" });
});

test("다른 선수의 기록은 세지 않는다", () => {
  assert.equal(open([win({ player_id: "b" })]), all);
});

test("구력 기한은 시작한 달 + N개월의 말일", () => {
  const { tiers } = judge([], "2026-10-31", memberA);
  assert.deepEqual(Object.values(tiers).map(tier => tier.deadline), ["2026-10-31", "2027-10-31", "2029-10-31", null]);
  assert.equal(tiers.white.eligible, true);
  assert.equal(judge([], "2026-11-01", memberA).tiers.white.eligible, false);
});

test("구력 기한은 윤년 2월과 12월 시작도 말일로 맞춘다", () => {
  const deadline = start => judge([], "2026-06-15", member({ tt_started_on: start })).tiers.white.deadline;
  assert.equal(deadline("2026-02-28"), "2028-02-29");
  assert.equal(deadline("2025-12-31"), "2027-12-31");
});

test("정확히 15일 전 입상은 빼고 16일 전부터 센다", () => {
  const iron = [win({ final_date: "2026-10-25", tier: "iron" })];
  assert.equal(open(iron, "2026-11-09"), all);
  assert.equal(open(iron, "2026-11-10"), "bronze silver");
});

test("대회일 이후의 입상은 세지 않는다", () => {
  assert.equal(open([win({ final_date: "2026-07-01", tier: "iron" })]), all);
});

test("불가로 바뀌는 날짜는 구력 기한이 먼저 끝나면 내지 않는다", () => {
  const iron = [win({ final_date: "2026-10-25", tier: "iron" })];
  const { tiers } = judge(iron, "2026-10-30", memberA);
  assert.deepEqual([tiers.white.eligible, tiers.white.deadline, tiers.white.blockedFrom], [true, "2026-10-31", null]);
  assert.equal(tiers.iron.blockedFrom, "2026-11-10");
});

test("불가로 바뀌는 날짜는 상위 티어가 막히는 날짜도 따른다", () => {
  // 16드로 전국 8강은 2회전이라 실버만 직접 막는다.
  const { tiers } = judge([win({ final_date: "2026-06-10", source: "national", result: "QF", draw_size: 16 })]);
  assert.equal(tiers.white.blockedFrom, "2026-06-26");
});

test("드로수별 입상 인정", () => {
  const counted = (draw_size, result) => !judge([win({ tier: "iron", draw_size, result })]).tiers.iron.eligible;
  const table = { 15: [], 16: ["W"], 31: ["W"], 32: ["W", "RU"], 63: ["W", "RU"], 64: ["W", "RU", "SF"], 200: ["W", "RU", "SF"] };
  for (const [draw, expected] of Object.entries(table)) {
    assert.deepEqual(["W", "RU", "SF", "QF", "R16", "R32", "R64", "R128"].filter(result => counted(Number(draw), result)), expected, `${draw}드로`);
  }
});

test("이벤트: 화이트는 6개월 이하, 아이언은 12개월 이하만 뺀다", () => {
  assert.equal(open([win({ career_limit_months: 6 })]), all);
  assert.equal(open([win({ career_limit_months: 7 })]), "iron bronze silver");
  assert.equal(open([win({ career_limit_months: 12 })]), "iron bronze silver");
  assert.equal(open([win({ career_limit_months: 13 })]), "bronze silver");
});

test("단체전은 빼지만 전국 단체전은 전국으로 본다", () => {
  assert.equal(open([win({ event_type: "team" })]), all);
  assert.equal(open([win({ event_type: "team", source: "national" })]), "");
});

test("합산 구력은 절반을 개인 기준으로 본다", () => {
  assert.equal(open([win({ career_limit_months: 24, is_pair_sum: true })]), "iron bronze silver");
  assert.equal(open([win({ career_limit_months: 120, is_pair_sum: true })]), "bronze silver");
  assert.equal(open([win({ career_limit_months: 121, is_pair_sum: true })]), "silver");
});

test("브론즈 티어까지 테린이, 실버 이상과 제한 없음은 일반", () => {
  assert.equal(open([win({ tier: "bronze" })]), "bronze silver");
  for (const tier of ["silver", "gold", "platinum_plus", null]) assert.deepEqual(reasons("bronze", [win({ tier })]), ["일반 입상 1회"]);
});

test("브론즈는 테린이 입상 2회까지 가능", () => {
  const iron = win({ tier: "iron" });
  assert.equal(open([iron, iron]), "bronze silver");
  assert.equal(open([iron, iron, iron]), "silver");
});

test("첫 출전 입상은 브론즈·실버에서만 2회로 센다", () => {
  const first = win({ source: "tennistown", tier: "iron", first_tt_entry: true });
  assert.deepEqual(reasons("iron", [first]), ["입상 1회"]);
  assert.equal(judge([first]).counts.beginner, 2);
  assert.deepEqual(reasons("bronze", [first, win({ tier: "iron" })]), ["테린이 입상 3회"]);
  assert.deepEqual(reasons("silver", [win({ source: "tennistown", tier: "silver", first_tt_entry: true })]), ["일반 복식 입상 2회"]);
});

test("실버는 복식만 세고 브론즈는 단식도 센다", () => {
  const singles = win({ event_type: "singles" });
  assert.equal(open([singles, singles]), "silver");
  assert.equal(judge([singles]).counts.open, 0);
  assert.equal(open([win({ event_type: "md" }), win({ event_type: "xd" })]), "");
  assert.equal(judge([win({ event_type: "wd" })]).counts.open, 1);
});

test("전국 본선 3회전은 대진 크기의 1/4 라운드부터", () => {
  const blocked = (draw_size, result, main_draw_size = null) =>
    reasons("bronze", [win({ source: "national", draw_size, result, main_draw_size })]).includes("전국 본선 3회전 이상");
  assert.deepEqual([blocked(128, "R32"), blocked(128, "R64")], [true, false]);
  assert.deepEqual([blocked(100, "R32"), blocked(100, "R64")], [true, false]);
  assert.deepEqual([blocked(129, "R64"), blocked(129, "R128")], [true, false]);
  assert.deepEqual([blocked(512, "R128"), blocked(64, "R32")], [true, false]);
  // 본선 드로가 있으면 그 값으로 회전을 계산한다.
  assert.deepEqual([blocked(128, "R32", 64), blocked(128, "R16", 64)], [false, true]);
});

test("입상 인정은 본선 드로가 아니라 참가 팀 수로 본다", () => {
  assert.deepEqual(reasons("iron", [win({ source: "national", result: "SF", draw_size: 64, main_draw_size: 16 })]), ["입상 1회"]);
});

test("실버는 전국 8강부터 불가, 16강은 페어 판정용으로 알린다", () => {
  const national = result => [win({ source: "national", draw_size: 128, result })];
  assert.deepEqual(reasons("silver", national("QF")), ["전국 본선 8강 이상"]);
  assert.equal(open(national("R16")), "silver");
  assert.equal(judge(national("R16")).counts.nationalR16, true);
  assert.equal(judge(national("R32")).counts.nationalR16, false);
});

test("상위 티어 불가는 자체 이유가 없을 때만 적는다", () => {
  const { tiers } = judge([win({ source: "national", draw_size: 16, result: "QF" })]);
  assert.deepEqual(tiers.silver.reasons, ["전국 본선 8강 이상"]);
  for (const key of ["bronze", "iron", "white"]) assert.deepEqual(tiers[key].reasons, ["상위 티어(실버) 불가"]);
});
