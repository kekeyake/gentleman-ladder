export const returnSides = { ad: "애드(백)", deuce: "듀스(포)" };

export function returnSide(match, team, player) {
  const deuce = match[team + "_deuce"];
  return deuce ? (deuce === player ? "deuce" : "ad") : "";
}

export function playerHistory(data, player, mode = "all") {
  const meetings = new Map(data.meetings.map(meeting => [meeting.id, meeting]));
  const rows = [];
  for (const match of data.matches) {
    const meeting = meetings.get(match.meeting_id);
    if (!meeting || match.canceled || match.score_a == null || match.score_b == null ||
        (mode !== "all" && mode !== match.mode)) continue;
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
