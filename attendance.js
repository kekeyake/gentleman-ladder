// 출석 집계(순수 모듈). 공개(shared)되고 마감됐고 취소되지 않은 모임만(비공개 모임은 회원 화면에 오지 않는다), 모임 수와 참석 수 모두 날짜 단위로 센다.
export const ATTENDANCE_FROM = "2026-11-05";

// 첫 기간은 2026-11-05(앱에 없던 11월 모임도 출석만 기록으로 넣는다)~2027-12-31, 2028년부터는 해마다 1월 1일~12월 31일.
export function attendancePeriod(today) {
  const year = Number(String(today).slice(0, 4));
  return year < 2028 ? { from: ATTENDANCE_FROM, to: "2027-12-31" } : { from: `${year}-01-01`, to: `${year}-12-31` };
}

// 경기가 있는 모임은 경기에 나온 사람, 없는 모임은 참가 명단이 출석이다.
export function attendanceRanking({ players, meetings, matches }, today) {
  const { from, to } = attendancePeriod(today);
  const played = new Map();
  for (const match of matches) {
    if (match.canceled) continue;
    const ids = played.get(match.meeting_id) ?? played.set(match.meeting_id, new Set()).get(match.meeting_id);
    for (const id of [match.a1, match.a2, match.b1, match.b2]) ids.add(id);
  }
  const dates = new Set();
  const attended = new Map();
  for (const meeting of meetings) {
    const date = meeting.meeting_date;
    if (!meeting.shared || !meeting.closed || meeting.cancellation_reason || date < from || date > to) continue;
    dates.add(date);
    for (const id of played.get(meeting.id) ?? meeting.roster ?? []) {
      (attended.get(id) ?? attended.set(id, new Set()).get(id)).add(date);
    }
  }
  const rows = players
    .filter(player => !player.archived && player.kind !== "guest" && player.is_guest !== true)
    .map(player => {
      const days = [...attended.get(player.id) ?? []].sort();
      return { id: player.id, nickname: player.nickname, count: days.length, last: days.at(-1) ?? null };
    })
    .sort((a, b) => b.count - a.count || a.nickname.localeCompare(b.nickname, "ko"));
  let rank = 0;
  rows.forEach((row, index) => {
    if (row.count !== rows[index - 1]?.count) rank = index + 1;
    row.rank = row.count ? rank : null;
  });
  return { from, total: dates.size, rows };
}

// 예정 모임: 공개됐고 마감 전이며 취소되지 않았고 취소되지 않은 경기가 없다(대진이 모두 취소된 일반 모임도 해당).
export const isPlannedMeeting = (meeting, matches) => Boolean(meeting.shared) && !meeting.closed && !meeting.cancellation_reason &&
  !matches.some(match => match.meeting_id === meeting.id && !match.canceled);

// 예정·확정은 모임 시각(한국 시간)으로 나눈다. 기기 시간대와 상관없고 "20:00", "20:00:00" 둘 다 받는다.
const meetingTime = (date, time) => Date.parse(`${date}T${String(time).slice(0, 5)}:00+09:00`);
export const hasStarted = (meeting, now = Date.now()) => now >= meetingTime(meeting.meeting_date, meeting.starts_at);
export const hasEnded = (meeting, now = Date.now()) => now >= meetingTime(meeting.meeting_date, meeting.ends_at);

// 처음 보여줄 모임: 오늘 이후 가장 가까운 모임, 없으면 취소되지 않은 가장 최근 모임(그것도 없으면 취소 모임).
// 회원 화면(member)은 오늘 이후의 취소 공지도 후보이고, 같은 날짜면 진행하는 모임을 먼저 고른다.
export function defaultMeetingId(meetings, today, member = false) {
  const off = meeting => Number(Boolean(meeting.cancellation_reason));
  const order = [...meetings].sort((a, b) => a.meeting_date.localeCompare(b.meeting_date) || off(a) - off(b) ||
    String(a.starts_at ?? "").localeCompare(String(b.starts_at ?? "")));
  const active = order.filter(meeting => !off(meeting));
  const next = (member ? order : active).find(meeting => meeting.meeting_date >= today);
  return (next ?? active.at(-1) ?? order.at(-1))?.id ?? null;
}
