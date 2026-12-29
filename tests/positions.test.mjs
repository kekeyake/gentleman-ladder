import test from "node:test";
import assert from "node:assert/strict";
import { frequentOpponents } from "../positions.js";

const member = (id, extra = {}) => ({ id, nickname: id, kind: "member", archived: false, ...extra });
const players = [..."abcdef"].map(id => member(id)).concat(member("g", { kind: "guest" }), member("old", { archived: true }));
const meetings = [
  { id: "m1", meeting_date: "2026-12-01", starts_at: "20:00", roster: [], courts: ["1코트"] },
  { id: "m2", meeting_date: "2026-12-08", starts_at: "20:00", roster: [], courts: ["1코트"] }
];
let count = 0;
const match = (teamA, teamB, a, b, extra = {}) => ({
  id: "k" + String(++count).padStart(3, "0"), meeting_id: "m1", round: 1, mode: "ladder", canceled: false,
  a1: teamA[0], a2: teamA[1], b1: teamB[0], b2: teamB[1], score_a: a, score_b: b, ...extra
});
const run = (matches, player = "a", list = players) => frequentOpponents({ players: list, meetings, matches }, player);
const brief = result => result.map(({ id, wins, losses, draws }) => [id, wins, losses, draws]);

test("A팀·B팀 어느 쪽이든 보는 선수 기준의 승패, 상대 두 명에게 각각 1경기", () => {
  const result = run([match(["a", "b"], ["c", "d"], 6, 2), match(["c", "d"], ["b", "a"], 6, 3)]);
  assert.deepEqual(brief(result).sort(), [["c", 1, 1, 0], ["d", 1, 1, 0]]);
});

test("무승부는 따로 센다", () => {
  const result = run([match(["a", "b"], ["c", "d"], 5, 5), match(["a", "b"], ["c", "d"], 6, 2)]);
  assert.deepEqual(brief(result)[0], ["c", 1, 0, 1]);
});

test("취소·점수 미입력·일반 경기는 세지 않는다", () => {
  const base = match(["a", "b"], ["c", "d"], 6, 2);
  assert.deepEqual(run([
    base,
    match(["a", "b"], ["c", "d"], 6, 2, { canceled: true }),
    match(["a", "b"], ["c", "d"], null, null),
    match(["a", "b"], ["c", "d"], 6, 2, { mode: "casual" })
  ]), []);
});

test("게스트·보관 회원 상대는 빼고, 게스트 프로필은 비운다", () => {
  const matches = [match(["a", "b"], ["g", "old"], 6, 2), match(["a", "b"], ["g", "old"], 6, 2)];
  assert.deepEqual(run(matches), []);
  assert.deepEqual(run(matches, "g"), []);
});

test("회원 화면 데이터(is_guest)도 게스트를 뺀다", () => {
  const list = [{ id: "a", is_guest: false }, { id: "c", is_guest: false }, { id: "g", is_guest: true }];
  const matches = [match(["a", "b"], ["c", "g"], 6, 2), match(["a", "b"], ["c", "g"], 6, 2)];
  assert.deepEqual(run(matches, "a", list).map(item => item.id), ["c"]);
  assert.deepEqual(run(matches, "g", list), []);
});

test("1경기 상대는 빠진다", () => {
  const result = run([match(["a", "b"], ["c", "d"], 6, 2), match(["a", "b"], ["c", "e"], 6, 2)]);
  assert.deepEqual(result.map(item => item.id), ["c"]);
});

test("많이 만난 순, 같으면 최근에 만난 순", () => {
  const result = run([
    match(["a", "b"], ["c", "d"], 6, 2, { meeting_id: "m1" }),
    match(["a", "b"], ["c", "d"], 6, 2, { meeting_id: "m1", round: 2 }),
    match(["a", "b"], ["e", "f"], 6, 2, { meeting_id: "m2" }),
    match(["a", "b"], ["e", "f"], 6, 2, { meeting_id: "m2", round: 2 }),
    match(["a", "b"], ["d", "g"], 6, 2, { meeting_id: "m1", round: 3 })
  ]);
  assert.deepEqual(result.map(item => item.id), ["d", "e", "f", "c"]);
});
