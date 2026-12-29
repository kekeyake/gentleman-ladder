import test from "node:test";
import assert from "node:assert/strict";
import { calculateRatingDetails } from "../rating.js?v=rating-v15";
import { resultSummary, resultText } from "../result.js";

const member = (id, start = 1000) => ({ id, nickname: id, kind: "member", archived: false, start_rating: start });
const guest = id => ({ id, nickname: id, kind: "guest", archived: false, start_rating: 1000 });
const meeting = (extra = {}) => ({ id: "m", meeting_date: "2026-12-20", starts_at: "09:00", courts: ["1코트"], roster: [], closed: true, cancellation_reason: null, ...extra });
const match = (id, round, [a1, a2], [b1, b2], score_a, score_b, extra = {}) =>
  ({ id, meeting_id: "m", round, court: "1코트", a1, a2, b1, b2, score_a, score_b, mode: "ladder", canceled: false, ...extra });
const strongWeak = () => [member("s1", 1200), member("s2", 1200), member("w1", 900), member("w2", 900)];
const summary = (players, matches, extra) => resultSummary({ players, meetings: [meeting(extra)], matches }, "m");
const names = list => list.map(item => item.name);

test("rating.js: expected 칸을 더해도 레이팅·변동 값은 그대로", () => {
  const players = [member("a", 1100), member("b", 1050), member("c", 950), member("d", 900)];
  const { ratings, changes } = calculateRatingDetails({
    players, meetings: [meeting()],
    matches: [match("k1", 1, ["a", "b"], ["c", "d"], 3, 6), match("k2", 2, ["a", "b"], ["c", "d"], 6, 5, { tiebreak_points: 4 })]
  });
  assert.deepEqual(ratings.map(r => [r.id, r.rating, r.rd]), [
    ["a", 1106.4703870247272, 264.32332859992965], ["b", 1056.4703870247272, 264.32332859992965],
    ["c", 943.5296129752728, 264.32332859992965], ["d", 893.5296129752728, 264.32332859992965]]);
  assert.deepEqual([...changes].map(([id, record]) => [id, Object.values(record).map(change => change.delta)]), [
    ["k1", [-245.17916331899906, -245.17916331899906, 245.17916331899906, 245.17916331899906]],
    ["k2", [251.64955034372625, 251.64955034372625, -251.64955034372625, -251.64955034372625]]]);
  const { a, c } = changes.get("k1");
  assert.ok(a.expected > 0.5 && Math.abs(a.expected + c.expected - 1) < 0.01);
});

test("모든 항목: 업셋과 타이브레이크가 다른 경기", () => {
  const result = summary(strongWeak(), [
    match("k1", 1, ["s1", "s2"], ["w1", "w2"], 3, 6),
    match("k2", 2, ["s1", "w1"], ["s2", "w2"], 6, 5, { tiebreak_points: 3 })
  ]);
  assert.equal(result.date, "2026-12-20");
  assert.equal(result.games, 2);
  assert.equal(result.people, 4);
  assert.equal(result.upset.tiebreak, false);
  assert.ok(result.upset.percent < 40);
  assert.deepEqual(result.upset.teams.map(team => [names(team.players), team.score, team.won]), [[["w1", "w2"], 6, true], [["s1", "s2"], 3, false]]);
  assert.deepEqual(result.tiebreak.teams.map(team => [team.score, team.points]), [[6, null], [5, 3]]);
});

test("업셋 없음·타이브레이크 없음", () => {
  const result = summary(strongWeak(), [match("k1", 1, ["s1", "s2"], ["w1", "w2"], 6, 2)]);
  assert.equal(result.upset, null);
  assert.equal(result.tiebreak, null);
  assert.deepEqual(names(result.risers.players), ["s1", "s2"]);
});

test("업셋과 타이브레이크가 같은 경기면 업셋 한 칸", () => {
  const result = summary(strongWeak(), [match("k1", 1, ["s1", "s2"], ["w1", "w2"], 5, 6, { tiebreak_points: 7 })]);
  assert.equal(result.upset.tiebreak, true);
  assert.equal(result.tiebreak, null);
  assert.deepEqual(result.upset.teams.map(team => team.points), [null, 7]);
});

test("타이브레이크는 진 팀 포인트가 가장 높은 한 경기", () => {
  const four = ["a", "b", "c", "d"].map(id => member(id));
  const result = summary(four, [
    match("k1", 1, ["a", "b"], ["c", "d"], 6, 5, { tiebreak_points: 2 }),
    match("k2", 2, ["a", "c"], ["b", "d"], 5, 6, { tiebreak_points: 9 })
  ]);
  assert.deepEqual(names(result.tiebreak.teams[0].players), ["b", "d"]);
  assert.equal(result.tiebreak.teams[1].points, 9);
});

test("업셋: 시간 종료는 빼고, 여럿이면 예상 승률이 가장 낮은 경기", () => {
  const players = [...strongWeak(), member("x1", 1100), member("x2", 1100), member("y1", 1000), member("y2", 1000)];
  const timed = summary(players, [match("k1", 1, ["s1", "s2"], ["w1", "w2"], 2, 4)]);
  assert.equal(timed.upset, null);
  const two = summary(players, [
    match("k1", 1, ["x1", "x2"], ["y1", "y2"], 2, 6),
    match("k2", 1, ["s1", "s2"], ["w1", "w2"], 4, 6, { court: "2코트" })
  ]);
  assert.deepEqual(names(two.upset.teams[0].players), ["w1", "w2"]);
});

test("동률이면 함께, 오른 사람이 없으면 뺀다", () => {
  const four = ["a", "b", "c", "d"].map(id => member(id));
  const tied = summary(four, [match("k1", 1, ["a", "b"], ["c", "d"], 6, 2)]);
  assert.deepEqual(names(tied.risers.players), ["a", "b"]);
  assert.ok(tied.risers.delta > 0);
  assert.equal(summary(four, [match("k1", 1, ["a", "b"], ["c", "d"], 5, 5)]).risers, null);
});

test("최대 상승은 그날 변동의 합", () => {
  const four = ["a", "b", "c", "d"].map(id => member(id));
  const result = summary(four, [
    match("k1", 1, ["a", "b"], ["c", "d"], 6, 2),
    match("k2", 2, ["a", "c"], ["b", "d"], 6, 2)
  ]);
  assert.deepEqual(names(result.risers.players), ["a"]);
});

test("일반 모임은 레이팅 항목 없이 전적과 타이브레이크만", () => {
  const result = summary(strongWeak(), [match("k1", 1, ["s1", "s2"], ["w1", "w2"], 5, 6, { mode: "casual", tiebreak_points: 5 })]);
  assert.equal(result.risers, null);
  assert.equal(result.upset, null);
  assert.equal(result.tiebreak.teams[1].points, 5);
  assert.equal(result.records.length, 4);
});

test("취소·점수 미입력 경기는 세지 않는다", () => {
  const result = summary(strongWeak(), [
    match("k1", 1, ["s1", "s2"], ["w1", "w2"], 6, 2),
    match("k2", 2, ["s1", "s2"], ["w1", "w2"], 2, 6, { canceled: true }),
    match("k3", 3, ["s1", "s2"], ["w1", "w2"], null, null)
  ]);
  assert.equal(result.games, 1);
  assert.equal(result.upset, null);
  assert.deepEqual(result.records[0], { name: "s1", guest: false, wins: 1, losses: 0, draws: 0 });
});

test("게스트는 상승·전적에서 빼고, 인원과 경기 이름에는 남긴다", () => {
  const players = [member("a"), member("b"), guest("g"), member("d")];
  const result = summary(players, [match("k1", 1, ["g", "a"], ["b", "d"], 6, 5, { tiebreak_points: 1 })]);
  assert.equal(result.people, 4);
  assert.deepEqual(names(result.risers.players), ["a"]);
  assert.deepEqual(names(result.records), ["a", "b", "d"]);
  assert.deepEqual(result.tiebreak.teams[0].players[0], { name: "g", guest: true });
});

test("회원 화면 데이터(is_guest)도 게스트를 뺀다", () => {
  const players = [{ id: "a", nickname: "a", is_guest: false }, { id: "b", nickname: "b", is_guest: false }, { id: "g", nickname: "g", is_guest: true }, { id: "d", nickname: "d", is_guest: false }];
  const result = summary(players, [match("k1", 1, ["g", "a"], ["b", "d"], 6, 2)]);
  assert.deepEqual(names(result.records), ["a", "b", "d"]);
});

test("마감 전·취소 모임, 결과 없는 모임은 카드가 없다", () => {
  const played = [match("k1", 1, ["s1", "s2"], ["w1", "w2"], 6, 2)];
  assert.equal(summary(strongWeak(), played, { closed: false }), null);
  assert.equal(summary(strongWeak(), played, { cancellation_reason: "비" }), null);
  assert.equal(summary(strongWeak(), []), null);
});

test("대체 텍스트: 있는 항목만 카드 순서로", () => {
  const full = resultText(summary(strongWeak(), [match("k1", 1, ["s1", "s2"], ["w1", "w2"], 5, 6, { tiebreak_points: 7 })]));
  assert.match(full, /^12월 20일 모임 결과\. 1경기, 4명 참가\. 레이팅 최대 상승 w1, w2 \+\d+\. 타이브레이크 업셋 w1, w2 6 대 s1, s2 5\(7\), 이긴 팀 예상 승률 \d+%\. 전적 /);
  const casual = resultText(summary(strongWeak(), [match("k1", 1, ["s1", "s2"], ["w1", "w2"], 6, 2, { mode: "casual" })]));
  assert.equal(casual, "12월 20일 모임 결과. 1경기, 4명 참가. 전적 s1 1승 0패, s2 1승 0패, w1 0승 1패, w2 0승 1패.");
});
