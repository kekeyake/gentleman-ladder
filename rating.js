export const placementMatches = 10;

const startingRating = 1000;
const scale = 173.7178;
const startingPhi = 350 / scale;
const tau = 0.5;

function nextVolatility(phi, sigma, variance, improvement) {
  const origin = Math.log(sigma ** 2);
  const difference = improvement ** 2 - phi ** 2 - variance;
  const evaluate = value => {
    const exp = Math.exp(value);
    return exp * (difference - exp) / (2 * (phi ** 2 + variance + exp) ** 2)
      - (value - origin) / tau ** 2;
  };
  let left = origin;
  let right = difference > 0 ? Math.log(difference) : origin - tau;
  if (difference <= 0) {
    while (evaluate(right) < 0) right -= tau;
  }
  const leftValue = evaluate(left);
  if (leftValue === 0) return sigma;

  // The Glicko-2 bounds bracket the root, even when right is numerically below left.
  while (Math.abs(right - left) > 0.000001) {
    const middle = (left + right) / 2;
    const middleValue = evaluate(middle);
    if (middleValue === 0) return Math.exp(middle / 2);
    if (Math.sign(middleValue) === Math.sign(leftValue)) left = middle;
    else right = middle;
  }
  return Math.exp((left + right) / 4);
}

// 6:0~6:4, 6:5(n), 5:5, 양 팀 5게임 이하(시간 종료)만 유효한 스코어다.
export function scoreKind(scoreA, scoreB, tiebreak = null) {
  if (![scoreA, scoreB].every(Number.isInteger)) return null;
  const high = Math.max(scoreA, scoreB);
  const low = Math.min(scoreA, scoreB);
  if (low < 0 || high > 6) return null;
  const hasTiebreak = tiebreak !== null && tiebreak !== undefined;
  if (high === 6 && low <= 4) return hasTiebreak ? null : "set";
  if (high === 6 && low === 5) return Number.isInteger(tiebreak) && tiebreak >= 0 && tiebreak <= 30 ? "tiebreak" : null;
  if (scoreA === 5 && scoreB === 5) return hasTiebreak ? null : "draw";
  if (high >= 1 && high <= 5) return hasTiebreak ? null : "timed";
  return null;
}

export const isTimedScore = (scoreA, scoreB) => scoreKind(scoreA, scoreB) === "timed";

export function scoreText(match, flip = false) {
  const [own, other] = flip ? [match.score_b, match.score_a] : [match.score_a, match.score_b];
  const tiebreak = Number.isInteger(match.tiebreak_points) ? `(${match.tiebreak_points})` : "";
  return `${own}:${other}${tiebreak}`;
}

// 점수 변동에만 곱하는 보정값(RD에는 곱하지 않는다).
export function matchCoefficient(match) {
  const kind = scoreKind(match.score_a, match.score_b, match.tiebreak_points ?? null) ?? "set";
  if (kind === "tiebreak") return 1.05 + 0.01 * (5 - Math.min(match.tiebreak_points, 5));
  const base = Math.min(1 + Math.abs(match.score_a - match.score_b) * 0.05, 1.3);
  return kind === "timed" ? base * 0.5 : base;
}

function teamAverage(team) {
  const [first, second] = team;
  return { mu: (first.mu + second.mu) / 2, phi: (first.phi + second.phi) / 2 };
}

function expectedScore(own, opposing) {
  const influence = 1 / Math.sqrt(1 + 3 * opposing.phi ** 2 / Math.PI ** 2);
  const probability = 1 / (1 + Math.exp(-influence * (own.mu - opposing.mu)));
  return { influence, expected: Math.min(1 - 1e-10, Math.max(1e-10, probability)) };
}

function applyResult(players, ownTeam, opposingTeam, result, coefficient, onChange) {
  const { influence, expected } = expectedScore(ownTeam, opposingTeam);
  const variance = 1 / (influence ** 2 * expected * (1 - expected));
  const residual = influence * (result - expected);
  for (const player of players) {
    const sigma = nextVolatility(player.phi, player.sigma, variance, variance * residual);
    const phi = 1 / Math.sqrt(1 / (player.phi ** 2 + sigma ** 2) + 1 / variance);
    const before = player.mu;
    const placement = player.matches < placementMatches;
    player.mu += phi ** 2 * residual * coefficient;
    player.phi = phi;
    player.sigma = sigma;
    player.matches++;
    if (result === 1) player.wins++;
    else if (result === 0) player.losses++;
    else player.draws++;
    onChange?.(player, scale * (player.mu - before), { expected, placement });
  }
}

const toRating = mu => startingRating + scale * mu;
const fromRating = rating => (rating - startingRating) / scale;

function freshStanding(player) {
  const start = Number.isFinite(player?.start_rating) ? player.start_rating : startingRating;
  return {
    id: player.id, start, mu: fromRating(start), phi: startingPhi, sigma: 0.06,
    matches: 0, wins: 0, draws: 0, losses: 0, clutchWins: 0, clutchLosses: 0
  };
}

function reasonText({ result, expected, kind, coefficient, own, other, tiebreak, opposingRating }) {
  const opponent = `평균 ${opposingRating}점 팀`;
  if (kind === "timed") return result === 0.5 ? "시간 종료 동점이라 절반만 반영됐어요"
    : result === 1 ? "시간 종료로 앞선 채 끝나 절반만 올랐어요" : "시간 종료로 뒤진 채 끝나 절반만 깎였어요";
  if (result === 0.5) return expected > 0.55 ? `${opponent}에 비겨 체면을 구겼어요`
    : expected < 0.45 ? `${opponent}과 비겨 선방했어요` : "팽팽하게 5:5, 서로 한 발도 안 물러섰어요";
  if (kind === "tiebreak") return result === 1 ? `타이브레이크 혈투 끝에 잡았어요. 클러치!`
    : `타이브레이크까지 끌고 갔지만 ${tiebreak}포인트에서 멈췄어요`;
  if (result === 1 && expected < 0.4) return `업셋! ${opponent}을 잡고 크게 올랐어요`;
  if (result === 0 && expected > 0.6) return `방심했나요? ${opponent}에 덜미를 잡혔어요`;
  const bagel = own === 6 && other === 0 || own === 0 && other === 6;
  const breadstick = own === 6 && other === 1 || own === 1 && other === 6;
  if (bagel) return result === 1 ? `베이글 완승! ${coefficient.toFixed(1)}배로 반영됐어요` : `베이글을 먹었어요. ${coefficient.toFixed(1)}배로 깎였어요`;
  if (breadstick) return result === 1 ? `브레드스틱 완승, ${coefficient.toFixed(2)}배로 반영됐어요` : `브레드스틱 패배, ${coefficient.toFixed(2)}배로 깎였어요`;
  if (result === 1 && expected > 0.6) return `이길 경기를 이겼어요. 그래서 조금만 올랐어요`;
  if (result === 0 && expected < 0.4) return `${opponent}에 졌지만 예상한 결과라 덜 깎였어요`;
  return result === 1 ? "엇비슷한 승부에서 이겼어요" : "엇비슷한 승부에서 아깝게 졌어요";
}

// 래더 조건(2027-01-01 이후 모임): 코트 2면 이상 + 참가 명단의 회원 6명 이상. 게스트 수는 세지 않고 보관한 회원도 회원이다.
// 회원 수는 참가 명단과 그 모임의 취소되지 않은 경기에 나온 선수를 합쳐 센다(명단을 덜 채운 모임이 일반으로 떨어지지 않게).
// 기준일 전 모임은 조건 없이 저장된 mode를 그대로 따른다.
export const LADDER_RULE_FROM = "2027-01-01";
export const LADDER_MIN_COURTS = 2;
export const LADDER_MIN_MEMBERS = 6;

// 운영 화면 선수는 kind, 공개 함수의 선수는 is_guest만 준다.
const isMemberPlayer = player => player?.kind === "member" || player?.is_guest === false;

export function ladderEligibility(meeting, players, meetingMatches = []) {
  if (!meeting || String(meeting.meeting_date) < LADDER_RULE_FROM) return { ok: true, reason: "" };
  const courts = meeting.courts?.length ?? 0;
  const byId = new Map((players ?? []).map(player => [player.id, player]));
  const present = new Set(meeting.roster ?? []);
  for (const match of meetingMatches) {
    if (!match.canceled) for (const id of [match.a1, match.a2, match.b1, match.b2]) if (id) present.add(id);
  }
  const memberCount = [...present].filter(id => isMemberPlayer(byId.get(id))).length;
  const lacking = [];
  if (courts < LADDER_MIN_COURTS) lacking.push(`${courts}코트`);
  if (memberCount < LADDER_MIN_MEMBERS) lacking.push(`회원 ${memberCount}명`);
  return lacking.length ? { ok: false, reason: `${lacking.join("·")}이라 일반 경기로 기록됩니다`.replace(/코트이라/, "코트라") } : { ok: true, reason: "" };
}

// 저장값이 ladder여도 조건 미달이면 casual. 모임을 못 찾으면 저장값을 따른다.
export function effectiveMode(match, meeting, players, meetingMatches = []) {
  return match.mode === "ladder" && ladderEligibility(meeting, players, meetingMatches).ok ? "ladder" : "casual";
}

// data({ players, meetings })로 경기마다 effectiveMode를 내는 함수. 모임별 판정을 기억해 반복 계산을 피한다.
export function modeResolver({ players, meetings, matches = [] }) {
  const byId = new Map(meetings.map(meeting => [meeting.id, meeting]));
  const byMeeting = new Map();
  for (const match of matches) (byMeeting.get(match.meeting_id) ?? byMeeting.set(match.meeting_id, []).get(match.meeting_id)).push(match);
  const verdict = new Map();
  return match => {
    if (match.mode !== "ladder") return "casual";
    const meeting = byId.get(match.meeting_id);
    if (!meeting) return "ladder";
    if (!verdict.has(meeting.id)) verdict.set(meeting.id, ladderEligibility(meeting, players, byMeeting.get(meeting.id) ?? []).ok);
    return verdict.get(meeting.id) ? "ladder" : "casual";
  };
}

function orderedMatches({ meetings, matches }) {
  const meetingOrder = new Map(meetings.map(meeting => [
    meeting.id, `${meeting.meeting_date}|${meeting.starts_at ?? ""}|${meeting.id}`
  ]));
  return matches.filter(match =>
    !match.canceled && meetingOrder.has(match.meeting_id) &&
    Number.isInteger(match.score_a) && Number.isInteger(match.score_b)
  ).sort((first, second) =>
    meetingOrder.get(first.meeting_id).localeCompare(meetingOrder.get(second.meeting_id)) ||
    first.round - second.round || String(first.court).localeCompare(String(second.court), "ko", { numeric: true }) ||
    first.id.localeCompare(second.id)
  );
}

// 경기마다 바로 반영한다. 점수는 저장하지 않고 경기 기록 전체로 매번 계산한다.
export function calculateRatingDetails({ players, meetings, matches }) {
  const modeOf = modeResolver({ players, meetings, matches });
  const standings = new Map(players.map(player => [player.id, freshStanding(player)]));
  const changes = new Map();

  for (const match of orderedMatches({ meetings, matches })) {
    const ids = [match.a1, match.a2, match.b1, match.b2];
    if (!ids.every(id => standings.has(id))) continue;
    const kind = scoreKind(match.score_a, match.score_b, match.tiebreak_points ?? null);
    if (kind === "tiebreak") {
      const winners = match.score_a > match.score_b ? [match.a1, match.a2] : [match.b1, match.b2];
      for (const id of ids) {
        if (winners.includes(id)) standings.get(id).clutchWins++;
        else standings.get(id).clutchLosses++;
      }
    }
    if (modeOf(match) !== "ladder") continue;

    const teamA = [standings.get(match.a1), standings.get(match.a2)];
    const teamB = [standings.get(match.b1), standings.get(match.b2)];
    const priorA = teamAverage(teamA);
    const priorB = teamAverage(teamB);
    const resultA = (Math.sign(match.score_a - match.score_b) + 1) / 2;
    const coefficient = matchCoefficient(match);
    const record = {};
    changes.set(match.id, record);
    const capture = (opposing, result, own, other) => (player, delta, info) => {
      record[player.id] = {
        delta, rating: toRating(player.mu), placement: info.placement, coefficient, expected: info.expected,
        placementDone: player.matches === placementMatches,
        reason: reasonText({
          result, kind, coefficient, own, other, tiebreak: match.tiebreak_points, expected: info.expected,
          opposingRating: Math.round(toRating(opposing.mu))
        }) + (info.placement ? " · 배치 경기라 폭이 커요" : "")
      };
    };
    applyResult(teamA, priorA, priorB, resultA, coefficient, capture(priorB, resultA, match.score_a, match.score_b));
    applyResult(teamB, priorB, priorA, 1 - resultA, coefficient, capture(priorA, 1 - resultA, match.score_b, match.score_a));
  }

  const ratings = [...standings.values()].map(standing => ({
    id: standing.id, rating: toRating(standing.mu), rd: standing.phi * scale, start: standing.start,
    matches: standing.matches, wins: standing.wins, draws: standing.draws, losses: standing.losses,
    clutchWins: standing.clutchWins, clutchLosses: standing.clutchLosses
  }));
  return { ratings, changes, standings };
}

export function calculateRatings(data) {
  return calculateRatingDetails(data).ratings;
}

// 대진 초안용 가벼운 예상 승률. matchStakes()의 expectedA와 같은 값을 점수 변동 계산 없이 낸다.
export function teamExpected({ standings }, teamA, teamB, players = []) {
  const take = id => standings.get(id) ?? freshStanding(players.find(player => player.id === id) ?? { id });
  return expectedScore(teamAverage(teamA.map(take)), teamAverage(teamB.map(take))).expected;
}

// 경기 전 예상 승률과 판돈(6:4 기준 대략값).
export function matchStakes({ standings }, match, players = []) {
  const take = id => ({ ...(standings.get(id) ?? freshStanding(players.find(player => player.id === id) ?? { id })) });
  const teamA = [take(match.a1), take(match.a2)];
  const teamB = [take(match.b1), take(match.b2)];
  const priorA = teamAverage(teamA);
  const priorB = teamAverage(teamB);
  const expectedA = expectedScore(priorA, priorB).expected;
  const stakes = {};
  for (const [team, own, opposing] of [[teamA, priorA, priorB], [teamB, priorB, priorA]]) {
    for (const result of [1, 0]) {
      const copy = team.map(player => ({ ...player }));
      applyResult(copy, own, opposing, result, 1.1, (player, delta) => {
        stakes[player.id] = { ...stakes[player.id], [result ? "win" : "loss"]: delta };
      });
    }
  }
  const teamStake = ids => ({
    win: ids.reduce((sum, id) => sum + stakes[id].win, 0) / 2,
    loss: ids.reduce((sum, id) => sum + stakes[id].loss, 0) / 2
  });
  return {
    expectedA, ratingA: toRating(priorA.mu), ratingB: toRating(priorB.mu),
    stakeA: teamStake([match.a1, match.a2]), stakeB: teamStake([match.b1, match.b2])
  };
}
