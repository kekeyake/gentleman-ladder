import test from "node:test";
import assert from "node:assert/strict";
import { calculateRatingDetails, ladderEligibility, effectiveMode, LADDER_RULE_FROM, LADDER_MIN_COURTS, LADDER_MIN_MEMBERS } from "../rating.js";
import { pairStats, playerHistory } from "../positions.js";

const member = (id, extra = {}) => ({ id, nickname: id, kind: "member", archived: false, start_rating: 1000, ...extra });
const guest = id => ({ id, nickname: id, kind: "guest", archived: false, start_rating: 1000 });
const members = n => Array.from({ length: n }, (_, i) => member(`m${i + 1}`));
const guests = n => Array.from({ length: n }, (_, i) => guest(`g${i + 1}`));
const meeting = (date, roster, courts, id = "x") => ({ id, meeting_date: date, starts_at: "20:00", roster: roster.map(p => p.id), courts });
const two = ["1번", "2번"];

test("상수", () => {
  assert.equal(LADDER_RULE_FROM, "2027-01-01");
  assert.equal(LADDER_MIN_COURTS, 2);
  assert.equal(LADDER_MIN_MEMBERS, 6);
});

test("기준일 전 모임은 회원 3명·1코트여도 래더", () => {
  const players = members(3);
  const result = ladderEligibility(meeting("2026-12-31", players, ["1번"]), players);
  assert.equal(result.ok, true);
  assert.equal(result.reason, "");
});

test("기준일 이후: 회원 5명은 일반", () => {
  const players = members(5);
  const result = ladderEligibility(meeting("2027-01-01", players, two), players);
  assert.equal(result.ok, false);
  assert.equal(result.reason, "회원 5명이라 일반 경기로 기록됩니다");
});

test("기준일 이후: 회원 6명·1코트는 일반", () => {
  const players = members(6);
  const result = ladderEligibility(meeting("2027-01-08", players, ["1번"]), players);
  assert.equal(result.ok, false);
  assert.equal(result.reason, "1코트라 일반 경기로 기록됩니다");
});

test("기준일 이후: 회원 6명·2코트는 래더", () => {
  const players = members(6);
  assert.equal(ladderEligibility(meeting("2027-01-08", players, two), players).ok, true);
});

test("코트와 회원이 모두 모자라면 둘 다 알림", () => {
  const players = members(4);
  assert.equal(ladderEligibility(meeting("2027-02-01", players, ["1번"]), players).reason, "1코트·회원 4명이라 일반 경기로 기록됩니다");
});

test("보관한 회원도 회원으로 센다", () => {
  const players = [...members(4), member("a1", { archived: true }), member("a2", { archived: true })];
  assert.equal(ladderEligibility(meeting("2027-01-08", players, two), players).ok, true);
});

test("게스트 수는 영향 없음", () => {
  const few = [...members(5), ...guests(10)];
  assert.equal(ladderEligibility(meeting("2027-01-08", few, two), few).ok, false);
  const enough = [...members(6), ...guests(0)];
  const more = [...members(6), ...guests(10)];
  assert.equal(ladderEligibility(meeting("2027-01-08", enough, two), enough).ok, true);
  assert.equal(ladderEligibility(meeting("2027-01-08", more, two), more).ok, true);
});

test("공개 데이터처럼 kind 없이 is_guest만 있어도 회원을 센다", () => {
  const players = [...members(5).map(({ kind, ...rest }) => ({ ...rest, is_guest: false })), { id: "g1", nickname: "g1", is_guest: true, start_rating: 1000 }];
  assert.equal(ladderEligibility(meeting("2027-01-08", players, two), players).ok, false);
  const six = [...players, { id: "m6", nickname: "m6", is_guest: false, start_rating: 1000 }];
  assert.equal(ladderEligibility(meeting("2027-01-08", six, two), six).ok, true);
});

test("명단에 같은 선수가 두 번 있어도 한 명으로 센다", () => {
  const players = members(5);
  const m = { ...meeting("2027-01-08", players, two), roster: [...players.map(p => p.id), "m1"] };
  assert.equal(ladderEligibility(m, players).ok, false);
});

const game = (id, ids, extra = {}) => ({ id, meeting_id: "x", round: 1, court: "1번", a1: ids[0], a2: ids[1], b1: ids[2], b2: ids[3], mode: "ladder", canceled: false, ...extra });

test("명단엔 회원 4명이지만 경기엔 회원 6명이 나오면 래더(명단을 덜 채운 모임)", () => {
  const players = members(6);
  const m = meeting("2027-01-08", players.slice(0, 4), two);
  const played = [game("a", ["m1", "m2", "m3", "m4"]), game("b", ["m5", "m6", "m1", "m2"], { round: 2 })];
  assert.equal(ladderEligibility(m, players).ok, false);
  assert.equal(ladderEligibility(m, players, played).ok, true);
  assert.equal(effectiveMode(played[0], m, players, played), "ladder");
});

test("취소된 경기와 게스트, 명단과 겹치는 선수는 한 번만 센다", () => {
  const players = [...members(6), ...guests(2)];
  const m = meeting("2027-01-08", players.slice(0, 4), two);
  const canceled = [game("a", ["m1", "m2", "m3", "m4"]), game("b", ["m5", "m6", "m1", "m2"], { canceled: true })];
  assert.equal(ladderEligibility(m, players, canceled).ok, false);
  const withGuests = [game("a", ["m1", "m2", "m3", "m4"]), game("b", ["m5", "g1", "g2", "m1"])];
  assert.equal(ladderEligibility(m, players, withGuests).reason, "회원 5명이라 일반 경기로 기록됩니다");
});

test("회원 4명일 때 래더로 저장한 경기는 경기 추가로 회원 6명이 되면 앞 경기도 래더로 반영", () => {
  const players = members(6);
  const m = meeting("2027-01-08", players.slice(0, 4), two, "mt");
  const first = { ...game("k1", ["m1", "m2", "m3", "m4"]), meeting_id: "mt", score_a: 6, score_b: 2 };
  const second = { ...game("k2", ["m5", "m6", "m1", "m2"], { round: 2 }), meeting_id: "mt", score_a: 6, score_b: 4 };
  const before = calculateRatingDetails({ players, meetings: [m], matches: [first] });
  assert.equal(first.mode, "ladder"); // 저장값은 그대로 래더
  assert.equal(before.ratings.find(r => r.id === "m1").matches, 0); // 회원 4명이라 계산에서만 일반
  const after = calculateRatingDetails({ players, meetings: [m], matches: [first, second] });
  assert.equal(after.ratings.find(r => r.id === "m1").matches, 2);
  assert.equal(after.ratings.find(r => r.id === "m3").matches, 1);
  assert.ok(after.ratings.find(r => r.id === "m1").rating > 1000);
});

test("modeResolver·계산·페어·이력도 경기에 나온 회원을 센다", () => {
  const players = members(6);
  const m = meeting("2027-01-08", players.slice(0, 4), two, "mt");
  const matches = [
    { ...game("k1", ["m1", "m2", "m3", "m4"]), meeting_id: "mt", score_a: 6, score_b: 2 },
    { ...game("k2", ["m5", "m6", "m1", "m2"], { round: 2 }), meeting_id: "mt", score_a: 6, score_b: 4 }
  ];
  const data = { players, meetings: [m], matches };
  assert.equal(calculateRatingDetails(data).ratings.find(r => r.id === "m1").matches, 2);
  assert.equal(playerHistory(data, "m1", "ladder").length, 2);
  assert.ok(pairStats(data).length > 0);
});

test("effectiveMode: 저장값이 ladder여도 조건 미달이면 casual, 일반은 항상 casual", () => {
  const players = members(5);
  const m = meeting("2027-01-08", players, two);
  assert.equal(effectiveMode({ mode: "ladder" }, m, players), "casual");
  assert.equal(effectiveMode({ mode: "casual" }, m, players), "casual");
  const ok = meeting("2027-01-08", members(6), two);
  assert.equal(effectiveMode({ mode: "ladder" }, ok, members(6)), "ladder");
  assert.equal(effectiveMode({ mode: "casual" }, ok, members(6)), "casual");
  assert.equal(effectiveMode({ mode: "ladder" }, undefined, players), "ladder");
});

// 같은 경기(m1·m2 vs m3·m4, 6:2)를 날짜·조건만 바꿔 계산한다.
function run(date, players, courts) {
  const m = meeting(date, players, courts, "mt");
  const matches = [{ id: "k1", meeting_id: "mt", round: 1, court: "1번", a1: "m1", a2: "m2", b1: "m3", b2: "m4", score_a: 6, score_b: 2, mode: "ladder" }];
  return { data: { players, meetings: [m], matches }, details: calculateRatingDetails({ players, meetings: [m], matches }) };
}
const ratingOf = (details, id) => details.ratings.find(r => r.id === id);

test("기준일 전 모임은 회원 3명·1코트여도 래더 반영(점수가 움직임)", () => {
  const players = members(4); // 4명이지만 기준일 전이라 조건 없음
  const { details } = run("2026-12-31", players, ["1번"]);
  assert.ok(ratingOf(details, "m1").rating > 1000);
  assert.ok(ratingOf(details, "m3").rating < 1000);
  assert.equal(ratingOf(details, "m1").matches, 1);
});

test("기준일 이후 회원 5명은 미반영, 6명·1코트도 미반영, 6명·2코트는 반영", () => {
  const five = run("2027-01-08", members(5), two).details;
  assert.equal(ratingOf(five, "m1").rating, 1000);
  assert.equal(ratingOf(five, "m1").matches, 0);
  const oneCourt = run("2027-01-08", members(6), ["1번"]).details;
  assert.equal(ratingOf(oneCourt, "m1").rating, 1000);
  const ok = run("2027-01-08", members(6), two).details;
  assert.ok(ratingOf(ok, "m1").rating > 1000);
});

test("미달 모임에서도 타이브레이크 같은 기록(clutch)은 그대로 센다", () => {
  const players = members(5);
  const m = meeting("2027-01-08", players, two, "mt");
  const matches = [{ id: "k1", meeting_id: "mt", round: 1, court: "1번", a1: "m1", a2: "m2", b1: "m3", b2: "m4", score_a: 6, score_b: 6, tiebreak_points: 5, mode: "ladder" }];
  const details = calculateRatingDetails({ players, meetings: [m], matches });
  assert.equal(ratingOf(details, "m1").matches, 0);
});

test("positions: 미달 모임은 pairStats에서 빠지고 playerHistory 래더 필터에서도 빠진다", () => {
  const low = run("2027-01-08", members(5), two).data;
  assert.equal(pairStats(low).length, 0);
  assert.equal(playerHistory(low, "m1", "ladder").length, 0);
  assert.equal(playerHistory(low, "m1", "casual").length, 1);
  assert.equal(playerHistory(low, "m1", "all").length, 1);
  const ok = run("2027-01-08", members(6), two).data;
  assert.equal(playerHistory(ok, "m1", "ladder").length, 1);
  assert.equal(playerHistory(ok, "m1", "casual").length, 0);
});

test("기준일 전 데이터는 저장된 mode 그대로(회원 수·코트 무관)", () => {
  const old = run("2026-12-17", members(4), ["1번"]).data;
  assert.equal(playerHistory(old, "m1", "ladder").length, 1);
});
