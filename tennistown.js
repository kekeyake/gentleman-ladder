// 테니스타운 복식 출전 자격 판정. 규칙은 docs/tennistown-spec.md 4장을 따른다.
// 날짜는 모두 "YYYY-MM-DD" 문자열이라 그대로 비교한다.

export const tennistownTiers = { white: "화이트", iron: "아이언", bronze: "브론즈", silver: "실버" };

const careerMonths = { white: 24, iron: 36, bronze: 60 };
const beginnerMonths = 60;
// 이 개월 수 이하의 구력 제한 대회는 이벤트로 보고 세지 않는다.
const eventMonths = { white: 6, iron: 12, bronze: 12, silver: 12 };
const countedAfterDays = 16;
// 성적을 그 라운드에 남은 팀 수로 나타낸다.
const roundSize = { W: 1, RU: 2, SF: 4, QF: 8, R16: 16, R32: 32, R64: 64, R128: 128 };

const isoDate = (year, month, day) => new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);

function addDays(date, days) {
  const [year, month, day] = date.split("-").map(Number);
  return isoDate(year, month - 1, day + days);
}

// 시작한 달 + N개월의 말일
function careerDeadline(startedOn, months) {
  const [year, month] = startedOn.split("-").map(Number);
  return isoDate(year, month + months, 0);
}

function personalLimit(result) {
  if (result.tier) return careerMonths[result.tier] ?? Infinity;
  if (!result.career_limit_months) return Infinity;
  return result.is_pair_sum ? result.career_limit_months / 2 : result.career_limit_months;
}

function category(result, tier) {
  if (result.source === "national") return "national";
  if (result.event_type === "team") return "team";
  const limit = personalLimit(result);
  if (limit <= eventMonths[tier]) return "event";
  return limit <= beginnerMonths ? "beginner" : "open";
}

function isWin({ result, draw_size: draw }) {
  const lastRound = draw >= 64 ? roundSize.SF : draw >= 32 ? roundSize.RU : draw >= 16 ? roundSize.W : 0;
  return roundSize[result] <= lastRound;
}

function reachedThirdRound(result) {
  const bracket = 2 ** Math.ceil(Math.log2(result.main_draw_size ?? result.draw_size));
  return roundSize[result.result] <= bracket / 4;
}

const isDoubles = result => ["md", "xd", "wd"].includes(result.event_type);
const countWins = results => results.reduce((sum, result) => sum + (result.first_tt_entry ? 2 : 1), 0);

function countResults(results) {
  const wins = results.filter(isWin);
  const national = results.filter(result => result.source === "national");
  const open = wins.filter(result => category(result, "silver") === "open");
  return {
    beginner: countWins(wins.filter(result => category(result, "bronze") === "beginner")),
    open: countWins(open.filter(isDoubles)),
    openAny: countWins(open),
    nationalR16: national.some(result => result.result === "R16"),
    nationalThirdRound: national.some(reachedThirdRound),
    nationalQuarterfinal: national.some(result => roundSize[result.result] <= roundSize.QF)
  };
}

function resultReasons(tier, results, counts) {
  if (tier === "silver") return [
    counts.open >= 2 && `일반 복식 입상 ${counts.open}회`,
    counts.nationalQuarterfinal && "전국 본선 8강 이상"
  ].filter(Boolean);
  if (tier === "bronze") return [
    counts.beginner >= 3 && `테린이 입상 ${counts.beginner}회`,
    counts.openAny >= 1 && `일반 입상 ${counts.openAny}회`,
    counts.nationalThirdRound && "전국 본선 3회전 이상"
  ].filter(Boolean);
  const wins = results.filter(result => isWin(result) && !["team", "event"].includes(category(result, tier)));
  return wins.length ? [`입상 ${wins.length}회`] : [];
}

function judgeOn(player, results, date) {
  const counted = results.filter(result => addDays(result.final_date, countedAfterDays) <= date);
  const counts = countResults(counted);
  const tiers = {};
  let blockedTier = null;
  for (const tier of ["silver", "bronze", "iron", "white"]) {
    const months = careerMonths[tier];
    const deadline = months ? careerDeadline(player.tt_started_on, months) : null;
    const reasons = resultReasons(tier, counted, counts);
    if (deadline && date > deadline) reasons.unshift(`구력 ${months}개월 초과`);
    if (reasons.length) blockedTier = tier;
    else if (blockedTier) reasons.push(`상위 티어(${tennistownTiers[blockedTier]}) 불가`);
    tiers[tier] = { eligible: !reasons.length, reasons, deadline, blockedFrom: null };
  }
  return { tiers, counts };
}

// status가 "ok"일 때만 tiers와 counts가 있다.
// tiers[티어]: eligible, reasons[], deadline(구력 기한, 실버는 null), blockedFrom(반영 전 입상으로 불가가 되는 첫 대회일)
// counts: 페어 판정용. beginner(테린이 입상), open(일반 복식 입상), nationalR16(전국 16강)
export function judgeTennistown(player, allResults, date) {
  if (player.tt_not_joined) return { status: "not_joined" };
  if (!player.tt_started_on) return { status: "no_start" };
  const results = allResults.filter(result => result.player_id === player.id);
  const { tiers, counts } = judgeOn(player, results, date);
  const changeDates = [...new Set(results.map(result => addDays(result.final_date, countedAfterDays)))]
    .filter(changeDate => changeDate > date).sort();
  for (const changeDate of changeDates) {
    const later = judgeOn(player, results, changeDate).tiers;
    for (const [key, tier] of Object.entries(tiers)) {
      if (!tier.eligible || tier.blockedFrom || later[key].eligible) continue;
      if (!tier.deadline || changeDate <= tier.deadline) tier.blockedFrom = changeDate;
    }
  }
  const { beginner, open, nationalR16 } = counts;
  return {
    status: "ok",
    tiers: Object.fromEntries(Object.keys(tennistownTiers).map(key => [key, tiers[key]])),
    counts: { beginner, open, nationalR16 }
  };
}
