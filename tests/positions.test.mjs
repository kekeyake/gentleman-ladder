import test from "node:test";
import assert from "node:assert/strict";
import { frequentOpponents, myMatches, ladderYears, ladderQuarters, yearlyWins } from "../positions.js";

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

const mine = (matches, player = "a") => myMatches({ matches }, "m1", player);
const at = (round, teamA, teamB, a = null, b = null, extra = {}) => match(teamA, teamB, a, b, { round, ...extra });

test("다음 경기: A팀·B팀 어느 쪽이든 파트너와 상대를 돌려준다", () => {
  const first = mine([at(1, ["a", "b"], ["c", "d"])]).next;
  assert.deepEqual([first.partner, first.opponents], ["b", ["c", "d"]]);
  const second = mine([at(1, ["c", "d"], ["b", "a"])]).next;
  assert.deepEqual([second.partner, second.opponents], ["b", ["c", "d"]]);
});

test("다음 경기: 취소 경기는 빼고, 순서가 섞여 있어도 가장 앞 순서를 고른다", () => {
  const result = mine([
    at(3, ["a", "b"], ["c", "d"]), at(1, ["a", "b"], ["c", "d"], null, null, { canceled: true }),
    at(2, ["a", "c"], ["b", "d"])
  ]);
  assert.equal(result.next.match.round, 2);
});

test("다음 경기: 중간 순서를 쉬어도 내 다음 순서로 건너뛴다", () => {
  const result = mine([
    at(1, ["a", "b"], ["c", "d"], 6, 2), at(2, ["c", "d"], ["e", "f"]), at(3, ["a", "e"], ["c", "f"])
  ]);
  assert.equal(result.next.match.round, 3);
});

test("다음 경기: 모두 끝나면 승·무·패, 다른 모임 경기는 세지 않는다", () => {
  const result = mine([
    at(1, ["a", "b"], ["c", "d"], 6, 2), at(2, ["c", "d"], ["a", "b"], 6, 3), at(3, ["a", "c"], ["b", "d"], 5, 5),
    at(4, ["a", "b"], ["c", "d"], null, null, { meeting_id: "m2" })
  ]);
  assert.equal(result.next, null);
  assert.deepEqual([result.wins, result.draws, result.losses], [1, 1, 1]);
});

test("다음 경기: 내 경기가 없으면 null", () => {
  assert.equal(mine([at(1, ["c", "d"], ["e", "f"])]), null);
  assert.equal(mine([at(1, ["a", "b"], ["c", "d"], null, null, { canceled: true })]), null);
});

// 연도별 전적: 2027년부터는 래더 조건(코트 2면·회원 6명)이 있어 모임에 둘 다 채운다.
const day = (id, meeting_date, extra = {}) => ({ id, meeting_date, starts_at: "20:00", roster: [..."abcdef"], courts: ["1코트", "2코트"], ...extra });
const years = [day("y26", "2026-12-31"), day("y27", "2027-01-01"), day("small", "2027-01-08", { courts: ["1코트"] })];
const on = (meeting_id, teamA, teamB, a, b, extra = {}) => match(teamA, teamB, a, b, { meeting_id, ...extra });
const season = matches => ({ players, meetings: years, matches });
const ids = players.map(item => item.id);
const table = (matches, year) => yearlyWins(season(matches), ids, year).map(r => [r.id, r.rank, r.wins, r.draws, r.losses, r.rate]);

test("연도: 12월 31일과 1월 1일은 다른 해이고 최신순", () => {
  const matches = [on("y26", ["a", "b"], ["c", "d"], 6, 2), on("y27", ["a", "b"], ["c", "d"], 2, 6)];
  assert.deepEqual(ladderYears(season(matches)), ["2027", "2026"]);
  assert.deepEqual(table(matches, "2026")[0], ["a", 1, 1, 0, 0, 100]);
  assert.deepEqual(table(matches, "2027")[0], ["c", 1, 1, 0, 0, 100]);
});

test("연도: 취소·미입력·일반·조건 미달 모임 경기는 세지 않고, 기록이 없으면 빈 목록", () => {
  const matches = [
    on("y27", ["a", "b"], ["c", "d"], 6, 2, { canceled: true }),
    on("y27", ["a", "b"], ["c", "d"], null, null),
    on("y27", ["a", "b"], ["c", "d"], 6, 2, { mode: "casual" }),
    on("small", ["a", "b"], ["c", "d"], 6, 2)
  ];
  assert.deepEqual(ladderYears(season(matches)), []);
  assert.deepEqual(table(matches, "2027"), []);
  assert.deepEqual(ladderYears(season([])), []);
});

test("연도: 승수가 같으면 공동 순위이고 그 안에서는 승률, 이름순. 그 해 경기가 없으면 뺀다", () => {
  const matches = [
    on("y27", ["b", "a"], ["c", "d"], 6, 2),
    on("y27", ["a", "e"], ["c", "f"], 2, 6),
    on("y26", ["g", "old"], ["e", "f"], 6, 2)
  ];
  // a 1승1패, b 1승, c·f 1승(c는 1패 더). e는 1패, d는 1패.
  assert.deepEqual(table(matches, "2027").map(([id, rank]) => [id, rank]),
    [["b", 1], ["f", 1], ["a", 1], ["c", 1], ["d", 5], ["e", 5]]);
});

test("연도: 무승부만 있으면 0승 0패, 승률 없음", () => {
  const matches = [on("y27", ["a", "b"], ["c", "d"], 5, 5)];
  assert.deepEqual(table(matches, "2027")[0], ["a", 1, 0, 1, 0, null]);
});

// 분기: 모임 날짜의 경계를 보려고 분기 앞뒤 날짜를 만든다.
const quarterDays = ["2027-01-01", "2027-03-31", "2027-04-01", "2027-09-30", "2027-10-01", "2027-12-31", "2028-01-01"];
const quarterData = matches => ({ players, meetings: quarterDays.map(date => day(date, date)), matches });
const win = (date, extra) => on(date, ["a", "b"], ["c", "d"], 6, 2, extra);
const mineIn = (data, year, quarter) => yearlyWins(data, ["a"], year, quarter)[0];

test("분기: 3/31과 4/1, 12/31과 1/1 경계, 다른 해의 같은 분기는 섞이지 않는다", () => {
  const data = quarterData(quarterDays.map(date => win(date)));
  assert.deepEqual(ladderQuarters(data, "2027"), [1, 2, 3, 4]);
  assert.deepEqual(ladderQuarters(data, "2028"), [1]);
  assert.deepEqual([1, 2, 3, 4].map(quarter => mineIn(data, "2027", quarter).wins), [2, 1, 1, 2]);
  assert.equal(mineIn(data, "2028", 1).wins, 1);
});

test("분기: 네 분기의 승·무·패 합은 연간과 같고, 분기를 안 주면 연간이다", () => {
  const data = quarterData([
    win("2027-01-01"), on("2027-04-01", ["a", "b"], ["c", "d"], 2, 6),
    on("2027-09-30", ["a", "b"], ["c", "d"], 5, 5), win("2027-12-31"), win("2028-01-01")
  ]);
  const sum = key => ladderQuarters(data, "2027").reduce((total, quarter) => total + mineIn(data, "2027", quarter)[key], 0);
  assert.deepEqual(["wins", "draws", "losses"].map(sum), [2, 1, 1]);
  assert.deepEqual(["wins", "draws", "losses"].map(key => mineIn(data, "2027")[key]), [2, 1, 1]);
});

test("분기: 취소·미입력·일반·조건 미달 경기만 있는 분기와 기록 없는 분기는 빠진다", () => {
  const data = {
    players, meetings: [day("f", "2027-02-01"), day("s", "2027-05-01", { courts: ["1코트"] })],
    matches: [on("f", ["a", "b"], ["c", "d"], 6, 2, { canceled: true }), on("f", ["a", "b"], ["c", "d"], null, null),
      on("f", ["a", "b"], ["c", "d"], 6, 2, { mode: "casual" }), on("s", ["a", "b"], ["c", "d"], 6, 2)]
  };
  assert.deepEqual(ladderQuarters(data, "2027"), []);
  assert.deepEqual(yearlyWins(data, ids, "2027", 1), []);
  assert.deepEqual(ladderQuarters(quarterData([win("2027-04-01")]), "2027"), [2]);
  assert.deepEqual(yearlyWins(quarterData([win("2027-04-01")]), ids, "2027", 3), []);
});
