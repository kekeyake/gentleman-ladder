import test from "node:test";
import assert from "node:assert/strict";
import { attendancePeriod, attendanceRanking, isPlannedMeeting, defaultMeetingId, hasStarted, hasEnded } from "../attendance.js";

const players = ["가", "나", "다", "라", "마"].map(id => ({ id, nickname: id, kind: "member", archived: false }));
const meeting = (id, date, roster, extra = {}) => ({ id, meeting_date: date, roster, closed: true, shared: true, ...extra });
const match = (meeting_id, [a1, a2, b1, b2], canceled = false) => ({ meeting_id, a1, a2, b1, b2, canceled });
const run = (meetings, matches = [], today = "2027-06-01", list = players) =>
  attendanceRanking({ players: list, meetings, matches }, today);
const counts = result => Object.fromEntries(result.rows.map(row => [row.id, row.count]));

test("기간: 첫 기간과 2028년부터", () => {
  assert.deepEqual(attendancePeriod("2026-11-05"), { from: "2026-11-05", to: "2027-12-31" });
  assert.deepEqual(attendancePeriod("2027-12-31"), { from: "2026-11-05", to: "2027-12-31" });
  assert.deepEqual(attendancePeriod("2028-01-01"), { from: "2028-01-01", to: "2028-12-31" });
});

test("시작일 전 모임은 빼고 시작일부터 센다", () => {
  const result = run([meeting("x", "2026-11-04", ["가"]), meeting("y", "2026-11-05", ["나"])]);
  assert.equal(result.total, 1);
  assert.equal(counts(result)["가"], 0);
  assert.equal(counts(result)["나"], 1);
});

test("2027-12-31과 2028-01-01 경계", () => {
  const meetings = [meeting("x", "2027-12-31", ["가"]), meeting("y", "2028-01-01", ["나"])];
  assert.equal(counts(run(meetings, [], "2027-12-31"))["가"], 1);
  assert.equal(counts(run(meetings, [], "2027-12-31"))["나"], 0);
  assert.equal(counts(run(meetings, [], "2028-01-01"))["가"], 0);
  assert.equal(counts(run(meetings, [], "2028-01-01"))["나"], 1);
});

test("비공개 모임은 세지 않는다", () => {
  const result = run([meeting("x", "2027-01-02", ["가"], { shared: false })]);
  assert.equal(result.total, 0);
  assert.equal(counts(result)["가"], 0);
});

test("취소 모임과 마감 전 모임은 세지 않는다", () => {
  const result = run([
    meeting("x", "2027-01-02", ["가"], { cancellation_reason: "우천" }),
    meeting("y", "2027-01-03", ["가"], { closed: false })
  ]);
  assert.equal(result.total, 0);
  assert.equal(counts(result)["가"], 0);
});

test("경기가 있으면 뛴 사람만, 명단에만 있는 사람은 빼고 취소 경기는 무시", () => {
  const result = run([meeting("x", "2027-01-02", ["가", "나", "다", "라", "마"])],
    [match("x", ["가", "나", "다", "라"]), match("x", ["마", "가", "나", "다"], true)]);
  assert.equal(counts(result)["가"], 1);
  assert.equal(counts(result)["마"], 0);
});

test("경기가 없으면(모두 취소 포함) 참가 명단", () => {
  const result = run([meeting("x", "2027-01-02", ["마"]), meeting("y", "2027-01-03", ["가"])],
    [match("y", ["나", "다", "라", "마"], true)]);
  assert.equal(counts(result)["마"], 1);
  assert.equal(counts(result)["가"], 1);
  assert.equal(counts(result)["나"], 0);
});

test("같은 날 두 모임은 1회, 최근 참석일", () => {
  const result = run([meeting("x", "2027-01-02", ["가"]), meeting("y", "2027-01-02", ["가"]), meeting("z", "2027-01-09", ["나"])]);
  assert.equal(result.total, 2);
  assert.equal(counts(result)["가"], 1);
  assert.equal(result.rows.find(row => row.id === "가").last, "2027-01-02");
});

test("게스트와 보관 선수는 뺀다(운영 kind, 공개 is_guest)", () => {
  const list = [...players.slice(0, 1),
    { id: "g1", nickname: "g1", kind: "guest" }, { id: "g2", nickname: "g2", is_guest: true },
    { id: "old", nickname: "old", kind: "member", archived: true }];
  const result = run([meeting("x", "2027-01-02", ["가", "g1", "g2", "old"])], [], "2027-06-01", list);
  assert.deepEqual(result.rows.map(row => row.id), ["가"]);
});

test("동률은 같은 순위·이름순, 0회는 순위 없이 맨 아래", () => {
  const result = run([meeting("x", "2027-01-02", ["나", "가", "다"]), meeting("y", "2027-01-09", ["다"])]);
  assert.deepEqual(result.rows.map(row => [row.id, row.rank]),
    [["다", 1], ["가", 2], ["나", 2], ["라", null], ["마", null]]);
});

test("예정 모임: 공개·마감 전·취소 아님·취소되지 않은 경기 없음", () => {
  const base = meeting("x", "2027-01-07", [], { closed: false });
  assert.equal(isPlannedMeeting(base, []), true);
  assert.equal(isPlannedMeeting(base, [match("x", ["가", "나", "다", "라"], true)]), true);
  assert.equal(isPlannedMeeting(base, [match("x", ["가", "나", "다", "라"])]), false);
  assert.equal(isPlannedMeeting(base, [match("y", ["가", "나", "다", "라"])]), true);
  for (const extra of [{ shared: false }, { closed: true }, { cancellation_reason: "우천" }]) {
    assert.equal(isPlannedMeeting({ ...base, ...extra }, []), false);
  }
});

test("예정 모임은 확정 전에는 출석에 안 들어가고, 확정하면 온 사람만 늘어난다", () => {
  const planned = meeting("x", "2027-01-07", ["가", "나"], { closed: false });
  assert.equal(counts(run([planned]))["가"], 0);
  const confirmed = run([{ ...planned, roster: ["가"], closed: true }]);
  assert.equal(counts(confirmed)["가"], 1);
  assert.equal(counts(confirmed)["나"], 0);
});

test("첫 화면: 오늘 이후 가장 가까운 모임, 없으면 최근, 취소는 마지막 후보", () => {
  const m = (id, meeting_date, extra = {}) => ({ id, meeting_date, starts_at: "20:00", ...extra });
  const list = [m("past", "2027-01-07"), m("far", "2027-01-28"), m("near", "2027-01-21"), m("off", "2027-01-20", { cancellation_reason: "우천" })];
  assert.equal(defaultMeetingId(list, "2027-01-20"), "near");
  assert.equal(defaultMeetingId(list, "2027-01-21"), "near");
  assert.equal(defaultMeetingId(list, "2027-02-01"), "far");
  assert.equal(defaultMeetingId([list[0], list[3]], "2027-01-20"), "past");
  assert.equal(defaultMeetingId([list[3]], "2027-01-20"), "off");
  // 회원: 오늘 이후의 취소 공지도 후보, 같은 날짜면 진행하는 모임, 이후가 없으면 취소 아닌 최근 모임.
  assert.equal(defaultMeetingId(list, "2027-01-20", true), "off");
  assert.equal(defaultMeetingId([...list, m("same", "2027-01-20", { starts_at: "21:00" })], "2027-01-20", true), "same");
  assert.equal(defaultMeetingId(list, "2027-02-01", true), "far");
  assert.equal(defaultMeetingId([list[0], list[3]], "2027-01-21", true), "past");
  assert.equal(defaultMeetingId([list[3]], "2027-02-01", true), "off");
  assert.equal(defaultMeetingId([], "2027-01-20"), null);
});

test("모임 시각(한국 시간): 시작 전·정각·종료 정각·뒤, 기기 시간대와 형식에 상관없이", () => {
  const at = text => Date.parse(text + "+09:00");
  const saved = process.env.TZ;
  for (const zone of ["Asia/Seoul", "America/Los_Angeles", "Pacific/Kiritimati"]) {
    process.env.TZ = zone;
    for (const [starts_at, ends_at] of [["20:00", "22:00"], ["20:00:00", "22:00:00"]]) {
      const meeting = { meeting_date: "2026-12-31", starts_at, ends_at };
      const state = now => [hasStarted(meeting, at(now)), hasEnded(meeting, at(now))];
      assert.deepEqual(state("2026-12-30T23:00:00"), [false, false]);
      assert.deepEqual(state("2026-12-31T19:59:00"), [false, false]);
      assert.deepEqual(state("2026-12-31T20:00:00"), [true, false]);
      assert.deepEqual(state("2026-12-31T22:00:00"), [true, true]);
      assert.deepEqual(state("2026-12-31T22:01:00"), [true, true]);
      assert.deepEqual(state("2027-01-01T00:00:00"), [true, true]);
    }
  }
  if (saved === undefined) delete process.env.TZ; else process.env.TZ = saved;
});
