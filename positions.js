import { modeResolver } from "./rating.js?v=rating-v15";

export const returnSides = { ad: "애드(백)", deuce: "듀스(포)" };

export function returnSide(match, team, player) {
  const deuce = match[team + "_deuce"];
  return deuce ? (deuce === player ? "deuce" : "ad") : "";
}

export function playerHistory(data, player, mode = "all") {
  const meetings = new Map(data.meetings.map(meeting => [meeting.id, meeting]));
  const modeOf = modeResolver(data);
  const rows = [];
  for (const match of data.matches) {
    const meeting = meetings.get(match.meeting_id);
    if (!meeting || match.canceled || match.score_a == null || match.score_b == null ||
        (mode !== "all" && mode !== modeOf(match))) continue;
    const teamA = [match.a1, match.a2];
    const teamB = [match.b1, match.b2];
    const isA = teamA.includes(player);
    const ownTeam = isA ? teamA : teamB;
    if (!ownTeam.includes(player)) continue;
    const scored = isA ? match.score_a : match.score_b;
    const conceded = isA ? match.score_b : match.score_a;
    rows.push({
      meeting, match, scored, conceded, outcome: Math.sign(scored - conceded),
      side: returnSide(match, isA ? "a" : "b", player),
      partner: ownTeam.find(id => id !== player), opponents: isA ? teamB : teamA
    });
  }
  return rows.sort((a, b) =>
    b.meeting.meeting_date.localeCompare(a.meeting.meeting_date) ||
    b.meeting.starts_at.localeCompare(a.meeting.starts_at) ||
    b.match.round - a.match.round || b.match.id.localeCompare(a.match.id)
  );
}

export function recordSummary(rows) {
  const wins = rows.filter(row => row.outcome > 0).length;
  const losses = rows.filter(row => row.outcome < 0).length;
  const decided = wins + losses;
  return {
    wins, losses, draws: rows.length - decided, total: rows.length, decided,
    rate: decided ? Math.round(100 * wins / decided) : null
  };
}

export function sideSummary(rows) {
  return Object.fromEntries(Object.keys(returnSides).map(side =>
    [side, recordSummary(rows.filter(row => row.side === side))]
  ));
}

export function primaryPosition(ladderRows) {
  const { ad, deuce } = sideSummary(ladderRows);
  if (ad.decided < 5 || deuce.decided < 5) return "";
  if (ad.rate === deuce.rate) return "tie";
  return ad.rate > deuce.rate ? "ad" : "deuce";
}

// 래더에서 minGames 경기 이상 만난 클럽원 상대와 player 기준 전적. 복식이라 한 경기에서 상대 두 명에게 각각 1경기다.
// 많이 만난 순, 같으면 최근에 만난 순. 게스트·보관 회원은 상대에서 빼고, player가 게스트면 빈 목록이다.
export function frequentOpponents(data, player, minGames = 2) {
  const byId = new Map(data.players.map(item => [item.id, item]));
  const isGuest = id => byId.get(id)?.kind === "guest" || byId.get(id)?.is_guest === true;
  if (isGuest(player)) return [];
  const met = new Map(); // playerHistory가 최신순이라 Map에 넣은 순서가 최근에 만난 순이다.
  for (const row of playerHistory(data, player, "ladder")) {
    for (const id of row.opponents) {
      if (!byId.has(id) || isGuest(id) || byId.get(id).archived) continue;
      if (!met.has(id)) met.set(id, []);
      met.get(id).push(row);
    }
  }
  return [...met].map(([id, rows]) => ({ id, ...recordSummary(rows) }))
    .filter(item => item.total >= minGames).sort((a, b) => b.total - a.total);
}

// 페어 순위에 오르는 최소 경기 수(무승부 제외). 이보다 적으면 운이 크게 섞인다.
export const pairMinGames = 3;

// 래더 경기만 센다. 두 사람을 한 쌍으로 묶어 승·패·무와 자리별(누가 듀스였는지) 성적을 낸다.
// score는 (승+1)/(승패+2)로, 1전 1승이 5전 4승보다 앞서지 않게 한다. 정렬과 추천에만 쓰고 화면에는 실제 승률을 보인다.
export function pairStats(data, include = () => true) {
  const meetings = new Set(data.meetings.map(meeting => meeting.id));
  const modeOf = modeResolver(data);
  const pairs = new Map();
  const blank = () => ({ wins: 0, losses: 0, draws: 0 });
  for (const match of data.matches) {
    if (!meetings.has(match.meeting_id) || match.canceled || modeOf(match) !== "ladder" ||
        match.score_a == null || match.score_b == null) continue;
    for (const [team, own, other] of [["a", match.score_a, match.score_b], ["b", match.score_b, match.score_a]]) {
      const ids = [match[team + "1"], match[team + "2"]];
      if (!ids.every(include)) continue;
      const key = [...ids].sort().join("|");
      const pair = pairs.get(key) ?? { ids: [...ids].sort(), ...blank(), sides: {} };
      const outcome = Math.sign(own - other);
      const field = outcome > 0 ? "wins" : outcome < 0 ? "losses" : "draws";
      pair[field]++;
      const deuce = match[team + "_deuce"];
      if (deuce && ids.includes(deuce)) (pair.sides[deuce] ??= blank())[field]++;
      pairs.set(key, pair);
    }
  }
  return [...pairs.values()].map(pair => withRate({
    ...pair, sides: Object.fromEntries(Object.entries(pair.sides).map(([id, side]) => [id, withRate(side)]))
  }));
}

function withRate(record) {
  const decided = record.wins + record.losses;
  return {
    ...record, decided, total: decided + record.draws,
    rate: decided ? Math.round(100 * record.wins / decided) : null,
    score: (record.wins + 1) / (decided + 2)
  };
}

// 한 선수가 듀스(포)나 애드(백)에 섰을 때 가장 잘 맞은 파트너. 자리 기록이 있는 경기만 센다.
export function bestPartners(pairs, player, minGames = pairMinGames) {
  const result = {};
  for (const side of ["deuce", "ad"]) {
    const options = pairs.filter(pair => pair.ids.includes(player)).map(pair => {
      const partner = pair.ids.find(id => id !== player);
      const record = pair.sides[side === "deuce" ? player : partner];
      return record ? { partner, ...record } : null;
    }).filter(item => item && item.decided >= minGames && item.wins > item.losses);
    result[side] = options.sort((a, b) => b.score - a.score || b.decided - a.decided)[0] ?? null;
  }
  return result;
}

// 한 모임에서 player의 다음 경기(점수 없는 가장 앞 순서)와 지금까지의 전적. 취소되지 않은 내 경기가 없으면 null.
export function myMatches(data, meetingId, player) {
  const rows = [];
  for (const match of data.matches) {
    if (match.meeting_id !== meetingId || match.canceled) continue;
    const teamA = [match.a1, match.a2];
    const teamB = [match.b1, match.b2];
    const isA = teamA.includes(player);
    const own = isA ? teamA : teamB;
    if (!own.includes(player)) continue;
    rows.push({
      match, partner: own.find(id => id !== player), opponents: isA ? teamB : teamA,
      outcome: match.score_a == null ? null : Math.sign(isA ? match.score_a - match.score_b : match.score_b - match.score_a)
    });
  }
  if (!rows.length) return null;
  rows.sort((a, b) => a.match.round - b.match.round);
  return { next: rows.find(row => row.outcome === null) ?? null, ...recordSummary(rows.filter(row => row.outcome !== null)) };
}

// 점수가 있는 래더 경기의 모임 날짜(경기마다 하나).
function ladderDates(data) {
  const meetings = new Map(data.meetings.map(meeting => [meeting.id, meeting]));
  const modeOf = modeResolver(data);
  return data.matches.filter(match => meetings.has(match.meeting_id) && !match.canceled &&
      match.score_a != null && match.score_b != null && modeOf(match) === "ladder")
    .map(match => meetings.get(match.meeting_id).meeting_date);
}

// 1~3월이 1분기.
const quarterOf = date => Math.ceil(Number(date.slice(5, 7)) / 3);

// 점수가 있는 래더 경기가 나온 해, 최신순.
export function ladderYears(data) {
  return [...new Set(ladderDates(data).map(date => date.slice(0, 4)))].sort().reverse();
}

// 그 해에 점수가 있는 래더 경기가 나온 분기(1→4).
export function ladderQuarters(data, year) {
  return [...new Set(ladderDates(data).filter(date => date.startsWith(year + "-")).map(quarterOf))].sort();
}

// ids 선수의 한 해(quarter를 주면 그 분기) 래더 전적. 순위는 승수만으로 매기고(같으면 공동), 공동 순위 안에서는 승률, 이름순. 그 기간 경기가 없으면 뺀다.
export function yearlyWins(data, ids, year, quarter) {
  const names = new Map(data.players.map(player => [player.id, player.nickname]));
  let rank = 0;
  let previousWins;
  return ids.map(id => ({ id, ...recordSummary(playerHistory(data, id, "ladder")
      .filter(row => row.meeting.meeting_date.startsWith(year + "-") && (!quarter || quarterOf(row.meeting.meeting_date) === quarter))) }))
    .filter(record => record.total)
    .sort((a, b) => b.wins - a.wins || (b.rate ?? -1) - (a.rate ?? -1) || names.get(a.id).localeCompare(names.get(b.id), "ko"))
    .map((record, index) => {
      if (record.wins !== previousWins) rank = index + 1;
      previousWins = record.wins;
      return { ...record, rank };
    });
}
