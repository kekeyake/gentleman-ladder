// 모임 결과 카드에 들어갈 내용을 고르는 순수 모듈. 그리기는 resultcard.js가 한다.
import { calculateRatingDetails, scoreKind } from "./rating.js?v=rating-v15";

const upsetBelow = 0.4;

// 마감됐고 취소되지 않았으며 점수가 있는 모임만. 해당 없는 항목은 null이다.
export function resultSummary(data, meetingId, details = calculateRatingDetails(data)) {
  const meeting = data.meetings.find(item => item.id === meetingId);
  if (!meeting?.closed || meeting.cancellation_reason) return null;
  const matches = data.matches
    .filter(match => match.meeting_id === meetingId && !match.canceled && match.score_a != null && match.score_b != null)
    .sort((a, b) => a.round - b.round || a.court.localeCompare(b.court, "ko", { numeric: true }) || a.id.localeCompare(b.id));
  if (!matches.length) return null;

  const byId = new Map(data.players.map(player => [player.id, player]));
  const person = id => {
    const player = byId.get(id);
    return { name: player?.nickname ?? "선수", guest: player?.kind === "guest" || player?.is_guest === true };
  };
  const byName = (a, b) => a.name.localeCompare(b.name, "ko");
  const played = new Set();
  const deltas = new Map();
  const records = new Map();
  let upset = null;
  let tiebreak = null;

  for (const match of matches) {
    const kind = scoreKind(match.score_a, match.score_b, match.tiebreak_points ?? null);
    const changes = details.changes.get(match.id); // 래더로 계산한 경기만 있다.
    for (const [ids, own, other] of [[[match.a1, match.a2], match.score_a, match.score_b], [[match.b1, match.b2], match.score_b, match.score_a]]) {
      for (const id of ids) {
        played.add(id);
        if (changes?.[id]) deltas.set(id, (deltas.get(id) ?? 0) + changes[id].delta);
        const record = records.get(id) ?? records.set(id, { wins: 0, losses: 0, draws: 0 }).get(id);
        record[own > other ? "wins" : own < other ? "losses" : "draws"]++;
      }
      const expected = changes?.[ids[0]]?.expected;
      if (own > other && kind !== "timed" && expected < upsetBelow && expected < (upset?.expected ?? 1)) upset = { match, expected };
    }
    if (kind === "tiebreak" && match.tiebreak_points > (tiebreak?.tiebreak_points ?? -1)) tiebreak = match;
  }

  // 이긴 팀을 위에 둔다. points는 타이브레이크에서 진 팀의 포인트다.
  const teams = match => [["a", match.score_a, match.score_b], ["b", match.score_b, match.score_a]]
    .map(([team, score, other]) => ({
      players: [match[team + "1"], match[team + "2"]].map(person), score, won: score > other,
      points: score < other ? match.tiebreak_points ?? null : null
    }))
    .sort((a, b) => b.score - a.score);

  // 참가 명단의 "오늘 점수 변동"과 같은 합이다. 화면에 같은 숫자로 보이면 동률로 친다.
  const rises = [...deltas].filter(([id]) => !person(id).guest && Math.round(deltas.get(id)) > 0);
  const top = Math.max(...rises.map(([, delta]) => Math.round(delta)));

  return {
    date: meeting.meeting_date,
    games: matches.length,
    people: played.size,
    risers: rises.length ? { delta: top, players: rises.filter(([, delta]) => Math.round(delta) === top).map(([id]) => person(id)).sort(byName) } : null,
    // 반올림해 40%로 보이지 않게 39%에서 멈춘다.
    upset: upset && { teams: teams(upset.match), percent: Math.min(39, Math.round(upset.expected * 100)), tiebreak: upset.match === tiebreak },
    tiebreak: tiebreak && tiebreak !== upset?.match ? { teams: teams(tiebreak) } : null,
    records: [...records].map(([id, record]) => ({ ...person(id), ...record })).filter(item => !item.guest)
      .sort((a, b) => b.wins - a.wins || a.losses - b.losses || byName(a, b))
  };
}

// 카드 이미지의 대체 텍스트. 카드에 적힌 내용을 같은 순서로 읽는다.
export function resultText(card) {
  const name = person => person.name + (person.guest ? "(게스트)" : "");
  const match = teams => teams.map(team => `${team.players.map(name).join(", ")} ${team.score}${team.points === null ? "" : `(${team.points})`}`).join(" 대 ");
  const [, month, day] = card.date.split("-").map(Number);
  return [
    `${month}월 ${day}일 모임 결과. ${card.games}경기, ${card.people}명 참가.`,
    card.risers && `레이팅 최대 상승 ${card.risers.players.map(name).join(", ")} +${card.risers.delta}.`,
    card.upset && `${card.upset.tiebreak ? "타이브레이크 업셋" : "업셋"} ${match(card.upset.teams)}, 이긴 팀 예상 승률 ${card.upset.percent}%.`,
    card.tiebreak && `타이브레이크 승부 ${match(card.tiebreak.teams)}.`,
    card.records.length && `전적 ${card.records.map(item => `${name(item)} ${item.wins}승 ${item.losses}패${item.draws ? ` ${item.draws}무` : ""}`).join(", ")}.`
  ].filter(Boolean).join(" ");
}
