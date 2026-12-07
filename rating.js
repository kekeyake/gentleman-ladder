export const placementMatches = 10;

const startingRating = 1000;
const scale = 173.7178;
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

function teamAverage(team) {
  const [first, second] = team;
  return { mu: (first.mu + second.mu) / 2, phi: (first.phi + second.phi) / 2 };
}

function applyResult(players, ownTeam, opposingTeam, result, weight) {
  const influence = 1 / Math.sqrt(1 + 3 * opposingTeam.phi ** 2 / Math.PI ** 2);
  const probability = 1 / (1 + Math.exp(-influence * (ownTeam.mu - opposingTeam.mu)));
  const expected = Math.min(1 - 1e-10, Math.max(1e-10, probability));
  const variance = 1 / (weight * influence ** 2 * expected * (1 - expected));
  const residual = weight * influence * (result - expected);
  for (const player of players) {
    const sigma = nextVolatility(player.phi, player.sigma, variance, variance * residual);
    const phi = 1 / Math.sqrt(1 / (player.phi ** 2 + sigma ** 2) + 1 / variance);
    player.mu += phi ** 2 * residual;
    player.phi = phi;
    player.sigma = sigma;
    player.matches++;
    if (result === 1) player.wins++;
    else if (result === 0) player.losses++;
    else player.draws++;
  }
}

export function calculateRatings({ players, meetings, matches }) {
  const standings = new Map(players.map(player => [player.id, {
    id: player.id, mu: 0, phi: 350 / scale, sigma: 0.06, matches: 0, wins: 0, draws: 0, losses: 0
  }]));
  const meetingOrder = new Map(meetings.map(meeting => [
    meeting.id, `${meeting.meeting_date}|${meeting.starts_at ?? ""}|${meeting.id}`
  ]));
  const rankedMatches = matches.filter(match =>
    !match.canceled && match.mode === "ladder" && meetingOrder.has(match.meeting_id) &&
    Number.isInteger(match.score_a) && Number.isInteger(match.score_b)
  ).sort((first, second) =>
    meetingOrder.get(first.meeting_id).localeCompare(meetingOrder.get(second.meeting_id)) ||
    first.round - second.round || first.id.localeCompare(second.id)
  );

  for (const match of rankedMatches) {
    const teamA = [standings.get(match.a1), standings.get(match.a2)];
    const teamB = [standings.get(match.b1), standings.get(match.b2)];
    if (![...teamA, ...teamB].every(Boolean)) continue;
    const priorA = teamAverage(teamA);
    const priorB = teamAverage(teamB);
    const difference = match.score_a - match.score_b;
    const resultA = (Math.sign(difference) + 1) / 2;
    const weight = 0.5 * (1 + Math.min(Math.abs(difference) * 0.05, 0.3));
    applyResult(teamA, priorA, priorB, resultA, weight);
    applyResult(teamB, priorB, priorA, 1 - resultA, weight);
  }

  return [...standings.values()].map(({ id, mu, matches, wins, draws, losses }) =>
    ({ id, rating: startingRating + scale * mu, matches, wins, draws, losses })
  );
}
