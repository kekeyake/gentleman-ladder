import { calculateRatingDetails, ladderEligibility, matchStakes, modeResolver, placementMatches, scoreKind, teamExpected } from "./rating.js?v=rating-v15";
import { returnSides, returnSide, playerHistory, recordSummary, sideSummary, primaryPosition, pairStats, bestPartners, pairMinGames, frequentOpponents, myMatches, ladderYears, ladderQuarters, yearlyWins } from "./positions.js?v=8";
import { judgeTennistown, tennistownTiers } from "./tennistown.js?v=1";
import { resultSummary, resultText } from "./result.js?v=1";
import { drawResultCard } from "./resultcard.js?v=1";
import { refundFor, bookingPrompt, parseBookingTable, diffBookings, importPayload, monthSummary, courtBoard, usualTime, accountTones, courtTodos, freeBookingPayload, isClubExpense, EXTRA_COURT, publicCourtDays, splitCourts, joinCourts, bookedCourtNames } from "./courts.js?v=9";
import { attendanceRanking, isPlannedMeeting, defaultMeetingId, hasStarted, hasEnded } from "./attendance.js?v=6";

const project = "https://iffwhgnmzojaiuclnwxd.supabase.co";
const key = "sb_publishable_2w9fOOMqsizHsaVqLBSNyg_qbF88XXL";
const root = document.querySelector("#app");
const notice = document.querySelector("#notice");
const toast = document.querySelector("#notice-toast");
const noticeClose = document.querySelector("#notice-close");
const params = new URLSearchParams(location.search);
// 임시 진단: ?debug=1로 한 번 열면 이 기기의 localStorage에 켜 두고 계속 기록하며, ?debug=0으로 끈다(끄면 기록도 지운다).
// 켜지 않은 기기는 debug.js를 불러오지 않는다. 2026-12-28까지 재현이 없으면 debug.js와 debugLog 호출을 지운다.
const debugKey = "gentleman-ladder-debug";
try {
  if (params.get("debug") === "1") localStorage.setItem(debugKey, "1");
  else if (params.get("debug") === "0") { localStorage.removeItem(debugKey); localStorage.removeItem(debugKey + "-log"); }
} catch {}
const debugOn = (() => { try { return localStorage.getItem(debugKey) === "1"; } catch { return params.get("debug") === "1"; } })();
const debugQueue = [];
let debugLog = debugOn ? (...args) => debugQueue.push([performance.now(), ...args]) : () => {};
if (debugOn) import("./debug.js?v=debug6").then(module => { debugLog = module.startDebug(debugQueue); });
const admin = params.has("admin");
const storageKey = "gentleman-ladder-admin";
const kakaoInApp = /KAKAOTALK/i.test(navigator.userAgent);
// "로그인 유지"를 고르면 localStorage에 두어 카카오톡 인앱 브라우저를 닫았다 열어도 남고, 아니면 창을 닫을 때 지워지는 sessionStorage에 둔다.
// 갱신한 세션은 처음 저장한 곳에 그대로 다시 쓴다.
let session = null;
let rememberLogin = false;
if (admin) {
  for (const [storage, remember] of [[() => localStorage, true], [() => sessionStorage, false]]) {
    try {
      const saved = JSON.parse(storage().getItem(storageKey));
      if (saved) {
        session = saved;
        rememberLogin = remember;
        break;
      }
    } catch {}
  }
}
let selected = params.get("meeting");
let selectedRound = null;
const adminMenus = [
  ["meeting", "모임"],
  ["players", "선수"],
  ["records", "기록"],
  ["club", "클럽 운영"]
];
const meetingTabs = [
  ["schedule", "일정"],
  ["roster", "참가 명단"],
  ["matches", "대진"]
];
let adminMenu = "meeting";
let meetingTab = "matches";
let creatingMeeting = false;
// 방금 복구한 모임 id. 복구하면 비공개라, 공개하기 전까지 모임 위쪽에 안내를 보인다.
let restoredMeeting = null;
let publicSheet = null;
let calendarMonth = null;
// 결과 카드 다이얼로그에서 만드는 중이거나 만든 이미지. 닫으면 버린다.
let resultCard = null;
let roundJump = !admin;
// 회원이 고른 "내 이름"(선수 id만). 저장이 막힌 브라우저에서는 이 변수로 화면을 보는 동안만 유지한다. 서버로 보내지 않는다.
const myKey = "gentleman-ladder-me";
let myPlayerId = null;
if (!admin) try { myPlayerId = localStorage.getItem(myKey); } catch {}
let data = { players: [], meetings: [], matches: [] };
let busy = false;
// load()나 저장(run)이 시작될 때마다 늘린다. 자동 갱신 요청 사이에 늘었으면 그 응답은 옛것이라 버린다.
let dataChanges = 0;
let scheduleLoaded = false;
let checkingSchedule = false;
let noticeTimeout;
let scheduleDraft;
let aiConditions = "";
let positionDrag;
let profilePlayer;
let correctionMatchId;
let profileFilter = "all";
let profileTab = "match";
let fullProfile = false;
let fullRivals = false; // 프로필의 "자주 만난 상대"를 모두 펼쳤는지
let profileScrollTop = 0;
const recentProfileMatches = 3;
const shownRivals = 3;
let ratingSort = "rating";
let showRatingGuests = false;
let rankingYear = "all"; // 다승순에서 고른 해
let rankingQuarter = 0; // 고른 해 안의 분기(0은 연간)
let publicRankingSort = "rating"; // 회원 랭킹에서 프로필에 다녀올 때 다승순을 기억한다
let registrationReview;
let balls = null;
// 클럽 운영 장부(코트 예약). 운영진만 읽고, 못 불러오면 null.
let ledger = null;
// 회원 달력에 보이는 예약된 코트(날짜·시간·코트 번호만). 운영 화면이거나 못 불러오면 null.
let courtSchedule = null;
const clubTabs = [
  ["courts", "코트 예약"],
  ["ball", "공"]
];
let clubTab = "courts";
let courtMonth = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format().slice(0, 7);
// AI 붙여넣기 등록: 붙여넣은 글, 미리보기 결과, "새 예약은 보낸 것으로" 선택.
let courtImport = null;
// 펼쳐 둔 도구: "add"(예약 추가), "import"(AI 등록), 없으면 null.
let courtTool = null;
let courtDetail = null; // 판 아래에 여는 패널: {type: "booking", id} | {type: "empty", date, court} | {type: "add", date, court}
let courtNoteEdit = false;
let courtAccountEdit = null; // 예약 계정에서 폼을 연 자리: 계정 id | "new" | null
let tennistown = null;
// 출전 확인에서 고른 대회일·대회 종류·등급·결과 탭, 접힌 칸의 펼침 상태. 대회일이 null이면 오늘이다.
// 열 때마다(회원 다이얼로그) 처음 상태로 돌아가고, 대회일·등급을 바꿔 결과만 다시 그릴 때는 그대로 둔다.
const freshTennistownCheck = () => ({ date: null, kind: "tennistown", tier: "white", view: "roster", open: { blocked: false, unknown: false } });
let tennistownCheck = freshTennistownCheck();
// 대회 종류 → 등급 두 단계. 종류를 더하려면 여기에 한 줄을 넣는다(판정 규칙은 그 대회 요강을 받은 뒤 따로 만든다).
// 종류가 둘 이상일 때만 화면에 "대회" 선택 상자가 나온다.
const tournamentKinds = { tennistown: { label: "테니스타운", tiers: tennistownTiers } };
const cansPerBox = 36;
const lowBallStock = 6;

// 대회 성적 목록의 방식 필터. 복식(남복·혼복·여복) / 단식 / 전체이고 단체전은 전체에서만 보인다.
// 줄을 숨기고 보이기만 하며 출전 카드와 판정은 필터와 상관없이 전체 기록으로 계산한다.
const tennistownTypeGroup = type => isDoublesType(type) ? "double" : type === "singles" ? "single" : "team";
const tennistownTypeLabels = { double: "복식", single: "단식", all: "전체" };
const tennistownTypeShows = (group, choice) => choice === "all" || group === choice;
// 고른 방식: 프로필은 열 때마다 복식으로 돌아가고(아래 프로필 열기에서 지움), 운영 [관리] 패널은 저장 뒤 다시 그려도 유지한다.
const tennistownTypeChoice = new Map();
const tennistownLabels = {
  source: { tennistown: "테니스타운", national: "전국", other: "그 외" },
  tier: { ...tennistownTiers, gold: "골드", platinum_plus: "플래티넘 이상" },
  limit: { tier: "티어", months: "구력 개월", none: "제한 없음" },
  result: { W: "우승", RU: "준우승", SF: "4강", QF: "8강", R16: "16강", R32: "32강", R64: "64강", R128: "128강" },
  event_type: { md: "남복", xd: "혼복", wd: "여복", singles: "단식", team: "단체전" }
};

const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);
const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format();
// 회원 화면의 일정 데이터에는 한 번도 안 나온 클럽원이 없어 출전 확인의 클럽원 목록에서 찾는다.
const playerById = id => data.players.find(player => player.id === id) ?? tennistown?.players.find(player => player.id === id);
const nickname = id => playerById(id)?.nickname ?? "선수";
const playerName = id => escapeHtml(nickname(id));
const isGuest = player => player?.kind === "guest" || player?.is_guest === true;
function matchPlayerName(id) {
  const player = playerById(id);
  return `${escapeHtml(player?.nickname ?? "선수")}${isGuest(player) ? '<abbr class="guest-mark" title="게스트" aria-label="게스트">G</abbr>' : ""}`;
}
const byMeeting = id => data.matches.filter(match => match.meeting_id === id && !match.canceled);
const isScored = match => match.score_a !== null;
// 저장된 id가 지금 선수 목록에 없으면 안 고른 것으로 본다(저장값은 지우지 않는다).
const myPlayer = () => !admin && data.players.some(player => player.id === myPlayerId) ? myPlayerId : null;
function setMyPlayer(id) {
  myPlayerId = id || null;
  try { id ? localStorage.setItem(myKey, id) : localStorage.removeItem(myKey); } catch {}
}
// 대진 없이 출석만 남긴 모임: 마감됐고 취소되지 않았으며 취소되지 않은 경기가 없다.
const attendanceOnly = meeting => Boolean(meeting.closed) && !meeting.cancellation_reason && !byMeeting(meeting.id).length;
const planned = meeting => isPlannedMeeting(meeting, data.matches);
let ratingCache = null;
function ratingDetails() {
  if (ratingCache?.source !== data) ratingCache = { source: data, details: calculateRatingDetails(data) };
  return ratingCache.details;
}
const calculateRatings = () => ratingDetails().ratings;
// 래더 조건(rating.js)을 화면에서도 같은 계산으로 쓴다. 데이터가 바뀔 때만 다시 만든다.
let modeCache = null;
function matchMode(match) {
  if (modeCache?.source !== data) modeCache = { source: data, of: modeResolver(data) };
  return modeCache.of(match);
}
const eligibility = meeting => ladderEligibility(meeting, data.players, data.matches.filter(match => match.meeting_id === meeting.id));
const ladderNotice = meeting => { const { ok, reason } = eligibility(meeting); return ok ? "" : `<p class="meta ladder-notice" role="note">${escapeHtml(reason)}</p>`; };
// 저장값은 운영진이 고른 모드 그대로(기본 래더)이고, 조건 미달이면 계산·표시할 때만 일반으로 본다(rating.js의 effectiveMode).
const modeOptions = (current) => `<option value="ladder">래더</option><option value="casual"${current === "casual" ? " selected" : ""}>일반</option>`;
const modeNote = meeting => eligibility(meeting).ok ? "" : '<small class="meta mode-note">지금은 조건 미달이라 일반으로 계산됩니다</small>';
const matchChange = (match, id) => isScored(match) ? ratingDetails().changes.get(match.id)?.[id] ?? null : null;
const reasonHtml = reason => reason.split(" · ").map(escapeHtml).join("<br>");
function signed(value) {
  const rounded = Math.round(value);
  return rounded > 0 ? `+${rounded}` : rounded < 0 ? `−${Math.abs(rounded)}` : "±0";
}
const deltaChip = (value, extra = "") => `<span class="rating-delta ${Math.round(value) > 0 ? "up" : Math.round(value) < 0 ? "down" : "flat"}${extra ? " " + extra : ""}">${signed(value)}</span>`;
function matchScoreKind(match) {
  return isScored(match) ? scoreKind(match.score_a, match.score_b, match.tiebreak_points ?? null) : null;
}
function scoreDisplay(match, flip = false) {
  const [own, other] = flip ? [match.score_b, match.score_a] : [match.score_a, match.score_b];
  const points = Number.isInteger(match.tiebreak_points) ? `<small class="tiebreak-points">(${match.tiebreak_points})</small>` : "";
  return `${own}${own < other ? points : ""} : ${other}${other < own ? points : ""}`;
}
function playerRanks() {
  const ratings = calculateRatings();
  const official = rankedRatings(ratings.filter(player => player.matches >= placementMatches), false);
  const provisional = rankedRatings(ratings, false);
  return { ratings, official, provisional };
}
const sortMatches = (a, b) => a.round - b.round || a.court.localeCompare(b.court, "ko", { numeric: true });
const matchPositions = [["a1", returnSides.deuce], ["a2", returnSides.ad], ["b1", returnSides.deuce], ["b2", returnSides.ad]];
const importColumns = ["순서", "코트", "A팀1", "A팀2", "B팀1", "B팀2", "모드"];
const importHeader = importColumns.join("\t");

function fixedPairs(ids = []) {
  const pairs = [];
  for (let index = 0; index < ids.length; index += 2) {
    pairs.push(ids.slice(index, index + 2));
  }
  return pairs;
}

function applyFixedPairPositions(match, pairs) {
  const teamA = pairs.find(pair => pair.includes(match.a1) && pair.includes(match.a2));
  const teamB = pairs.find(pair => pair.includes(match.b1) && pair.includes(match.b2));
  if (!teamA && !teamB) return match;

  const [a1, a2] = teamA ?? [match.a1, match.a2];
  const [b1, b2] = teamB ?? [match.b1, match.b2];
  return { ...match, a1, a2, b1, b2, a_deuce: a1, b_deuce: b1 };
}

function fixedPairLabel(deuce, ad) {
  return `${playerName(deuce)} (${returnSides.deuce}) · ${playerName(ad)} (${returnSides.ad})`;
}

function nextRound(meetingId) {
  return byMeeting(meetingId).reduce((highest, match) => Math.max(highest, match.round), 0) + 1;
}

function schedulingRoster(meeting) {
  const archived = new Set(data.players.filter(player => player.archived).map(player => player.id));
  const blocked = new Set([...archived, ...fixedPairs(meeting.fixed_pairs).filter(pair => pair.some(id => archived.has(id))).flat()]);
  return meeting.roster.filter(id => !blocked.has(id));
}

function scheduleSnapshot(meeting) {
  return JSON.stringify([
    meeting.roster, schedulingRoster(meeting), meeting.courts, meeting.fixed_pairs ?? [], meeting.shared, meeting.closed,
    byMeeting(meeting.id).map(match => [
      match.id, match.round, match.court, ...matchPositions.map(([key]) => match[key])
    ])
  ]);
}

// 접전 기준: 화면의 예상 승률과 같은 계산으로 40:60 안에 들게 맞춘다(예전에는 팀 평균 150점 차이였는데, 이 차이는 70:30 가까이까지 허용했다).
const closeMatchLimit = 0.1;

function generateSchedule(meeting, rounds, mode, style = "close") {
  const firstRound = nextRound(meeting.id);
  if (!Number.isInteger(rounds) || rounds < 1 || firstRound + rounds > 100) {
    throw new Error("등록할 수 있는 순서 수를 확인하세요.");
  }

  const roster = schedulingRoster(meeting);
  if (roster.length < 4) throw new Error("새 대진에 배정할 수 있는 선수가 4명 이상 필요합니다.");
  const pairs = fixedPairs(meeting.fixed_pairs).filter(pair => pair.every(id => roster.includes(id)));
  const paired = new Set(pairs.flat());
  const singles = roster.filter(id => !paired.has(id)).map(id => [id]);
  const teamCount = 2 * Math.min(meeting.courts.length, Math.floor(roster.length / 4));
  const games = new Map();
  const lastRound = new Map();
  const partners = new Map();
  const opponents = new Map();
  const key = (first, second) => [first, second].sort().join(",");
  const count = (history, id) => history.get(id) ?? 0;
  const increment = (history, id) => history.set(id, count(history, id) + 1);

  function record(match) {
    const teamA = [match.a1, match.a2];
    const teamB = [match.b1, match.b2];
    for (const id of [...teamA, ...teamB]) {
      increment(games, id);
      lastRound.set(id, Math.max(count(lastRound, id), match.round));
    }
    increment(partners, key(...teamA));
    increment(partners, key(...teamB));
    for (const first of teamA) {
      for (const second of teamB) increment(opponents, key(first, second));
    }
  }

  byMeeting(meeting.id).forEach(record);
  const details = ratingDetails();
  const expectedOf = (teamA, teamB) => teamExpected(details, teamA, teamB, data.players);
  const previousMeeting = data.meetings.filter(item => item.id !== meeting.id && !item.cancellation_reason &&
    `${item.meeting_date}|${item.starts_at ?? ""}` < `${meeting.meeting_date}|${meeting.starts_at ?? ""}` && byMeeting(item.id).length)
    .sort((a, b) => `${b.meeting_date}|${b.starts_at ?? ""}`.localeCompare(`${a.meeting_date}|${a.starts_at ?? ""}`))[0];
  const lastPartners = new Set((previousMeeting ? byMeeting(previousMeeting.id) : []).flatMap(match =>
    [key(match.a1, match.a2), key(match.b1, match.b2)]));
  const allPartners = new Map();
  const allOpponents = new Map();
  for (const match of data.matches) {
    if (match.canceled || match.meeting_id === meeting.id) continue;
    increment(allPartners, key(match.a1, match.a2));
    increment(allPartners, key(match.b1, match.b2));
    for (const first of [match.a1, match.a2]) for (const second of [match.b1, match.b2]) increment(allOpponents, key(first, second));
  }
  // 접전 위주: 같은 날 파트너 중복 → 예상 승률이 40:60을 벗어난 정도 → 나머지 비용 순으로 비교한다.
  // 골고루 섞기: 모든 기준을 한 비용으로 합치고, 같은 파트너·상대 반복을 더 강하게 피한다.
  const weights = style === "mix"
    ? { balance: 0.25, today: 1.5, history: 1 }
    : { balance: 1, today: 1, history: 0.3 };
  const fixedKeys = new Set(pairs.map(pair => key(...pair)));
  function roundCost(matchups) {
    let excess = 0;
    let repeats = 0;
    let cost = 0;
    for (const [teamA, teamB] of matchups) {
      const gap = Math.abs(expectedOf(teamA, teamB) - 0.5);
      excess += Math.max(0, gap - closeMatchLimit);
      cost += weights.balance * gap * 100;
      for (const team of [teamA, teamB]) {
        const pair = key(...team);
        if (fixedKeys.has(pair)) continue;
        repeats += count(partners, pair);
        cost += weights.today * (lastPartners.has(pair) ? 6 : 0);
        cost += weights.history * 2 * count(allPartners, pair);
      }
      for (const first of teamA) for (const second of teamB) {
        cost += weights.today * 3 * count(opponents, key(first, second));
        cost += weights.history * 0.5 * count(allOpponents, key(first, second));
      }
    }
    return style === "mix" ? [cost + weights.today * 50 * repeats] : [repeats, excess, cost];
  }
  function isLower(next, current) {
    const index = next.findIndex((value, i) => Math.abs(value - current[i]) > 1e-9);
    return index >= 0 && next[index] < current[index];
  }
  const shuffle = items => {
    const copy = [...items];
    for (let index = copy.length - 1; index > 0; index--) {
      const other = Math.floor(Math.random() * (index + 1));
      [copy[index], copy[other]] = [copy[other], copy[index]];
    }
    return copy;
  };
  const generated = [];
  for (let round = firstRound; round < firstRound + rounds; round++) {
    const rank = units => units.map(players => ({
      players,
      games: players.reduce((sum, id) => sum + count(games, id), 0),
      recent: players.reduce((sum, id) => sum + count(lastRound, id), 0),
      tie: Math.random()
    })).sort((a, b) => a.games - b.games || a.recent - b.recent || a.tie - b.tie);

    const rankedPairs = rank(pairs);
    const rankedSingles = rank(singles);
    let chosen;
    // Each selected fixed pair fills one team. The other teams need two individual players each.
    const minPairs = Math.max(0, teamCount - Math.floor(singles.length / 2));
    const maxPairs = Math.min(teamCount, pairs.length);
    for (let pairCount = minPairs; pairCount <= maxPairs; pairCount++) {
      const selectedPairs = rankedPairs.slice(0, pairCount);
      const selectedSingles = rankedSingles.slice(0, 2 * (teamCount - pairCount));
      const units = [...selectedPairs, ...selectedSingles];
      const total = units.reduce((sum, unit) => sum + unit.games, 0);
      const recent = units.reduce((sum, unit) => sum + unit.recent, 0);
      if (!chosen || total < chosen.total || (total === chosen.total && recent < chosen.recent)) {
        chosen = { selectedPairs, selectedSingles, total, recent };
      }
    }

    const fixedTeams = chosen.selectedPairs.map(unit => unit.players);
    const available = chosen.selectedSingles.flatMap(unit => unit.players);
    let best;
    for (let attempt = 0; attempt < 1500; attempt++) {
      const order = shuffle(available);
      const teams = [...fixedTeams];
      for (let index = 0; index < order.length; index += 2) teams.push([order[index], order[index + 1]]);
      const shuffled = shuffle(teams);
      const matchups = [];
      for (let index = 0; index < shuffled.length; index += 2) matchups.push([shuffled[index], shuffled[index + 1]]);
      const cost = roundCost(matchups);
      if (!best || isLower(cost, best.cost)) best = { cost, matchups };
    }
    // 무작위 탐색 뒤, 고정 페어가 아닌 두 선수를 맞바꿔 더 나아지면 받아들인다.
    const movable = new Set(available);
    for (let improved = true; improved;) {
      improved = false;
      const slots = best.matchups.flatMap((matchup, m) => matchup.flatMap((team, t) => team.map((id, p) => [m, t, p, id])))
        .filter(([, , , id]) => movable.has(id));
      for (let i = 0; i < slots.length && !improved; i++) {
        for (let j = i + 1; j < slots.length && !improved; j++) {
          const [m1, t1, p1] = slots[i];
          const [m2, t2, p2] = slots[j];
          if (m1 === m2 && t1 === t2) continue;
          const next = best.matchups.map(matchup => matchup.map(team => [...team]));
          [next[m1][t1][p1], next[m2][t2][p2]] = [next[m2][t2][p2], next[m1][t1][p1]];
          const cost = roundCost(next);
          if (isLower(cost, best.cost)) { best = { cost, matchups: next }; improved = true; }
        }
      }
    }

    meeting.courts.slice(0, teamCount / 2).forEach((court, index) => {
      const [[a1, a2], [b1, b2]] = best.matchups[index];
      const match = applyFixedPairPositions({ meeting_id: meeting.id, round, court, mode, a1, a2, b1, b2 }, pairs);
      generated.push(match);
      record(match);
    });
  }
  return generated;
}

function pairConflict(ids, pairs) {
  const teamA = ids.slice(0, 2);
  const teamB = ids.slice(2);
  return pairs.find(([first, second]) =>
    teamA.includes(first) !== teamA.includes(second) || teamB.includes(first) !== teamB.includes(second)
  );
}

if (admin) {
  document.querySelector("#title").textContent = "모임 운영";
  const link = document.querySelector("#mode-link");
  link.textContent = "참가자 화면";
  link.href = "./";
}

function message(text, error = false) {
  clearTimeout(noticeTimeout);
  toast.classList.toggle("visible", Boolean(text));
  toast.classList.toggle("error", error);
  noticeClose.hidden = !text;
  notice.textContent = text;
  if (text && !error) noticeTimeout = setTimeout(() => message(""), 4500);
}

noticeClose.addEventListener("click", () => message(""));

function storeSession(next, remember = rememberLogin) {
  session = next;
  rememberLogin = Boolean(next) && remember;
  for (const [storage, keep] of [[() => localStorage, rememberLogin], [() => sessionStorage, !rememberLogin]]) {
    try {
      if (next && keep) storage().setItem(storageKey, JSON.stringify(next));
      else storage().removeItem(storageKey);
    } catch {}
  }
}

// 토큰 갱신은 한 번에 하나만 한다. 동시에 들어온 요청은 같은 갱신을 기다린다(리프레시 토큰은 한 번 쓰면 바뀌므로
// 두 번 쓰면 뒤의 요청이 "이미 사용된 토큰"으로 실패해 로그인이 풀릴 수 있다).
let refreshing = null;

function refreshSession() {
  refreshing ??= (async () => {
    let response;
    try {
      response = await fetch(project + "/auth/v1/token?grant_type=refresh_token", {
        method: "POST", headers: { apikey: key, "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: session.refresh_token })
      });
    } catch {
      // 네트워크 오류: 세션은 그대로 두고 다시 시도하게 한다.
      throw new Error("연결을 확인하고 다시 시도하세요.");
    }
    const result = await response.json().catch(() => null);
    if (response.ok) { storeSession(result); return; }
    // 토큰이 무효라고 Supabase가 답할 때(400·401: invalid_grant, 이미 사용된 토큰 등)만 로그아웃한다.
    if (response.status === 400 || response.status === 401) {
      storeSession(null);
      throw new Error("관리자 로그인이 만료되었습니다. 새로고침 후 다시 로그인하세요.");
    }
    // 서버 오류·제한(5xx, 429 등)은 일시적일 수 있으므로 세션을 유지한다.
    throw new Error("연결을 확인하고 다시 시도하세요.");
  })().finally(() => { refreshing = null; });
  return refreshing;
}

async function api(path, { method = "GET", body, auth = admin, prefer, signal } = {}) {
  if (auth && session?.expires_at && session.expires_at - Date.now() / 1000 < 60) await refreshSession();
  const headers = { apikey: key, "Content-Type": "application/json" };
  if (auth && session) headers.Authorization = "Bearer " + session.access_token;
  if (prefer) headers.Prefer = prefer;
  const response = await fetch(project + path, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    if (result?.code === "23505" && result.message?.includes("ladder_tt_entry_players_first_entry_key")) {
      throw new Error("첫 출전 입상은 선수당 1건만 등록할 수 있습니다.");
    }
    if (result?.code === "23505") throw new Error("이미 등록된 닉네임 또는 코트 순서입니다.");
    if (result?.code === "PGRST202" || result?.code === "PGRST205") {
      if (path.endsWith("/ladder_submit_public_score")) {
        throw new Error("운영진이 참가자 점수 입력 SQL을 적용하면 사용할 수 있습니다.");
      }
      if (path.endsWith("/ladder_save_public_positions")) throw new Error("운영진이 리턴 자리 SQL을 적용하면 저장할 수 있습니다.");
      if (/\/ladder_cancel_(match|round|all)$/.test(path)) throw new Error("대진 취소 SQL을 먼저 적용하세요.");
      if (path.endsWith("/ladder_manage_meeting")) throw new Error("모임 취소·삭제 SQL을 먼저 적용하세요.");
      if (/\/ladder_(tt_entries|tt_entry_players|tt_save_entry|public_tennistown)(\?|$)/.test(path)) throw new Error("테니스타운 SQL을 먼저 적용하세요.");
      throw new Error("DB 초기 설정이 필요합니다. Supabase에서 setup.sql을 실행하세요.");
    }
    throw new Error(result?.message || result?.msg || result?.error_description || "요청을 처리할 수 없습니다.");
  }
  return result;
}

const rest = (table, query = "", options = {}) => api("/rest/v1/ladder_" + table + query, options);

async function adminRecords(table, order, select = "") {
  const pageSize = 500;
  const records = [];
  for (let offset = 0; ; offset += pageSize) {
    const page = await rest(table, `?${select ? `select=${select}&` : ""}order=${order},id.asc&limit=${pageSize}&offset=${offset}`);
    records.push(...page);
    if (page.length < pageSize) return records;
  }
}

async function update(table, id, body, condition = "") {
  const result = await rest(table, "?id=eq." + encodeURIComponent(id) + condition, {
    method: "PATCH", body, prefer: "return=representation"
  });
  if (!result?.length) {
    throw new Error(condition ? "기록이 변경되었습니다. 새로고침하고 다시 시도하세요." : "변경 권한이나 해당 기록을 확인하세요.");
  }
  return result[0];
}

async function remove(table, id, condition = "") {
  const result = await rest(table, "?id=eq." + encodeURIComponent(id) + condition, {
    method: "DELETE", prefer: "return=representation"
  });
  if (!result?.length) throw new Error("기록이 변경되었습니다. 새로고침하고 다시 시도하세요.");
}

async function load() {
  dataChanges += 1;
  if (admin && !session) {
    render();
    return;
  }
  if (admin) {
    const access = await api("/rest/v1/rpc/ladder_admin_access", { method: "POST", body: {} });
    if (!access) {
      storeSession(null);
      render();
      throw new Error("이 계정에 운영 권한이 없습니다. 관리자 등록 SQL을 확인하세요.");
    }
    const [players, meetings, matches] = await Promise.all([
      adminRecords("players", "nickname.asc"),
      adminRecords("meetings", "meeting_date.desc,starts_at.desc,created_at.desc"),
      adminRecords("matches", "round.asc,court.asc")
    ]);
    data = { players, meetings, matches };
  } else {
    data = await api("/rest/v1/rpc/ladder_public_schedule", { method: "POST", body: {}, auth: false });
  }
  [balls, tennistown, ledger, courtSchedule] = await Promise.all([loadBalls(), loadTennistown(), loadLedger(), loadCourtSchedule()]);
  if (selectDefaultMeeting() && !admin && params.has("meeting")) message("이 모임은 아직 공유되지 않았거나 링크가 변경되었습니다.");
  render();
  scheduleLoaded = true;
}

// 보던 모임이 데이터에 없으면 처음 보여줄 모임으로 바꾸고 true를 돌려준다.
function selectDefaultMeeting() {
  if (data.meetings.some(meeting => meeting.id === selected)) return false;
  selected = defaultMeetingId(data.meetings, today(), !admin);
  selectedRound = null;
  return true;
}

// 회원 화면 자동 갱신: 다른 코트의 점수가 새로고침 없이 보이게 일정만 다시 읽는다(공·테니스타운·코트 일정은 읽지 않는다).
// 보는 중이거나 입력 중인 것이 지워질 수 있으면 건너뛰고 다음 차례에 다시 본다.
const refreshBlocked = () => busy || document.visibilityState !== "visible"
  || Boolean(root.querySelector("dialog[open], .public-match-actions details[open]"))
  || Boolean(document.activeElement?.matches("input, select, textarea"));

async function refreshSchedule() {
  if (!scheduleLoaded || checkingSchedule || refreshBlocked()) return;
  checkingSchedule = true;
  const seen = dataChanges;
  try {
    // 화면을 가렸다 돌아오면 요청이 끝나지 않고 남을 수 있어, 다음 갱신이 막히지 않게 시간 제한을 둔다.
    const next = await api("/rest/v1/rpc/ladder_public_schedule", { method: "POST", body: {}, auth: false, signal: AbortSignal.timeout?.(20000) });
    // 본문을 받다 끊기면 api()가 오류 대신 null을 주므로, 일정이 아니면 지금 data를 둔다.
    if (!Array.isArray(next?.meetings)) return;
    if (seen !== dataChanges || refreshBlocked() || JSON.stringify(next) === JSON.stringify(data)) return;
    data = next;
    selectDefaultMeeting();
    renderInPlace();
  } catch {
    // 알림 없이 지금 화면을 둔다.
  } finally {
    checkingSchedule = false;
  }
}

// 다시 그려도 보던 자리와 버튼 초점을 지킨다. 위 순서에 점수가 들어오면 카드 높이가 바뀌므로, 화면에 보이던 첫 카드를 기준으로 맞춘다.
function renderInPlace() {
  const y = window.scrollY;
  const anchor = y > 0 ? [...root.querySelectorAll(".match[id]")].find(card => card.getBoundingClientRect().bottom > 0) : null;
  const top = anchor?.getBoundingClientRect().top;
  const focused = document.activeElement;
  const focusKey = root.contains(focused) && focused.matches("button") ? JSON.stringify(focused.dataset) : null;
  // 내 경기 줄과 거기서 옮겨 간 경기 카드는 id로 초점을 되돌린다(줄은 다음 경기가 바뀌면 data 값이 달라진다).
  const focusId = root.contains(focused) ? focused.id : "";
  const jumped = focused?.dataset?.jumped;
  render();
  const moved = anchor && document.getElementById(anchor.id);
  if (moved) window.scrollBy({ top: moved.getBoundingClientRect().top - top, behavior: "instant" });
  else window.scrollTo({ top: y, behavior: "instant" });
  const same = focusId ? document.getElementById(focusId)
    : focusKey && [...root.querySelectorAll("button")].find(button => JSON.stringify(button.dataset) === focusKey);
  if (same && jumped !== undefined) same.dataset.jumped = "";
  same?.focus({ preventScroll: true });
}

// 코트 예약 장부. 운영진 전용이라 회원 화면에서는 부르지 않는다.
async function loadLedger() {
  if (!admin) return null;
  try {
    const [courtAccounts, courtBookings, courtNotes] = await Promise.all([
      adminRecords("court_accounts", "sort_order.asc,created_at.asc"),
      adminRecords("court_bookings", "play_date.asc,starts_at.asc"),
      // 월 메모만 못 읽어도 판은 보여 준다(null). month가 기본키라 id 정렬을 붙이는 adminRecords를 쓰지 않는다
      rest("court_month_notes", "?select=*&order=month.asc&limit=200").catch(() => null)
    ]);
    return { courtAccounts, courtBookings, courtNotes };
  } catch {
    return null;
  }
}

// 회원 달력의 예약된 코트. 공개 함수가 없거나 실패하면 달력에 모임만 보인다.
async function loadCourtSchedule() {
  if (admin) return null;
  try {
    return await api("/rest/v1/rpc/ladder_public_court_schedule", { method: "POST", body: {}, auth: false });
  } catch {
    return null;
  }
}

async function loadBalls() {
  try {
    if (admin) return { purchases: await adminRecords("ball_purchases", "purchased_on.desc,created_at.desc") };
    return await api("/rest/v1/rpc/ladder_public_ball_status", { method: "POST", body: {}, auth: false });
  } catch {
    return null;
  }
}

// 출전 1건(연결 선수 목록 포함)을 선수별 기록 줄로 펼친다. 회원 공개 함수가 주는 줄과 같은 모양이다:
// id는 출전 id이므로 페어를 이루는 두 줄은 id가 같다. 줄은 entry_id + player_id로 구분한다.
// 줄에는 출전의 updated_at(수정·삭제 충돌 확인용)과 outside_partner(수정할 때 그대로 돌려 보냄)도 남긴다.
function tennistownRows(entries) {
  const rows = [];
  for (const { ladder_tt_entry_players: links = [], ...entry } of entries) {
    const sorted = [...links].sort((a, b) => a.player_id.localeCompare(b.player_id));
    for (const link of sorted) {
      const other = sorted.find(item => item.player_id !== link.player_id);
      const partner = entry.outside_partner ? { name: entry.outside_partner }
        : other ? { player_id: other.player_id, nickname: nickname(other.player_id) } : null;
      rows.push({ ...entry, entry_id: entry.id, player_id: link.player_id, first_tt_entry: link.first_tt_entry, partner });
    }
  }
  return rows;
}

// 기록 한 줄은 entry_id + player_id로 찾는다(페어는 두 줄이 같은 id를 가진다).
const tennistownRecord = (entryId, playerId) =>
  tennistown?.results.find(item => item.entry_id === entryId && item.player_id === playerId);

// 만들기·수정은 저장 함수 하나로 출전과 연결 선수를 한 번에 저장한다(수정은 읽었을 때의 updated_at이 같을 때만).
// players는 [{ player_id, first_tt_entry? }]이고 first_tt_entry를 빼면 그 선수의 기존 값을 그대로 둔다.
function saveTennistownEntry(entryId, updatedAt, entry, players) {
  return api("/rest/v1/rpc/ladder_tt_save_entry", {
    method: "POST",
    body: { p_entry_id: entryId, p_expected_updated_at: updatedAt, p_entry: entry, p_players: players }
  });
}

const isDoublesType = type => ["md", "xd", "wd"].includes(type);

// 폼 하나로 저장할 출전 정보와 연결 선수를 정한다. current는 이미 저장된 줄(새로 만들면 없음)이고, playerId는 이 폼을 연 선수다.
// 파트너는 복식에서만 둘 수 있다. 폼에 파트너 칸이 없으면(복식) 지금 연결을 그대로 둔다.
// removed는 이 저장으로 기록에서 빠지는 파트너(클럽원)의 닉네임이다.
function tennistownPlan(form, playerId, current) {
  const { first_tt_entry, ...entry } = tennistownPayload(form);
  const linked = current ? tennistown.results.filter(item => item.entry_id === current.entry_id && item.player_id !== playerId) : [];
  let outside = current?.outside_partner ?? "", others = linked.map(item => item.player_id);
  if (!isDoublesType(entry.event_type)) {
    outside = "";
    others = [];
  } else if (form.has("partner_player")) {
    const choice = String(form.get("partner_player"));
    if (choice === "__out") {
      outside = String(form.get("outside_partner") ?? "").trim();
      if (!outside) throw new Error("클럽 밖 파트너 이름을 입력하세요.");
      if (outside.length > 50) throw new Error("클럽 밖 파트너 이름은 50자 이하로 입력하세요.");
      others = [];
    } else if (choice) {
      const partner = data.players.find(item => item.id === choice);
      if (!partner || partner.kind !== "member" || choice === playerId || (partner.archived && !others.includes(choice))) {
        throw new Error("파트너는 보관되지 않은 클럽원만 고를 수 있습니다.");
      }
      outside = "";
      others = [choice];
    } else {
      outside = "";
      others = [];
    }
  }
  // 첫 출전 표시는 이 폼의 선수 것만 바꾼다. 이미 연결된 파트너는 값을 보내지 않아 그대로 두고, 테니스타운이 아닌 대회면 모두 끈다.
  const off = entry.source !== "tennistown";
  const partners = others.map(id => linked.some(item => item.player_id === id) && !off ? { player_id: id } : { player_id: id, first_tt_entry: false });
  return {
    entry: { ...entry, outside_partner: outside },
    players: [{ player_id: playerId, first_tt_entry }, ...partners],
    removed: linked.filter(item => !others.includes(item.player_id)).map(item => nickname(item.player_id))
  };
}

// 저장하면 연결된 파트너의 기록에서 이 대회가 빠질 때만 묻는다. 규칙에 어긋난 입력은 여기서 막지 않고 저장 단계에서 알린다.
function confirmPartnerRemoval(action, form, dataset) {
  if (action !== "tt-result" && action !== "tt-result-edit") return true;
  try {
    const current = action === "tt-result-edit" ? tennistownRecord(dataset.id, dataset.player) : undefined;
    const { removed } = tennistownPlan(form, current?.player_id ?? dataset.player, current);
    return !removed.length || window.confirm(`${removed.join(", ")} 님의 기록에서 이 대회가 지워집니다. 저장할까요?`);
  } catch {
    return true;
  }
}

// 운영과 회원 모두 { players, results } 모양이다. SQL 적용 전이거나 읽지 못하면 null이다.
async function loadTennistown() {
  try {
    if (!admin) return await api("/rest/v1/rpc/ladder_public_tennistown", { method: "POST", body: {}, auth: false });
    return {
      players: data.players.filter(player => !player.archived && !isGuest(player)),
      results: tennistownRows(await adminRecords("tt_entries", "final_date.desc", "*,ladder_tt_entry_players(player_id,first_tt_entry)"))
    };
  } catch {
    return null;
  }
}

function meetingBallUsage(meeting) {
  return meeting.ball_usage ?? balls?.usage?.[meeting.id] ?? {};
}

function courtBallCount(meeting, court) {
  const count = Number(meetingBallUsage(meeting)[court]);
  return Number.isInteger(count) && count >= 0 ? count : 1;
}

function meetingBallTotal(meeting) {
  if (meeting.cancellation_reason) return 0;
  return meeting.courts.reduce((sum, court) => sum + courtBallCount(meeting, court), 0);
}

// 재고 계산에 들어가는 모임: 첫 구매일부터 오늘까지. 재고의 "사용"과 사용 이력이 같은 범위를 쓰도록 한곳에 둔다.
function ballRangeMeetings(startDate) {
  return data.meetings.filter(meeting => meeting.meeting_date >= startDate && meeting.meeting_date <= today());
}

function ballStock() {
  if (!balls) return null;
  if (!admin) return { purchased: balls.purchased_cans ?? 0, used: balls.used_cans ?? 0, startDate: balls.start_date };
  const purchases = balls.purchases;
  if (!purchases.length) return { purchased: 0, used: 0, startDate: null };
  const startDate = purchases.reduce((min, item) => item.purchased_on < min ? item.purchased_on : min, purchases[0].purchased_on);
  const used = ballRangeMeetings(startDate).reduce((sum, meeting) => sum + meetingBallTotal(meeting), 0);
  return { purchased: purchases.reduce((sum, item) => sum + entryCans(item), 0), used, startDate };
}

function ballPips(count) {
  const shown = Math.min(count, 6);
  return `<span class="ball-pips" aria-hidden="true">${'<i></i>'.repeat(shown)}${count > shown ? `<b>+${count - shown}</b>` : ""}</span>`;
}

function ballUsagePanel(meeting, editable) {
  if (!balls || meeting.cancellation_reason) return "";
  const stock = ballStock();
  const remaining = stock.purchased - stock.used;
  const open = !meeting.closed;
  const rows = meeting.courts.map(court => {
    const count = courtBallCount(meeting, court);
    const name = escapeHtml(court);
    const controls = !open ? "" : editable
      ? `<span class="ball-stepper" role="group" aria-label="${name} 캔볼 수량">
          <button type="button" class="secondary" data-click="ball-adjust" data-id="${meeting.id}" data-court="${name}" data-delta="-1"${count === 0 ? " disabled" : ""} aria-label="${name} 캔볼 1캔 빼기">−</button>
          <button type="button" class="secondary" data-click="ball-adjust" data-id="${meeting.id}" data-court="${name}" data-delta="1" aria-label="${name} 캔볼 1캔 추가">+</button>
        </span>`
      : `<button type="button" class="secondary ball-add" data-click="ball-add" data-id="${meeting.id}" data-court="${name}" aria-label="${name} 새 공 1캔 추가">1캔 추가</button>`;
    return `<li class="ball-row"><strong>${name}</strong>${ballPips(count)}<span class="ball-count">${count}캔</span>${controls}</li>`;
  }).join("");
  const stockText = stock.startDate ? `남은 재고 ${remaining}캔` : "구매 기록이 아직 없습니다";
  const guide = !open
    ? '<p class="meta">마감된 모임이라 사용량이 확정되었습니다.</p>'
    : editable
      ? '<p class="meta">코트마다 1캔이 기본으로 잡힙니다. 회원이 추가한 캔이 맞는지 확인한 뒤 모임을 마감하세요.</p>'
      : '<p class="meta">코트마다 1캔이 기본으로 잡혀 있습니다. 공이 넘어가 새 캔을 땄을 때만 눌러 주세요.</p>';
  const summary = editable
    ? `캔볼 ${meetingBallTotal(meeting)}캔 사용<span class="ball-stock-note${stock.startDate && remaining <= lowBallStock ? " low" : ""}">${stockText}</span>`
    : open ? "새 공 추가" : `캔볼 ${meetingBallTotal(meeting)}캔 사용`;
  return `<details class="ball-usage${editable ? "" : " is-public"}"${open ? " open" : ""}><summary>${summary}</summary>
    <ul class="ball-rows">${rows}</ul>${guide}</details>`;
}

function entryCans(entry) {
  return (entry.boxes ?? 0) * cansPerBox + (entry.cans ?? 0);
}

function entryAmount(entry) {
  return entry.boxes ? `박스 ${entry.boxes}개(${entry.boxes * cansPerBox}캔)` : `낱개 ${entry.cans}캔`;
}

function stampText(value) {
  if (!value) return "";
  return new Date(value).toLocaleString("ko-KR", {
    timeZone: "Asia/Seoul", year: "2-digit", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  });
}

function ballEntryFields(entry = {}) {
  const unit = entry.cans ? "cans" : "boxes";
  const count = entry.cans ?? entry.boxes ?? 1;
  return `<label class="field">날짜<input type="date" name="purchased_on" value="${escapeHtml(entry.purchased_on ?? today())}" required></label>
    <label class="field">구분<select name="unit">
      <option value="boxes"${unit === "boxes" ? " selected" : ""}>박스 구매</option>
      <option value="cans"${unit === "cans" ? " selected" : ""}>낱개 구매</option>
    </select></label>
    <label class="field">수량<input type="number" name="count" min="1" max="500" value="${count}" inputmode="numeric" required></label>
    <label class="field ball-entry-note">메모<input name="note" maxlength="100" value="${escapeHtml(entry.note ?? "")}" placeholder="예: 기존 재고, 대회 남은 공"></label>`;
}

function ballEntryRow(entry) {
  const id = escapeHtml(entry.id);
  const label = `${escapeHtml(entry.purchased_on)} ${entryAmount(entry)}`;
  const stamps = `작성 ${stampText(entry.created_at)}${entry.updated_at ? ` · 수정 ${stampText(entry.updated_at)}` : ""}`;
  return `<li class="ball-entry"><div class="ball-entry-main">
      <span class="ball-entry-date">${escapeHtml(entry.purchased_on)}</span>
      <strong>${entryAmount(entry)}</strong>
      ${entry.note ? `<span class="ball-entry-memo">${escapeHtml(entry.note)}</span>` : ""}
      <span class="meta ball-entry-stamp">${stamps}</span></div>
    <details class="ball-entry-edit"><summary aria-label="${label} 기록 수정">수정</summary>
      <form class="ball-entry-form" data-action="ball-entry-edit" data-id="${id}">${ballEntryFields(entry)}
        <div class="ball-entry-buttons"><button>수정 저장</button>
        <button type="button" class="secondary ball-entry-delete" data-click="delete-ball-purchase" data-id="${id}" aria-label="${label} 기록 삭제">삭제</button></div>
      </form></details></li>`;
}

// 모임 날짜별 사용 이력. 재고 계산과 같은 범위(첫 구매일부터 오늘까지)의 모임을 최신순으로 보여주므로 합계가 재고의 "사용"과 같다.
// 취소된 모임은 사용량 0이라 뺀다. 마감 전 모임은 코트 수만큼(저장된 값이 있으면 그 값) 이미 재고에 들어 있어 "확정 전"으로 표시한다.
function ballHistory(stock) {
  const meetings = ballRangeMeetings(stock.startDate).filter(meeting => !meeting.cancellation_reason)
    .sort((a, b) => b.meeting_date.localeCompare(a.meeting_date) || String(b.starts_at ?? "").localeCompare(String(a.starts_at ?? "")));
  if (!meetings.length) return "";
  // 올해 모임은 "12-18"처럼, 올해가 아닌 모임만 "2025-12-30"처럼 연도를 붙인다.
  const thisYear = today().slice(0, 4);
  const dateText = date => date.startsWith(thisYear) ? date.slice(5) : date;
  const total = meetings.reduce((sum, meeting) => sum + meetingBallTotal(meeting), 0);
  const row = meeting => `<li class="ball-history-row">
      <div class="ball-history-main"><time datetime="${escapeHtml(meeting.meeting_date)}">${escapeHtml(dateText(meeting.meeting_date))}</time>
        <strong>${escapeHtml(meeting.venue)}</strong>${meeting.closed ? "" : '<span class="badge">확정 전</span>'}</div>
      <span class="ball-history-courts">${meeting.courts.map(court => `<span>${escapeHtml(court)} ${courtBallCount(meeting, court)}캔</span>`).join(" · ")}</span>
      <strong class="ball-history-total"><span class="visually-hidden">합계 </span>${meetingBallTotal(meeting)}캔</strong></li>`;
  return `<details class="ball-history"><summary>사용 이력 ${meetings.length}건 · ${total}캔</summary>
    <ul class="list">${meetings.map(row).join("")}</ul></details>`;
}

function ballStockPanel() {
  if (!balls) return `<section class="panel" id="ball-stock"><h2>캔볼 재고</h2>
    <p class="meta">Supabase에서 ball-stock.sql을 실행하면 캔볼 재고를 관리할 수 있습니다.</p></section>`;
  const stock = ballStock();
  const remaining = stock.purchased - stock.used;
  const low = stock.startDate && remaining <= lowBallStock;
  const summary = stock.startDate
    ? `<p class="ball-stock-total${low ? " low" : ""}"><strong>${remaining}캔</strong> 남음</p>
      <p class="meta">${stock.startDate}부터 입고 ${stock.purchased}캔, 사용 ${stock.used}캔. 오늘까지 열린 모임만 사용량에 넣습니다.</p>
      ${low ? '<p class="ball-stock-warning">다음 모임 전에 박스 구매가 필요합니다.</p>' : ""}`
    : '<p class="meta">첫 재고 기록일부터 모임별 사용량을 빼서 재고를 계산합니다. 이미 있는 공은 낱개 구매로 넣고 메모에 기존 재고라고 남기세요.</p>';
  const list = balls.purchases.length ? `<details class="ball-purchases"><summary>재고 기록 ${balls.purchases.length}건</summary>
    <ul class="list ball-entries">${balls.purchases.map(ballEntryRow).join("")}</ul></details>` : "";
  return `<section class="panel stack" id="ball-stock"><h2>캔볼 재고</h2>${summary}
    <form class="ball-entry-form" data-action="ball-purchase">${ballEntryFields()}
      <div class="ball-entry-buttons"><button>기록 추가</button></div>
    </form>${list}${stock.startDate ? ballHistory(stock) : ""}</section>`;
}

const won = value => value.toLocaleString("ko-KR") + "원";

const ledgerLoadError = '<p class="meta">코트 예약 장부를 불러오지 못했습니다. 새로고침해도 같으면 코트 예약 SQL이 적용됐는지 확인하세요.</p>';

// ───────── 코트 예약 ─────────
const courtFieldNames = { account_id: "계정", play_date: "이용일", starts_at: "시작", ends_at: "끝", court: "코트", amount: "금액", status: "상태", applied_on: "신청일" };
const courtReasons = { rain: "우천", club: "클럽 사정" };
const courtFlags = { reason: "사유 선택", return: "반환 대기", unpaid: "미지급" };
const activeCourtAccounts = () => ledger.courtAccounts.filter(account => !account.archived);
const courtAccountLabel = id => ledger.courtAccounts.find(account => account.id === id)?.label ?? "알 수 없는 계정";
const courtHour = time => Number(String(time).slice(0, 2));
const shortDay = date => { const { month, day, weekday } = dateParts(date); return `${month}/${day}(${weekday})`; };
const courtTime = booking => `${courtHour(booking.starts_at)}~${courtHour(booking.ends_at)}시`;

function courtHourOptions(selected) {
  const hours = [...new Set([...Array.from({ length: 18 }, (_, i) => i + 6), selected].filter(Number.isFinite))].sort((a, b) => a - b);
  return hours.map(hour => `<option value="${hour}"${hour === selected ? " selected" : ""}>${hour}시</option>`).join("");
}

const hhmm = time => String(time ?? "").slice(0, 5);
const courtMonthBookings = month => ledger.courtBookings.filter(booking => booking.play_date.slice(0, 7) === month);
const courtFreeAccount = () => activeCourtAccounts().find(account => !isClubExpense(account));
// 클럽 이름 뒤에 붙는 조사(으로/로)
const withRo = text => { const code = text.charCodeAt(text.length - 1) - 0xAC00; return text + (code >= 0 && code <= 11171 && code % 28 !== 0 && code % 28 !== 8 ? "으로" : "로"); };

// 새 예약(booking에 id가 없음)의 시간은 그 달 평소 시간으로 시작한다. 클럽 비용 아님 계정은 예약번호·금액·신청일·지급일·상태를 숨기고(비활성) 저장 때 비운다.
function courtFields(booking = {}, usual = null) {
  const accounts = ledger.courtAccounts.filter(account => !account.archived || account.id === booking.account_id);
  const current = accounts.find(account => account.id === booking.account_id) ?? accounts[0];
  const free = Boolean(current) && !isClubExpense(current) && Boolean(booking.account_id);
  const canceled = booking.status === "canceled" && !free;
  const start = booking.starts_at ? courtHour(booking.starts_at) : usual ? courtHour(usual.starts_at) : 20;
  const end = booking.ends_at ? courtHour(booking.ends_at) : usual ? courtHour(usual.ends_at) : 22;
  const day = value => escapeHtml(value ?? "");
  const money = free ? " hidden" : "";
  const off = free ? " disabled" : "";
  return `<label class="field court-wide">계정<select name="account_id" data-usual-start="${usual ? courtHour(usual.starts_at) : ""}" data-usual-end="${usual ? courtHour(usual.ends_at) : ""}">${accounts.map(account =>
      `<option value="${escapeHtml(account.id)}" data-free="${isClubExpense(account) ? "" : "1"}"${account.id === booking.account_id ? " selected" : ""}>${escapeHtml(account.label)}</option>`).join("")}</select></label>
    <label class="field" data-money${money}>예약번호<input name="booking_no" maxlength="30" value="${day(booking.booking_no)}" inputmode="numeric"${off}></label>
    <label class="field">이용일<input type="date" name="play_date" value="${day(booking.play_date ?? today())}" required></label>
    <label class="field">시작<select name="starts_at">${courtHourOptions(start)}</select></label>
    <label class="field">끝<select name="ends_at">${courtHourOptions(end)}</select></label>
    <label class="field">코트(번)<input type="number" name="court" min="1" max="20" inputmode="numeric" value="${booking.court ?? ""}" required></label>
    <label class="field" data-money${money}>금액(원)<input type="number" name="amount" min="0" max="10000000" step="500" inputmode="numeric" value="${booking.amount ?? ""}" required${off}></label>
    <label class="field" data-money${money}>신청일<input type="date" name="applied_on" value="${day(booking.applied_on ?? (booking.id ? "" : today()))}"${off}></label>
    <label class="field" data-money${money}>지급일<input type="date" name="reimbursed_on" value="${day(booking.reimbursed_on ?? (booking.id ? "" : today()))}"${off}></label>
    <label class="field" data-money${money}>상태<select name="status"${off}><option value="paid"${canceled ? "" : " selected"}>결제완료</option><option value="canceled"${canceled ? " selected" : ""}>예약취소</option></select></label>
    <label class="field court-wide">메모<input name="note" maxlength="200" value="${day(booking.note)}"></label>
    <div class="court-cancel court-wide" data-money${canceled ? "" : " hidden"}>
      <label class="field">취소일<input type="date" name="canceled_on" value="${day(booking.canceled_on)}"${off}></label>
      <label class="field">사유<select name="cancel_reason"${off}><option value="">선택 안 함</option>${Object.entries(courtReasons).map(([value, label]) =>
        `<option value="${value}"${booking.cancel_reason === value ? " selected" : ""}>${label}</option>`).join("")}</select></label>
      <label class="field">환불액(원)<input type="number" name="refund_amount" min="0" step="10" inputmode="numeric" value="${booking.refund_amount ?? ""}"${off}></label>
      <label class="field">반환일<input type="date" name="returned_on" value="${day(booking.returned_on)}"${off}></label>
    </div>`;
}

// ── 날짜 × 코트 판(계산은 courts.js, 여기서는 그리기만) ──
function courtCell(booking, usual, tones) {
  const tone = tones.get(booking.account_id) ?? "free";
  const label = courtAccountLabel(booking.account_id);
  const canceled = booking.status === "canceled" && tone !== "free";
  const odd = usual && (hhmm(booking.starts_at) !== usual.starts_at || hhmm(booking.ends_at) !== usual.ends_at);
  const second = tone === "free" ? [] : [
    odd ? courtTime(booking) : "",
    canceled
      ? (booking.cancel_reason ? `취소(${courtReasons[booking.cancel_reason]})${booking.amount === 0 ? " · 금액 없음" : booking.refund_amount != null ? ` · 환불 ${booking.refund_amount.toLocaleString("ko-KR")}` : ""}` : `취소 · ${courtFlags.reason}`)
      : booking.amount.toLocaleString("ko-KR")
  ].filter(Boolean);
  const open = courtDetail?.type === "booking" && courtDetail.id === booking.id;
  return `<button type="button" class="cb-cell cb-${tone}${canceled ? " is-canceled" : ""}" data-click="court-cell" data-id="${escapeHtml(booking.id)}" aria-expanded="${open}" aria-controls="court-detail"
      aria-label="${escapeHtml(`${shortDay(booking.play_date)} ${booking.court}번 코트 ${[label, ...second].join(", ")}`)}"><span>${escapeHtml(label)}</span>${second.length ? `<small>${escapeHtml(second.join(" · "))}</small>` : ""}</button>`;
}

function courtBoardView(month) {
  const board = courtBoard(courtMonthBookings(month), month);
  if (!board.days.length) return '<p class="meta">이 달 예약이 없습니다.</p>';
  const tones = accountTones(ledger.courtAccounts);
  const emptyCell = (date, court) => {
    const open = courtDetail && courtDetail.type !== "booking" && courtDetail.date === date && courtDetail.court === court;
    return `<button type="button" class="cb-cell cb-empty" data-click="court-empty" data-date="${date}" data-court="${court}" aria-expanded="${Boolean(open)}" aria-controls="court-detail"
      aria-label="${shortDay(date)} ${court}번 코트 빈 칸"><span aria-hidden="true">+</span></button>`;
  };
  return `<div class="cb-scroll" role="region" aria-label="코트 예약 판" tabindex="0">
    <table class="cb-board${board.courts.length > 4 ? " many" : ""}" style="--cb-cols:${board.courts.length}">
      <caption class="visually-hidden">${month.slice(0, 4)}년 ${Number(month.slice(5))}월 날짜별 코트 예약</caption>
      <thead><tr><th scope="col" class="cb-date">날짜</th>${board.courts.map(court => `<th scope="col">${court}번</th>`).join("")}</tr></thead>
      <tbody>${board.days.map(day => `<tr><th scope="row" class="cb-date"><span>${dateParts(day.date).month}/${dateParts(day.date).day}</span><small>(${dateParts(day.date).weekday})</small></th>${day.cells.map((list, index) =>
        `<td>${list.length ? list.map(booking => courtCell(booking, board.usual, tones)).join("") : emptyCell(day.date, board.courts[index])}</td>`).join("")}</tr>${
        day.date === courtDetailDate() ? `<tr class="cb-detail-row"><td colspan="${board.courts.length + 1}">${courtDetailPanel(month)}</td></tr>` : ""}`).join("")}</tbody>
    </table></div>`;
}

// 패널이 열릴 행(누른 칸의 날짜)
const courtDetailDate = () => courtDetail?.type === "booking" ? ledger.courtBookings.find(item => item.id === courtDetail.id)?.play_date : courtDetail?.date;

// 누른 행 바로 아래에 판 전체 너비로 여는 패널: 예약 수정 / 빈 칸(클럽 비용 아님 표시·예약 추가) / 빈 칸에서 연 예약 추가
function courtDetailPanel(month) {
  if (!courtDetail) return "";
  const usual = usualTime(courtMonthBookings(month));
  const close = '<button type="button" class="secondary" data-click="court-detail-close">닫기</button>';
  if (courtDetail.type === "booking") {
    const booking = ledger.courtBookings.find(item => item.id === courtDetail.id);
    if (!booking) return "";
    const id = escapeHtml(booking.id);
    return `<section class="cb-detail" id="court-detail" tabindex="-1" aria-label="예약 수정"><h4>${escapeHtml(`${shortDay(booking.play_date)} ${courtTime(booking)} · ${booking.court}번 코트 · ${courtAccountLabel(booking.account_id)}`)}</h4>
      <form class="court-form" data-action="court-booking-edit" data-id="${id}">${courtFields(booking, usual)}
        <div class="ball-entry-buttons"><button>수정 저장</button>
        <button type="button" class="secondary ball-entry-delete" data-click="delete-court-booking" data-id="${id}">삭제</button>${close}</div></form></section>`;
  }
  const where = `${shortDay(courtDetail.date)} · ${courtDetail.court}번 코트`;
  if (courtDetail.type === "add") {
    return `<section class="cb-detail" id="court-detail" tabindex="-1" aria-label="예약 추가"><h4>${escapeHtml(where)} 예약 추가</h4>
      <form class="court-form" data-action="court-booking" id="court-add-cell">${courtFields({ play_date: courtDetail.date, court: courtDetail.court }, usual)}
        <div class="ball-entry-buttons"><button>예약 추가</button>${close}</div></form></section>`;
  }
  const free = courtFreeAccount();
  return `<section class="cb-detail" id="court-detail" tabindex="-1" aria-label="빈 칸"><h4>${escapeHtml(where)}</h4>
    <div class="cb-empty-actions">
      <button type="button" data-click="court-free" data-date="${courtDetail.date}" data-court="${courtDetail.court}"${free ? "" : " disabled"}>${free ? escapeHtml(withRo(free.label)) + " 표시" : "클럽 비용 아님 표시"}</button>
      <button type="button" class="secondary" data-click="court-add-here" data-date="${courtDetail.date}" data-court="${courtDetail.court}">예약 추가</button>
    </div>${free ? "" : '<p class="meta">클럽 비용 아님 계정이 없습니다. 아래 예약 계정에서 만들거나 체크하세요.</p>'}</section>`;
}

function courtTodoList(month) {
  const todos = courtTodos(ledger.courtBookings, month, ledger.courtAccounts);
  if (!todos.length) return "";
  const button = ({ booking, flag }) => {
    const id = escapeHtml(booking.id);
    if (flag === "reason") return `<button type="button" class="secondary cb-quick" data-click="court-todo-open" data-id="${id}">${courtFlags.reason}</button>`;
    return `<button type="button" class="secondary cb-quick" data-click="court-mark" data-id="${id}" data-field="${flag === "return" ? "returned_on" : "reimbursed_on"}">${flag === "return" ? "반환 받음" : "보냄"}</button>`;
  };
  return `<section class="cb-todo" aria-labelledby="cb-todo-title"><h4 id="cb-todo-title">할 일 ${todos.length}건</h4>
    <ul class="list">${todos.map(todo => `<li><span>${escapeHtml(`${shortDay(todo.booking.play_date)} · ${todo.booking.court}번 코트 · ${courtAccountLabel(todo.booking.account_id)}`)}</span>${button(todo)}</li>`).join("")}</ul></section>`;
}

function courtNotePanel(month) {
  if (!ledger.courtNotes) return '<p class="meta cb-note-error" role="status">월별 메모를 불러오지 못했습니다</p>';
  const note = ledger.courtNotes.find(item => String(item.month).slice(0, 7) === month)?.note ?? "";
  if (courtNoteEdit) {
    return `<form class="cb-note-form" data-action="court-note" data-month="${month}"><label class="field">${Number(month.slice(5))}월 메모<textarea name="note" maxlength="200" rows="3">${escapeHtml(note)}</textarea></label>
      <p class="meta">200자까지. 비우고 저장하면 메모를 지웁니다.</p>
      <div class="ball-entry-buttons"><button>저장</button><button type="button" class="secondary" data-click="court-note-edit" data-edit="0">취소</button></div></form>`;
  }
  if (note) return `<div class="cb-note" role="note"><p>${escapeHtml(note)}</p><button type="button" class="secondary" data-click="court-note-edit" data-edit="1">수정</button></div>`;
  return '<button type="button" class="secondary cb-note-add" data-click="court-note-edit" data-edit="1">메모 추가</button>';
}

function courtImportPreview() {
  const preview = courtImport?.preview;
  if (!preview) return "";
  const { diff, errors } = preview;
  const changedNames = [...new Set(diff.changed.flatMap(item => item.fields.map(field => courtFieldNames[field])))].join("·");
  const line = row => `${shortDay(row.play_date)} ${courtTime(row)} · ${row.court}번 코트 · ${courtAccountLabel(row.account_id)}${row.holder ? ` · 예약자 ${row.holder}` : ""} · ${row.status === "canceled" && row.amount === 0 ? "금액 없음" : won(row.amount)}${row.status === "canceled" ? " · 취소" : ""}`;
  const saveable = diff.added.length + diff.changed.length;
  return `<div class="court-preview stack" aria-live="polite">
    <p><strong>새 ${diff.added.length}</strong> · 바뀜 ${diff.changed.length}${changedNames ? `(${escapeHtml(changedNames)})` : ""} · 변화 없음 ${diff.same} · 오류 ${errors.length}</p>
    ${errors.length ? `<ul class="list court-errors">${errors.map(error => `<li>${error.line}줄 · ${escapeHtml(error.reason)}</li>`).join("")}</ul>
      <p class="meta">오류가 있는 줄은 저장하지 않고 나머지만 저장합니다.</p>` : ""}
    ${diff.added.length ? `<h4>새 예약</h4><ul class="list">${diff.added.map(row => `<li>${escapeHtml(line(row))}</li>`).join("")}</ul>` : ""}
    ${diff.changed.length ? `<h4>바뀐 예약</h4><ul class="list">${diff.changed.map(item => `<li>${escapeHtml(line(item.row))}<span class="meta"> · ${escapeHtml(item.fields.map(field => courtFieldNames[field]).join("·"))} 바뀜</span></li>`).join("")}</ul>` : ""}
    <label class="chip"><input type="checkbox" data-court-reimburse${courtImport.reimburseNew ? " checked" : ""}>새 예약은 오늘 보낸 것으로 기록</label>
    <button type="button" data-click="court-import-save"${saveable ? "" : " disabled"}>저장</button></div>`;
}

// 예약 계정: 평소에는 한 줄씩 목록으로 보이고, 수정·계정 추가를 누른 자리에만 폼을 연다(한 번에 하나, courtAccountEdit).
function courtAccountForm(account) {
  const id = escapeHtml(account?.id ?? "");
  return `<form class="court-account-form" tabindex="-1" data-action="${account ? "court-account-edit" : "court-account"}"${account ? ` data-id="${id}"` : ""} aria-label="${escapeHtml(account ? `${account.label} 계정 수정` : "계정 추가")}">
      <label class="field">클럽 명칭<input name="label" maxlength="40" value="${escapeHtml(account?.label ?? "")}" required></label>
      <label class="field">예약자 이름<input name="holder_name" maxlength="30" value="${escapeHtml(account?.holder_name ?? "")}" autocomplete="off"></label>
      <label class="chip cb-free-check"><input type="checkbox" name="not_club_expense"${account && !isClubExpense(account) ? " checked" : ""}>클럽 비용 아님</label>
      <p class="meta">클럽 명칭은 예약 사이트에 등록한 이름을 그대로 씁니다. 예약자 이름은 예약 화면에 보이는 본명이며 운영진만 보고, AI 붙여넣기에서 계정을 맞출 때만 씁니다. "클럽 비용 아님"은 요약·합계·할 일에서 빠지고 캡처 없이 판에서만 넣습니다.</p>
      <div class="court-account-buttons"><button>저장</button><button type="button" class="secondary" data-click="court-account-edit" data-target="">취소</button>${account
        ? `<button type="button" class="secondary court-account-archive" data-click="court-account-archive" data-id="${id}">${account.archived ? "복구" : "보관"}</button>` : ""}</div></form>`;
}

function courtAccountsPanel() {
  const tones = accountTones(ledger.courtAccounts);
  const rows = ledger.courtAccounts.map(account => {
    if (courtAccountEdit === account.id) return `<li>${courtAccountForm(account)}</li>`;
    const holder = (account.holder_name ?? "").trim();
    const detail = [holder || (isClubExpense(account) ? "예약자 이름 없음" : ""), isClubExpense(account) ? "" : "클럽 비용 아님", account.archived ? "보관" : ""].filter(Boolean).join(" · ");
    return `<li class="court-account${account.archived ? " is-archived" : ""}"><span class="cb-swatch cb-${tones.get(account.id)}" aria-hidden="true"></span>
        <span class="court-account-name"><strong>${escapeHtml(account.label)}</strong> <span class="meta">${escapeHtml(detail)}</span></span>
        <button type="button" class="secondary cb-quick" data-click="court-account-edit" data-target="${escapeHtml(account.id)}" aria-label="${escapeHtml(account.label)} 수정">수정</button></li>`;
  }).join("");
  return `<details class="ball-purchases" id="court-accounts" data-player-group><summary>예약 계정 ${activeCourtAccounts().length}개</summary>
    <ul class="list">${rows}</ul>
    ${courtAccountEdit === "new" ? courtAccountForm(null) : '<button type="button" class="secondary court-account-add" data-click="court-account-edit" data-target="new">계정 추가</button>'}</details>`;
}

function courtsPanel() {
  if (!ledger) return `<section class="panel" id="courts">${ledgerLoadError}</section>`;
  const month = courtMonth;
  const summary = monthSummary(ledger.courtBookings, month, ledger.courtAccounts);
  const tones = accountTones(ledger.courtAccounts);
  // 돌려받은 돈은 0이 아닐 때만 끼운다. 좁으면 항목 사이에서만 줄이 바뀐다.
  const figures = value => [["보낸 돈", value.sent], ...(value.returned ? [["돌려받은 돈", value.returned]] : []), ["돌려받을 돈", value.toReturn], ["클럽 부담", value.clubCost]];
  const nav = `<div class="month-nav"><button type="button" class="secondary" data-click="court-month" data-delta="-1" aria-label="이전 달">‹</button>
      <h3 aria-live="polite">${month.slice(0, 4)}년 ${Number(month.slice(5))}월</h3>
      <button type="button" class="secondary" data-click="court-month" data-delta="1" aria-label="다음 달">›</button></div>`;
  const legend = summary.byAccount.length ? `<ul class="cb-legend" aria-label="계정별 건수와 합계">${summary.byAccount.map(item =>
    `<li><span class="cb-swatch cb-${tones.get(item.account_id)}" aria-hidden="true"></span><strong>${escapeHtml(item.label)}</strong><span class="meta">${item.count}건 · ${won(item.amount)}</span></li>`).join("")}</ul>` : "";
  return `<section class="panel stack" id="courts">${nav}
    ${courtNotePanel(month)}
    <p class="cb-summary">${figures(summary).map(([name, value], index) => `<span class="nowrap">${index ? "· " : ""}${name} <strong>${value.toLocaleString("ko-KR")}</strong></span>`).join(" ")}</p>
    ${courtTodoList(month)}
    <div class="court-tools" role="group" aria-label="예약 등록">
      <button type="button" class="${courtTool === "add" ? "" : "secondary"}" data-click="court-tool" data-tool="add" aria-expanded="${courtTool === "add"}" aria-controls="court-add">예약 추가</button>
      <button type="button" class="${courtTool === "import" ? "" : "secondary"}" data-click="court-tool" data-tool="import" aria-expanded="${courtTool === "import"}" aria-controls="court-import">AI로 한꺼번에 등록</button>
    </div>
    ${courtTool === "add" ? `<form class="court-form court-tool-panel" id="court-add" data-action="court-booking">${courtFields({}, usualTime(courtMonthBookings(month)))}
      <div class="ball-entry-buttons"><button>예약 추가</button></div></form>` : ""}
    ${courtTool === "import" ? `<div class="stack court-import court-tool-panel" id="court-import">
      <p class="meta">요청문을 AI에 붙이고 계정별 예약 내역 캡처를 첨부한 뒤, 답으로 받은 표를 아래에 붙여넣으세요.</p>
      <button type="button" class="secondary" data-click="court-copy-prompt">AI 요청문 복사</button>
      <label class="field">AI가 정리한 표<textarea name="court-text" id="court-import-text" rows="8" placeholder="예약자 / 계정 / 예약번호 / 이용일 / 시작 / 끝 / 코트 / 금액 / 상태 / 신청일">${escapeHtml(courtImport?.text ?? "")}</textarea></label>
      <button type="button" data-click="court-preview">미리보기</button>${courtImportPreview()}</div>` : ""}
    ${courtBoardView(month)}
    ${legend}
    ${courtAccountsPanel()}</section>`;
}

function clubPanel() {
  const tabs = clubTabs.map(([key, label]) => `<button type="button" data-club-tab="${key}" aria-pressed="${key === clubTab}">${label}</button>`).join("");
  const body = { courts: courtsPanel, ball: ballStockPanel }[clubTab]();
  return `<div class="meeting-tabs club-tabs" role="group" aria-label="클럽 운영 화면">${tabs}</div>
    <div class="meeting-tab-body stack">${body}</div>`;
}

function meetingLabel(meeting) {
  return escapeHtml(meeting.meeting_date + " · " + meeting.venue + (meeting.cancellation_reason ? " · 취소" : ""));
}

function meetingSelector() {
  if (!data.meetings.length) return "";
  const options = data.meetings.map(meeting =>
    `<option value="${meeting.id}" ${meeting.id === selected ? "selected" : ""}>${meetingLabel(meeting)}</option>`
  ).join("");
  return `<label class="field">모임 선택<select id="meeting-select">${options}</select></label>`;
}

function matchOdds(match) {
  if (matchMode(match) !== "ladder" || match.canceled) return "";
  const { expectedA, ratingA, ratingB, stakeA, stakeB } = matchStakes(ratingDetails(), match, data.players);
  const percent = Math.round(expectedA * 100);
  const points = value => Math.round(value).toLocaleString("ko-KR");
  const stake = ({ win, loss }) => `<span class="stake"><b class="up">${signed(win)}</b> / <b class="down">${signed(loss)}</b></span>`;
  return `<div class="match-odds" role="group" aria-label="예상 승률 A팀 ${percent}%, B팀 ${100 - percent}%">
    <div class="odds-row"><span><strong>${percent}%</strong> 평균 ${points(ratingA)}</span><span class="odds-label">예상 승률</span><span>평균 ${points(ratingB)} <strong>${100 - percent}%</strong></span></div>
    <div class="odds-bar" aria-hidden="true"><span style="width:${percent}%"></span></div>
    <div class="odds-row stakes">${stake(stakeA)}<span class="odds-label">이기면 / 지면</span>${stake(stakeB)}</div>
  </div>`;
}

function matchChangeLine(match) {
  const record = ratingDetails().changes.get(match.id);
  if (!record) return "";
  return `<p class="meta match-changes">${[match.a1, match.a2, match.b1, match.b2].map(id =>
    `<span>${matchPlayerName(id)} ${deltaChip(record[id].delta)}</span>`).join("")}</p>`;
}

function matchCard(match, meeting, editable) {
  const scored = isScored(match);
  const kind = matchScoreKind(match);
  const score = scored ? scoreDisplay(match) : "vs";
  const status = scored ? ({ timed: "시간 종료", tiebreak: "타이브레이크" }[kind] ?? "") : "경기 예정";
  const courtIndex = meeting.courts?.indexOf(match.court) ?? -1;
  const courtNumber = match.court.trim().match(/^([1-8])(?:\s*코트)?$/)?.[1];
  const isCorrectionTarget = editable && match.id === correctionMatchId;
  const card = `<article id="match-${escapeHtml(match.id)}" class="match court-tone-${courtNumber ?? courtIndex + 1}${editable ? "" : " public-match"}${isCorrectionTarget ? " correction-target" : ""}" tabindex="-1">`;
  const heading = `<span class="row"><strong class="court-label">${escapeHtml(match.court)}</strong>
    <span class="meta">${[matchMode(match) === "ladder" ? "래더" : "일반", status].filter(Boolean).join(" · ")}</span></span>`;
  const team = key => [match[key + "1"], match[key + "2"]].map(id => {
    const side = returnSide(match, key, id);
    const me = !editable && id === myPlayer();
    return `<button type="button" class="profile-name${me ? " is-me" : ""}" data-player-profile="${escapeHtml(id)}"><span class="match-player-name">${matchPlayerName(id)}</span>${me ? '<span class="visually-hidden">(나)</span>' : ""}
      ${side ? `<small class="side-tag side-${side}">${returnSides[side]}</small>` : ""}${matchChange(match, id) ? `<span class="delta-break" aria-hidden="true"></span>${deltaChip(matchChange(match, id).delta)}` : ""}</button>`;
  }).join("");
  const outcome = Math.sign(match.score_a - match.score_b);
  const publicScore = scored
    ? `<span class="match-score">${resultBadge(outcome)}<span class="score">${score}</span>${resultBadge(-outcome)}</span>`
    : `<span class="score match-versus">${score}</span>`;
  const teams = `<span class="match-line public-match-line"><span class="match-team">${team("a")}</span>
    ${publicScore}<span class="match-team">${team("b")}</span></span>`;
  const canScore = !editable && canEnterScore(match, meeting);
  const canPosition = !editable && canEnterPosition(match, meeting);
  return `${card}
    ${heading}
    ${editable ? scoreForm(match) : teams}
    ${editable && scored ? matchChangeLine(match) : ""}
    ${scored ? "" : matchOdds(match)}
    ${canScore || canPosition ? `<div class="public-match-actions">
      ${canPosition ? `<details><summary>리턴 자리 정하기</summary>${positionForm(match)}</details>` : ""}
      ${canScore ? `<details><summary>점수 입력</summary>${scoreForm(match, true)}</details>` : ""}
    </div>` : ""}
    ${editable ? `<details class="court-move"><summary>리턴 자리 정정</summary>${positionForm(match, true)}</details>` : ""}
    ${editable && !meeting.closed && !scored ? `<details class="court-move">
      <summary>대진 수정</summary>
      ${matchForm(meeting, match)}
    </details>` : ""}
  </article>`;
}

function positionForm(match, editable = false) {
  return `<form class="position-form stack" data-action="${editable ? "admin-positions" : "public-positions"}" data-id="${match.id}">
    <p class="meta">같은 팀에서 이름을 끌거나 자리 맞바꾸기를 누르세요.</p>
    ${["a", "b"].map(team => {
      const first = match[team + "1"];
      const second = match[team + "2"];
      const deuce = match[team + "_deuce"] ?? first;
      const ad = deuce === first ? second : first;
      return `<div class="position-team" data-position-team="${team}">
        <strong>${team.toUpperCase()}팀</strong>
        <input type="hidden" name="${team}_deuce" value="${escapeHtml(deuce)}">
        ${Object.entries({ ad, deuce }).map(([side, id]) => `<div class="position-slot side-${side}" data-position-slot="${side}">
          <small>${returnSides[side]}</small><span data-position-name="${escapeHtml(id)}">${playerName(id)}</span></div>`).join("")}
        <button type="button" class="secondary position-swap" data-swap-side aria-label="${team.toUpperCase()}팀 자리 맞바꾸기">자리 맞바꾸기</button>
      </div>`;
    }).join("")}
    <button type="submit">자리 저장</button>
  </form>`;
}

function canEnterScore(match, meeting) {
  return match.meeting_id === meeting.id && meeting.shared && !meeting.closed && !match.canceled && !isScored(match) && !match.score_entry_locked;
}

function canEnterPosition(match, meeting) {
  return canEnterScore(match, meeting) && !match.position_entry_locked && !match.a_deuce;
}

function scoreHint(a, b) {
  if (!Number.isInteger(a) || !Number.isInteger(b)) return "";
  const high = Math.max(a, b);
  const low = Math.min(a, b);
  if (high === 7) return "7:5, 7:6은 6:5로 입력하고 타이브레이크 진 팀 포인트를 적어 주세요.";
  if (high === 6 && low === 5) return "5:5 타이브레이크 승부예요. 진 팀이 딴 포인트를 입력하세요.";
  const kind = scoreKind(a, b);
  if (kind === "draw") return "5:5 무승부로 저장돼요.";
  if (kind === "timed") return "양 팀 5게임 이하라 시간 종료로 저장돼요. 점수 변동은 절반만 반영돼요.";
  if (kind === "set") return "";
  return "저장할 수 없는 스코어예요. 6:0~6:4, 6:5(타이브레이크), 5:5, 양 팀 5게임 이하만 가능해요.";
}

function scoreForm(match, participant = false) {
  const playerAt = (key, id) => {
    const side = returnSide(match,key,id);
    return `<span class="score-player"><span class="score-player-name">${matchPlayerName(id)}</span>${side ? `<small class="side-tag side-${side}">${returnSides[side]}</small>` : ""}</span>`;
  };
  const team = (key, label, first, second, score) => `<label class="field score-team">
    <span class="score-team-name"><span class="meta">${label}</span><span class="score-players">${playerAt(key,first)}${playerAt(key,second)}</span></span>
    <input name="${key}" type="number" inputmode="numeric" min="0" max="6" required value="${score ?? ""}" data-score-input>
  </label>`;
  const closed = data.meetings.find(item => item.id === match.meeting_id)?.closed;
  const options = participant ? ""
    : isScored(match) ? `<button type="button" class="secondary" data-click="clear-score" data-id="${match.id}">스코어 삭제</button>`
    : closed ? "" : `<button type="button" class="secondary" data-click="cancel-match" data-id="${match.id}">대진 취소</button>`;
  return `<form class="score-form" data-action="${participant ? "participant-score" : "score"}" data-id="${match.id}" novalidate>
    <div class="score-entry">
      ${team("a", "A팀", match.a1, match.a2, match.score_a)}
      ${team("b", "B팀", match.b1, match.b2, match.score_b)}
      <div class="score-tiebreak" data-score-tiebreak${matchScoreKind(match) === "tiebreak" ? "" : " hidden"}>
        <label class="field">타이브레이크 진 팀 포인트<input name="tiebreak" type="number" inputmode="numeric" min="0" max="30" value="${match.tiebreak_points ?? ""}"></label>
      </div>
      <p class="meta score-hint" data-score-hint aria-live="polite"></p>
      <button class="score-save" type="submit">스코어 저장</button>
    </div>
    ${options ? `<div class="score-options">${options}</div>` : ""}
  </form>`;
}

// 이 순서 취소는 스코어가 하나도 없는 순서에서만, 전체 취소는 스코어 없는 경기가 남아 있을 때만 쓴다.
function cancelTargets(meeting, round = null) {
  if (!meeting || meeting.closed) return [];
  const matches = byMeeting(meeting.id).filter(match => round === null || match.round === round);
  return round !== null && matches.some(isScored) ? [] : matches.filter(match => !isScored(match));
}

function matchList(meeting, editable) {
  if (!editable && planned(meeting)) return `<section class="panel" id="match-list"><p class="muted">${hasEnded(meeting) ? "출석을 확인하고 있어요" : "아직 대진이 없어요"}</p></section>`;
  if (attendanceOnly(meeting)) return '<section class="panel" id="match-list"><p class="muted">대진 없이 진행한 모임</p></section>';
  const matches = byMeeting(meeting.id).sort(sortMatches);
  const rounds = new Map();
  for (const match of matches) {
    if (!rounds.has(match.round)) rounds.set(match.round, []);
    rounds.get(match.round).push(match);
  }
  if (!rounds.has(selectedRound)) selectedRound = null;
  const current = currentRound(meeting, matches);
  return `<section class="panel" id="match-list"><div class="toolbar"><h2>코트별 대진</h2>
      ${editable && cancelTargets(meeting).length ? `<button type="button" class="secondary cancel-matches" data-click="cancel-all" data-id="${meeting.id}">대진 전체 취소</button>` : ""}</div>
    ${ladderNotice(meeting)}
    ${editable && matches.length ? matchCountSummary(meeting, matches, { id: "saved-match-counts" }) : ""}
    ${rounds.size ? `<div class="round-filters" role="group" aria-label="대진 순서">
      ${[null, ...rounds.keys()].map(round => `<button type="button" class="secondary" data-match-round="${round ?? ""}"
        aria-controls="match-rounds" aria-pressed="${selectedRound === round}">${round === null ? "전체" : `${round}순서`}</button>`).join("")}
    </div>` : ""}
    <div id="match-rounds">${[...rounds].map(([round, group]) => `<section class="round-group${round === current ? " is-current" : ""}" data-round-group="${round}"${selectedRound !== null && selectedRound !== round ? " hidden" : ""}>
      <div class="round-head"><h3>${round}순서${round === current ? ' <span class="badge live round-now">진행 중</span>' : ""}</h3>
        ${editable && cancelTargets(meeting, round).length ? `<button type="button" class="secondary cancel-matches" data-click="cancel-round" data-id="${meeting.id}" data-round="${round}" aria-label="이 순서 취소 (${round}순서)">이 순서 취소</button>` : ""}</div>
      ${group.map(match => matchCard(match, meeting, editable)).join("")}
    </section>`).join("") || '<p class="muted">등록된 대진이 없습니다.</p>'}</div></section>`;
}

// 마감 전 모임에서 앞 순서 스코어가 들어왔으면, 스코어가 없는 첫 순서를 지금 순서로 본다.
function currentRound(meeting, matches) {
  if (meeting.closed || !matches.some(isScored)) return null;
  return matches.find(match => !isScored(match))?.round ?? null;
}

function meetingSchedule(meeting) {
  return `<strong>${escapeHtml(meeting.starts_at.slice(0, 5))}–${escapeHtml(meeting.ends_at.slice(0, 5))}</strong>
    <span class="meta">${escapeHtml(meeting.courts.join(" · "))}</span>`;
}

function playerGames(matches, id) {
  return matches.flatMap(match => {
    const team = [[match.a1, match.a2], [match.b1, match.b2]].find(pair => pair.includes(id));
    return team ? [{match, partner: team.find(player => player !== id)}] : [];
  });
}

function rosterGames(games, isDraft = () => false) {
  return games.length ? `<ul class="roster-games">${games.map(({match, partner}) => `<li>
        <strong>${escapeHtml(match.round)}순서 · ${escapeHtml(match.court)}${isDraft(match) ? ' <span class="badge">초안</span>' : ""}</strong><span>페어 ${matchPlayerName(partner)}</span>
      </li>`).join("")}</ul>` : '<p class="meta roster-games-empty">배정된 경기가 없습니다.</p>';
}

// 관리자 대진 탭: 경기 수가 적은 선수부터 묶어 보여준다. draft를 넘기면 합계로 묶고 초안 경기 수를 따로 표시한다.
function matchCountSummary(meeting, matches, { id, open = false, draft = [] }) {
  const sorted = [...matches, ...draft].sort(sortMatches);
  const mixed = matches.length > 0 && draft.length > 0;
  const isDraft = match => mixed && draft.includes(match);
  const ids = new Set([...meeting.roster, ...sorted.flatMap(({a1, a2, b1, b2}) => [a1, a2, b1, b2])]);
  const groups = new Map();
  for (const player of [...ids].sort((a, b) => nickname(a).localeCompare(nickname(b), "ko"))) {
    const games = playerGames(sorted, player);
    if (!groups.has(games.length)) groups.set(games.length, []);
    groups.get(games.length).push({player, games});
  }
  const counts = [...groups].sort(([a], [b]) => a - b);
  return `<details id="${id}" class="match-counts" data-player-group${open ? " open" : ""}>
    <summary><span>선수별 경기 수${mixed ? " (저장 + 초안)" : ""}</span>
      <span class="match-counts-overview">${counts.map(([count, players]) => `<span>${count}경기 ${players.length}명</span>`).join("")}</span></summary>
    ${counts.map(([count, players]) => `<section aria-label="${count}경기 선수">
      <p class="match-counts-label"><strong>${count}경기</strong> ${players.length}명</p>
      <ul class="meeting-roster-list">${players.map(({player, games}) => `<li><details><summary>
        <span class="roster-player-name">${matchPlayerName(player)}</span>
        ${mixed ? `<span class="meta">초안 ${games.filter(({match}) => isDraft(match)).length}경기</span>` : ""}
        <span class="roster-chevron" aria-hidden="true">›</span>
      </summary>${rosterGames(games, isDraft)}</details></li>`).join("")}</ul></section>`).join("")}
  </details>`;
}

// 예정 모임의 참가자: 레이팅과 래더 전적. 줄을 누르면 프로필이 열린다. 게스트의 시작 점수는 보이지 않는다.
function plannedRoster(ids, ratings) {
  if (!ids.length) return '<p class="meta">아직 정해진 참가자가 없어요</p>';
  const guests = ids.filter(id => isGuest(playerById(id))).length;
  return `<p class="meta">클럽원 ${ids.length - guests}명${guests ? ` · 게스트 ${guests}명` : ""}</p>
    <ul class="meeting-roster-list planned-roster">${ids.map(id => {
      const rating = ratings.get(id);
      const played = Boolean(rating?.matches);
      return `<li><button type="button" data-player-profile="${escapeHtml(id)}">
        <span class="roster-player-name">${matchPlayerName(id)}</span>
        <span class="roster-player-count">${played ? `${Math.round(rating.rating).toLocaleString("ko-KR")}점` : ""}</span>
        <span class="meta roster-player-stats">${played ? `래더 ${rating.wins}승 ${rating.losses}패${rating.draws ? ` ${rating.draws}무` : ""}` : "래더 기록 없음"}</span>
        <span class="roster-chevron" aria-hidden="true">›</span></button></li>`;
    }).join("")}</ul>`;
}

function meetingRoster(meeting) {
  const matches = byMeeting(meeting.id).sort(sortMatches);
  const ids = meeting.roster ?? matches.flatMap(({a1, a2, b1, b2}) => [a1, a2, b1, b2]);
  const players = [...new Set(ids)].sort((a, b) => nickname(a).localeCompare(nickname(b), "ko"));
  const ratings = new Map(calculateRatings().map(player => [player.id, player]));
  const todayChanges = id => matches.map(match => matchChange(match, id)).filter(Boolean);
  if (planned(meeting)) return `<details class="meeting-roster"><summary>${rosterLabel(meeting)} · ${players.length}명</summary>
    ${plannedRoster(players, ratings)}</details>`;
  if (attendanceOnly(meeting)) return `<details class="meeting-roster"><summary>${rosterLabel(meeting)} · ${players.length}명</summary>
    <ul class="meeting-roster-list attendance-names">${players.map(id => `<li><span class="roster-player-name">${matchPlayerName(id)}</span></li>`).join("")}</ul></details>`;
  return `<details class="meeting-roster"><summary>참가 명단 · ${players.length}명</summary>
    ${players.length ? `<ul class="meeting-roster-list">${players.map(id => {
      const games = playerGames(matches, id);
      const rating = ratings.get(id);
      const ratingText = rating?.matches ? Math.round(rating.rating).toLocaleString("ko-KR") + "점" : "미산정";
      const side = primaryPosition(playerHistory(data, id, "ladder"));
      const mainPosition = returnSides[side] ?? (side === "tie" ? "동률" : "미정");
      return `<li><details><summary>
        <span class="roster-player-name">${matchPlayerName(id)}</span>
        <span class="roster-player-count">${games.length}경기${todayChanges(id).length ? ` ${deltaChip(todayChanges(id).reduce((sum, item) => sum + item.delta, 0))}` : ""}</span>
        <span class="meta roster-player-stats">레이팅 ${ratingText} · 주포지션 ${mainPosition}</span>
        <span class="roster-chevron" aria-hidden="true">›</span>
      </summary>${rosterGames(games)}</details></li>`;
    }).join("")}</ul>` : '<p class="meta">표시할 참가자가 없습니다.</p>'}
  </details>`;
}

const weekdays = ["일", "월", "화", "수", "목", "금", "토"];

function dateParts(value) {
  const [year, month, day] = value.split("-").map(Number);
  return { year, month, day, weekday: weekdays[new Date(Date.UTC(year, month - 1, day)).getUTCDay()] };
}

function meetingDateText(meeting) {
  const { month, day, weekday } = dateParts(meeting.meeting_date);
  return `${month}월 ${day}일 (${weekday})`;
}

function meetingTime(meeting) {
  return `${meeting.starts_at.slice(0, 5)}–${meeting.ends_at.slice(0, 5)}`;
}

function usualMeetingTime() {
  const counts = new Map();
  for (const meeting of data.meetings) counts.set(meetingTime(meeting), (counts.get(meetingTime(meeting)) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
}

function meetingsByDate() {
  return [...data.meetings].sort((a, b) => a.meeting_date.localeCompare(b.meeting_date) || a.starts_at.localeCompare(b.starts_at));
}

function publicMeetingBar(meeting) {
  const ordered = meetingsByDate();
  const index = ordered.findIndex(item => item.id === meeting.id);
  const previous = ordered[index - 1];
  const next = ordered[index + 1];
  const time = meetingTime(meeting);
  const status = meeting.cancellation_reason ? meetingCanceledBadge
    : `<span class="badge live">${meeting.closed ? "종료" : !planned(meeting) ? "대진 공개" : hasEnded(meeting) ? "출석 확인 중" : "예정"}</span>`;
  return `<div class="meeting-bar">
      <button type="button" class="secondary meeting-step" data-meeting-step="${previous?.id ?? ""}" aria-label="이전 모임${previous ? " " + escapeHtml(meetingDateText(previous)) : ""}"${previous ? "" : " disabled"}>‹</button>
      <button type="button" class="meeting-date" data-public-sheet="calendar" aria-label="모임 날짜 ${escapeHtml(meetingDateText(meeting))}, 달력에서 다른 모임 고르기">
        <strong>${escapeHtml(meetingDateText(meeting))}</strong><span>${escapeHtml(meeting.venue)}</span>
      </button>
      <button type="button" class="secondary meeting-step" data-meeting-step="${next?.id ?? ""}" aria-label="다음 모임${next ? " " + escapeHtml(meetingDateText(next)) : ""}"${next ? "" : " disabled"}>›</button>
    </div>
    <div class="row meeting-status">${status}${time !== usualMeetingTime() ? `<span class="meeting-time">${escapeHtml(time)}</span>` : ""}</div>`;
}

function rosterPlayers(meeting) {
  const matches = byMeeting(meeting.id);
  const ids = meeting.roster ?? matches.flatMap(({a1, a2, b1, b2}) => [a1, a2, b1, b2]);
  return [...new Set(ids)];
}

const rosterLabel = meeting => planned(meeting) && !hasEnded(meeting) ? "참가 예정" : "참가 명단";

// 로고를 못 불러오거나 오래 걸리면 로고 없이 만든다.
function loadCardLogo() {
  const logo = new Image();
  logo.src = "./gentlemen-header.webp";
  return Promise.race([logo.decode().then(() => logo, () => null), new Promise(resolve => setTimeout(resolve, 5000, null))]);
}

// 공유 버튼을 누른 뒤에 만들면 iOS가 공유를 막을 수 있어, 다이얼로그를 열 때 파일까지 만들어 둔다.
// 그 사이 닫거나 다른 모임으로 바꾸면 resultCard가 달라지므로 이 결과는 버린다.
async function prepareResultCard(meetingId) {
  const job = resultCard = { meetingId, source: data };
  try {
    const card = resultSummary(data, meetingId, ratingDetails());
    const logo = await loadCardLogo();
    const canvas = drawResultCard(document.createElement("canvas"), card, logo);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("toBlob");
    job.alt = resultText(card);
    job.url = canvas.toDataURL("image/png"); // 길게 눌러 저장할 수 있게 img에는 data URL을 쓴다.
    job.file = new File([blob], `gentlemen-${card.date}.png`, { type: "image/png" });
    job.canShare = Boolean(navigator.canShare?.({ files: [job.file] }));
  } catch {
    job.failed = true;
  }
  paintResultCard(job);
}

// 제목의 초점을 두고 본문만 다시 그린다.
function paintResultCard(job) {
  const dialog = root.querySelector('#public-sheet[open][data-sheet="result"]');
  if (dialog && job === resultCard) dialog.querySelector(".sheet-body").innerHTML = resultCardBody();
}

function resultCardBody() {
  const card = resultCard;
  if (card?.failed) return '<p class="muted" role="alert">카드를 만들지 못했어요. 닫고 다시 열어 주세요.</p>';
  if (!card?.file) return '<button type="button" class="result-card-action" disabled>이미지 만드는 중</button>';
  // PC는 공유가 되어도 내려받기를 함께 둔다. 터치 기기는 공유가 안 될 때만 길게 눌러 저장을 알린다.
  const touch = window.matchMedia("(pointer: coarse)").matches;
  const save = !touch ? `<a class="result-card-action" href="${card.url}" download="${escapeHtml(card.file.name)}">이미지 저장</a>`
    : !card.canShare || card.shareFailed ? '<p class="result-card-hint" role="status">이미지를 길게 눌러 저장하세요</p>' : "";
  return `${card.canShare ? '<button type="button" class="result-card-action" data-result-share>공유</button>' : ""}
    ${save}
    <img class="result-card-preview" src="${card.url}" alt="${escapeHtml(card.alt)}">`;
}

function shareResultCard() {
  const job = resultCard;
  if (!job?.file) return;
  navigator.share({ files: [job.file] }).catch(error => {
    // AbortError는 공유 창을 닫은 것, InvalidStateError는 공유 창이 열려 있는데 다시 누른 것.
    if (error.name === "AbortError" || error.name === "InvalidStateError") return;
    job.shareFailed = true;
    paintResultCard(job);
  });
}

// 대진 위의 "내 경기" 줄. 취소되지 않은 경기가 있고 마감 전인 모임에서만 보인다(취소 모임은 publicView가 먼저 걸러 낸다).
function myMatchPanel(meeting) {
  if (meeting.closed || !byMeeting(meeting.id).length) return "";
  const me = myPlayer();
  const change = '<button type="button" class="secondary" data-public-sheet="me" aria-label="바꾸기 (내 이름)">바꾸기</button>';
  const panel = body => `<section class="panel my-match" aria-label="내 경기"><div class="my-match-row">${body}</div></section>`;
  if (!me) return panel(`<p class="my-match-text">내 이름을 고르면 다음 경기를 보여드려요</p>
    <button type="button" class="secondary" id="my-next" data-public-sheet="me">이름 고르기</button>`);
  const mine = myMatches(data, meeting.id, me);
  if (!mine) return panel(`<p class="my-match-text" id="my-next" tabindex="-1">${playerName(me)} 님은 이 모임 대진에 없어요</p>${change}`);
  if (!mine.next) {
    const record = [`${mine.wins}승`, mine.draws ? `${mine.draws}무` : "", `${mine.losses}패`].filter(Boolean).join(" ");
    return panel(`<p class="my-match-text my-match-done" id="my-next" tabindex="-1">${meeting.meeting_date === today() ? "오늘 " : ""}경기 끝 · ${record}</p>${change}`);
  }
  const { match, partner, opponents } = mine.next;
  const label = match.round === currentRound(meeting, byMeeting(meeting.id).sort(sortMatches)) ? "지금 경기" : "다음 경기";
  return panel(`<button type="button" class="my-match-next" id="my-next" data-my-jump="${escapeHtml(match.id)}">
      <strong><span>${label} ${escapeHtml(match.round)}순서</span> <span>${escapeHtml(match.court)}</span></strong>
      <span>파트너 ${matchPlayerName(partner)}</span>
      <span>상대 ${opponents.map(matchPlayerName).join(" · ")}</span>
      <span class="my-match-go" aria-hidden="true">›</span>
    </button>${change}`);
}

function nameSheet(meeting) {
  const ids = [...rosterPlayers(meeting), ...byMeeting(meeting.id).flatMap(({ a1, a2, b1, b2 }) => [a1, a2, b1, b2])];
  const known = new Set(data.players.map(player => player.id));
  const me = myPlayer();
  const names = [...new Set(ids)].filter(id => known.has(id)).sort((a, b) => nickname(a).localeCompare(nickname(b), "ko"));
  return sheetFrame("내 이름 고르기", `<div class="my-pick">${names.map(id =>
      `<button type="button" class="secondary" data-my-pick="${escapeHtml(id)}" aria-pressed="${id === me}">${matchPlayerName(id)}</button>`).join("")}</div>
    ${me ? '<button type="button" class="secondary my-pick-clear" data-my-pick="">선택 해제</button>' : ""}
    <p class="meta">고른 이름은 이 기기의 이 브라우저에만 저장돼요.</p>`);
}

function publicView() {
  const meeting = data.meetings.find(item => item.id === selected);
  if (!meeting) return '<section class="panel"><h2>공유된 모임이 없습니다</h2><p class="muted">관리자가 대진을 공유하면 이곳에서 확인할 수 있습니다.</p></section>';
  const bar = publicMeetingBar(meeting);
  const sheet = '<dialog id="public-sheet" class="public-sheet" aria-labelledby="public-sheet-title"></dialog>';
  if (meeting.cancellation_reason) return `<section class="panel stack public-meeting">${bar}
    ${meetingCancellationNotice(meeting)}</section>${sheet}`;
  const ballButton = balls && !meeting.closed && !planned(meeting)
    ? `<button type="button" class="secondary" data-public-sheet="balls">새 공 추가</button>` : "";
  const result = resultSummary(data, meeting.id, ratingDetails())
    ? '<button type="button" class="secondary result-card-open" data-public-sheet="result">결과 카드</button>' : "";
  return `<section class="panel stack public-meeting">${bar}
      <div class="meeting-tools">
        <button type="button" class="secondary" data-public-sheet="roster">${rosterLabel(meeting)} ${rosterPlayers(meeting).length}명</button>
        ${ballButton}
        ${tennistown?.players.length ? '<button type="button" class="secondary" data-public-sheet="tennistown">대회 출전</button>' : ""}
        ${data.players.length ? '<button type="button" class="secondary" data-profile-ranking>랭킹</button>' : ""}
      </div>
    </section>${result}${myMatchPanel(meeting)}${matchList(meeting, false)}
    ${sheet}
    <dialog id="player-profile" class="public-profile" aria-labelledby="player-profile-title"></dialog>`;
}

function sheetFrame(title, body) {
  return `<div class="sheet-head"><h2 id="public-sheet-title" tabindex="-1">${title}</h2>
    <button type="button" class="secondary profile-icon-button" data-sheet-close aria-label="${title} 닫기"><span aria-hidden="true">×</span></button></div>
    <div class="sheet-body">${body}</div>`;
}

function calendarSheet() {
  const meeting = data.meetings.find(item => item.id === selected);
  const month = calendarMonth ?? (meeting?.meeting_date ?? today()).slice(0, 7);
  const [year, monthNumber] = month.split("-").map(Number);
  const first = new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay();
  const days = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const byDate = new Map();
  for (const item of meetingsByDate()) if (!byDate.has(item.meeting_date)) byDate.set(item.meeting_date, item);
  const shift = delta => {
    const date = new Date(Date.UTC(year, monthNumber - 1 + delta, 1));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
  };
  // 모임이 공개된 날(취소 공지 포함)은 모임 쪽에서 보이므로 예약 목록에서 뺀다.
  const courtDays = publicCourtDays((courtSchedule ?? []).filter(row => !byDate.has(row.play_date)), month);
  // 예약 건수가 아니라 그날 쓰는 코트 수(같은 코트를 두 시간대로 잡아도 1면).
  const bookedCourts = new Map(courtDays.map(day => [day.date, new Set(day.slots.flatMap(slot => slot.courts)).size]));
  const cells = [];
  for (let i = 0; i < first; i += 1) cells.push('<span class="cal-cell"></span>');
  for (let day = 1; day <= days; day += 1) {
    const date = `${month}-${String(day).padStart(2, "0")}`;
    const item = byDate.get(date);
    const classes = ["cal-cell", date === today() ? "is-today" : "", item?.id === selected ? "is-selected" : "", item?.cancellation_reason ? "is-canceled" : "", bookedCourts.has(date) ? "is-booked" : ""].filter(Boolean).join(" ");
    cells.push(item
      ? `<button type="button" class="${classes} has-meeting" data-calendar-pick="${item.id}" aria-label="${escapeHtml(meetingDateText(item))} ${escapeHtml(item.venue)}${item.cancellation_reason ? " 취소" : ""}"${item.id === selected ? ' aria-current="date"' : ""}>${day}</button>`
      : `<span class="${classes}">${day}${bookedCourts.has(date) ? `<small>${bookedCourts.get(date)}면</small>` : ""}</span>`);
  }
  const monthMeetings = meetingsByDate().filter(item => item.meeting_date.startsWith(month));
  return sheetFrame("일정", `<div class="cal-nav">
      <button type="button" class="secondary meeting-step" data-calendar-month="${shift(-1)}" aria-label="이전 달">‹</button>
      <strong>${year}년 ${monthNumber}월</strong>
      <button type="button" class="secondary meeting-step" data-calendar-month="${shift(1)}" aria-label="다음 달">›</button></div>
    <div class="cal-grid" role="group" aria-label="${year}년 ${monthNumber}월">
      ${weekdays.map(day => `<span class="cal-weekday" aria-hidden="true">${day}</span>`).join("")}${cells.join("")}</div>
    <p class="meta">${monthMeetings.length ? `이 달 모임 ${monthMeetings.length}회. 테두리가 있는 날짜를 누르세요.` : "이 달에는 공개된 모임이 없습니다."}</p>${courtScheduleList(courtDays)}`);
}

// 달력 아래 예약된 코트. 예약은 모임 확정이 아니므로 그렇게 적고, 계정·금액은 공개 함수가 주지 않는다.
function courtScheduleList(days) {
  if (!days.length) return "";
  return `<section class="court-schedule" aria-labelledby="court-schedule-title"><h3 id="court-schedule-title">예약된 코트</h3>
    <p class="meta">코트만 잡아 둔 날이에요. 모임은 대진이 공개되면 확정돼요.</p>
    <ul>${days.map(({ date, slots }) => `<li><strong>${shortDay(date)}</strong>
      <span>${slots.map(slot => `<span class="court-slot"><span>${escapeHtml(slot.courts.join("·"))}번 코트</span><span class="court-slot-time">${escapeHtml(slot.starts_at)}–${escapeHtml(slot.ends_at)}</span></span>`).join("")}</span></li>`).join("")}</ul></section>`;
}

function rosterSheet(meeting) {
  const html = meetingRoster(meeting);
  const list = html.slice(html.indexOf("</summary>") + "</summary>".length, html.lastIndexOf("</details>"));
  return sheetFrame(`${rosterLabel(meeting)} ${rosterPlayers(meeting).length}명`, list);
}

function ballSheet(meeting) {
  const html = ballUsagePanel(meeting, false);
  const body = html.slice(html.indexOf("</summary>") + "</summary>".length, html.lastIndexOf("</details>"));
  return sheetFrame("새 공 추가", body);
}

function showPublicSheet() {
  const dialog = root.querySelector("#public-sheet");
  const meeting = data.meetings.find(item => item.id === selected);
  if (!dialog || !publicSheet || !meeting) return;
  if (publicSheet === "result" && (resultCard?.meetingId !== meeting.id || resultCard.source !== data)) prepareResultCard(meeting.id);
  dialog.innerHTML = publicSheet === "calendar" ? calendarSheet()
    : publicSheet === "result" ? sheetFrame("결과 카드", resultCardBody())
    : publicSheet === "roster" ? rosterSheet(meeting)
    : publicSheet === "tennistown" ? tennistownSheet()
    : publicSheet === "me" ? nameSheet(meeting) : ballSheet(meeting);
  dialog.dataset.sheet = publicSheet;
  if (!dialog.open) {
    dialog.showModal();
    // 닫기 전 스크롤이 남지 않도록 열 때마다 맨 위에서 시작한다.
    dialog.scrollTop = 0;
  }
}

// 목록 위의 방식 필터와 목록 아래의 "기록이 없습니다" 문구. key는 고른 값을 기억하는 이름이다.
function tennistownTypeFilter(results, key) {
  const choice = tennistownTypeChoice.get(key) ?? "double";
  const count = group => group === "all" ? results.length : results.filter(result => tennistownTypeGroup(result.event_type) === group).length;
  return `<div class="rating-segment tt-type-filter" role="group" aria-label="경기 방식" data-tt-type-key="${escapeHtml(key)}">
    ${Object.entries(tennistownTypeLabels).map(([group, label]) =>
      `<button type="button" class="secondary" data-tt-type-filter="${group}" aria-pressed="${group === choice}">${label} ${count(group)}</button>`).join("")}</div>`;
}

function tennistownTypeEmpty(results, key) {
  const choice = tennistownTypeChoice.get(key) ?? "double";
  const none = !results.some(result => tennistownTypeShows(tennistownTypeGroup(result.event_type), choice));
  return `<p class="meta tt-type-empty" role="status"${none ? "" : " hidden"}>${tennistownTypeLabels[choice]} 기록이 없습니다.</p>`;
}

// 방금 저장한 기록이 고른 필터에 가려지지 않게, 그 기록이 속한 쪽으로 바꾼다(단식 → 단식, 복식 → 복식, 단체전은 필터가 없어 전체).
// 안 그러면 단식을 추가하거나 방식을 단식으로 바꿨는데 복식 목록에서 사라져 저장이 안 된 것처럼 보인다.
function revealTennistownRecord(playerId, eventType) {
  const key = `admin:${playerId}`, group = tennistownTypeGroup(eventType);
  if (!tennistownTypeShows(group, tennistownTypeChoice.get(key) ?? "double")) tennistownTypeChoice.set(key, group === "team" ? "all" : group);
}

const tennistownTypeRow = (result, key, line) => `<li class="tt-result" data-tt-type="${tennistownTypeGroup(result.event_type)}"${
  tennistownTypeShows(tennistownTypeGroup(result.event_type), tennistownTypeChoice.get(key) ?? "double") ? "" : " hidden"}>${line}`;

// 회원 프로필 대회 탭의 성적 목록. 읽기 전용이다.
function tennistownResults(playerId) {
  const results = tennistown.results.filter(result => result.player_id === playerId);
  return `<section class="tt-results-section" aria-labelledby="tt-results-title"><h3 id="tt-results-title">대회 성적</h3>
    ${results.length ? `${tennistownTypeFilter(results, `profile:${playerId}`)}<ul class="list tt-results is-readonly">${results.map(result => `${tennistownTypeRow(result, `profile:${playerId}`, tennistownResultLine(result, false))}</li>`).join("")}</ul>${tennistownTypeEmpty(results, `profile:${playerId}`)}`
      : '<p class="meta">등록된 대회 성적이 없습니다.</p>'}</section>`;
}

// 출전 가능일 때 보여주는 구력 기한. 프로필 카드와 출전 확인 목록이 같은 문구를 쓴다.
function tennistownUntil({ deadline, blockedFrom }) {
  return blockedFrom ? `<span class="tt-check-until">${blockedFrom} 대회부터 불가</span>`
    : deadline ? `${deadline} 대회까지` : "구력 제한 없음";
}

// 회원 프로필용. 게스트와 보관된 선수는 공개 함수가 돌려주지 않으므로 카드가 없다.
function tennistownCard(playerId) {
  const player = tennistown?.players.find(item => item.id === playerId);
  if (!player) return "";
  const date = today();
  const { status, tiers } = judgeWithNotes(player, tennistown.results, date);
  const card = body => `<section class="tt-card" aria-labelledby="tt-card-title"><h3 id="tt-card-title">테니스타운 복식 출전</h3>${body}</section>`;
  if (status !== "ok") return card(`<p>${status === "not_joined" ? "테니스타운 미가입" : "시작일 미등록"}</p>`);
  const detail = tier => tier.eligible ? tennistownUntil(tier) : tier.reasons.join(", ");
  return card(`<p class="meta tt-card-basis"><span>테니스 시작일 ${escapeHtml(player.tt_started_on)}</span> <span>오늘(${date}) 대회 기준</span></p>
    <dl class="tt-card-tiers">${Object.entries(tiers).map(([key, tier]) => `<div${tier.eligible ? ' class="is-eligible"' : ""}><dt>${tennistownTiers[key]}</dt>
      <dd><strong>${tier.eligible ? "가능" : "불가"}</strong> <span>${detail(tier)}</span></dd></div>`).join("")}</dl>
    <p class="meta">구력 예외(최근 6개월 3회 출전, 본인 신고)와 선출·지도자 여부, 페어 조건은 직접 확인하세요.</p>`);
}

function showPlayerProfile() {
  const dialog = root.querySelector("#player-profile");
  const opening = !dialog.open;
  if (opening && !admin) { publicRankingSort = "rating"; rankingYear = "all"; rankingQuarter = 0; }
  const rows = playerHistory(data, profilePlayer, profileFilter);
  const summary = recordSummary(rows);
  const bySide = sideSummary(rows);
  const position = primaryPosition(playerHistory(data, profilePlayer, "ladder"));
  const rate = value => value === null ? "—" : `${value}%`;
  const record = item => `${item.wins}승 ${item.draws}무 ${item.losses}패`;
  const { ratings, official, provisional } = playerRanks();
  const playerRating = ratings.find(player => player.id === profilePlayer);
  const ratingValue = playerRating?.matches ? Math.round(playerRating.rating).toLocaleString("ko-KR") : null;
  const includeGuests = admin && showRatingGuests;
  const placed = playerRating?.matches >= placementMatches;
  const rank = admin ? rankedRatings(ratings, includeGuests).find(player => player.id === profilePlayer)?.rank
    : (placed ? official : provisional).find(player => player.id === profilePlayer)?.rank;
  const rankLabel = admin ? "레이팅 순위" : placed ? "정식 랭킹" : "임시 랭킹";
  const changeOf = row => matchChange(row.match, profilePlayer);
  const ladderChanges = playerHistory(data, profilePlayer, "ladder").map(changeOf).filter(Boolean).reverse();
  const recent = ladderChanges.slice(-5);
  const trend = ladderChanges.length > 1 ? ratingTrend([playerRating.start, ...ladderChanges.map(item => item.rating)]) : "";
  const clutch = playerRating && playerRating.clutchWins + playerRating.clutchLosses
    ? `<p class="meta clutch-record">클러치 기록 · 타이브레이크 <strong>${playerRating.clutchWins}승 ${playerRating.clutchLosses}패</strong></p>` : "";
  const changeLine = row => {
    const change = changeOf(row);
    if (!change) return "";
    const [main, ...rest] = change.reason.split(" · ");
    const tone = Math.round(change.delta) > 0 ? "up" : Math.round(change.delta) < 0 ? "down" : "flat";
    return `<div class="rating-note ${tone}">
      <strong class="rating-note-delta">${signed(change.delta)}</strong>
      <p class="rating-note-text">${change.placementDone ? '<span class="placement-done">배치 완료</span>' : ""}<span>${escapeHtml(main)}</span>${rest.length ? `<span class="rating-note-sub">${escapeHtml(rest.join(" · "))}</span>` : ""}</p>
    </div>`;
  };
  const ratingScope = admin
    ? `전체 래더 복식 · 게스트 ${includeGuests ? "포함" : "제외"}`
    : "공개 래더 복식 · 클럽원 순위";
  const top = `<div class="profile-top row"><div class="profile-heading">
    <h2 id="player-profile-title" tabindex="-1">${matchPlayerName(profilePlayer)}${admin ? " 대진 이력" : ""}</h2>
    ${admin ? "" : '<button type="button" class="secondary profile-header-button" data-profile-ranking>전체 랭킹</button>'}</div>
    ${admin ? '<button type="button" class="secondary" data-profile-close>닫기</button>' : '<button type="button" class="secondary profile-header-button profile-icon-button" data-profile-close aria-label="선수 상세 닫기"><span aria-hidden="true">×</span></button>'}</div>`;
  const matchBody = `
      <section class="player-rating-summary" aria-label="선수 레이팅 요약">
        <dl class="profile-ranking player-rating-metrics">
          <div><dt>${rankLabel}</dt><dd><span class="rating-figure"><strong>${rank ?? "—"}</strong>${rank ? `<span class="rating-unit">위</span>` : ""}</span></dd></div>
          <div><dt>레이팅 점수</dt><dd><span class="rating-figure${ratingValue && Math.round(playerRating.rating) < 1000 ? " is-low" : ""}"><strong${trend ? ` data-count-from="${Math.round(playerRating.start)}" data-count-to="${Math.round(playerRating.rating)}"` : ""}>${ratingValue ?? "—"}</strong>${ratingValue ? `<span class="rating-unit">점</span>` : ""}</span>
            ${ratingValue && !placed ? `<span class="badge">배치 ${playerRating.matches}/${placementMatches}</span>` : ""}</dd></div>
        </dl>
        ${trend ? `<div class="rating-trend">${trend}<p class="meta">최근 ${recent.length}경기 ${deltaChip(recent.reduce((sum, item) => sum + item.delta, 0))}</p></div>` : ""}
        <div class="meta player-rating-scope">
          <span>${ratingScope}${ratingValue && !rank ? " · 순위 집계 대상 외" : ""}</span>
        </div>
        ${clutch}
      </section>
      <p class="meta">${returnSides[position] ? `주 포지션 후보 · ${returnSides[position]} (래더)`
        : position === "tie" ? "주 포지션 보류 · 래더 승률 동률" : "주 포지션 집계 중 · 자리별 래더 승패 5경기 필요"}</p>
      ${profilePartners(profilePlayer)}
      ${profileRivals(profilePlayer)}
      <div class="row" role="group" aria-label="경기 구분">
        ${Object.entries({all:"전체",ladder:"래더",casual:"일반"}).map(([key,label]) =>
          `<button type="button" class="${key === profileFilter ? "" : "secondary"}" data-profile-filter="${key}" aria-pressed="${key === profileFilter}">${label}</button>`).join("")}
      </div>
      <dl class="player-record-strip" aria-label="선택한 경기 구분의 전적">
        <div><dt>경기</dt><dd>${summary.total}경기</dd></div>
        <div><dt>전적</dt><dd>${record(summary)}</dd></div>
        <div><dt>승률</dt><dd>${rate(summary.rate)}</dd></div>
      </dl>
      <div class="profile-sides">${Object.entries(bySide).map(([side,item]) =>
        `<div class="profile-side side-${side}"><strong>${returnSides[side]} · ${rate(item.rate)}</strong><small>${item.total}경기 · ${record(item)}</small></div>`).join("")}</div>
      <p class="meta">승률은 무승부를 제외합니다.${summary.total - bySide.ad.total - bySide.deuce.total > 0 ? " 자리 미기록 경기는 자리별 집계에서 제외됩니다." : ""}</p>
      <div class="profile-history-head"><h3>${admin || fullProfile ? "전체 경기 기록" : "최근 경기"}</h3>
        ${!admin && rows.length > recentProfileMatches ? `<button type="button" class="secondary" data-profile-full aria-controls="profile-history" aria-expanded="${fullProfile}">${fullProfile ? "최근 3경기만" : "전체 보기"}</button>` : ""}</div>
      ${rows.length ? `<ul class="list profile-history" id="profile-history">${admin ? rows.map(adminHistoryRow).join("") : (fullProfile ? rows : rows.slice(0, recentProfileMatches)).map((row, index) => `<li class="profile-match result-${row.outcome > 0 ? "win" : row.outcome < 0 ? "loss" : "draw"}"${index === recentProfileMatches ? ' tabindex="-1" data-profile-more' : ""}>
        <strong class="profile-opponents"><span class="profile-versus">vs</span> ${row.opponents.map(playerName).join(" · ")}</strong>
        <div class="history-result profile-result">${historyResult(row)}</div>
        ${changeLine(row)}
        <div class="meta profile-match-meta">
          <span class="profile-match-date">${matchMode(row.match) === "ladder" ? "래더" : "일반"} · ${escapeHtml(row.meeting.meeting_date)}</span>
          <span class="profile-match-partner">· 페어 ${playerName(row.partner)}</span>
        </div>
        ${row.side ? `<span class="profile-match-position side-tag side-${row.side}">${returnSides[row.side]}</span>` : ""}</li>`).join("")}</ul>`
        : `<p class="muted">저장된 ${admin ? "" : "공개 "}경기 기록이 없습니다.</p>`}
    `;
  // 테니스타운 기록이 있는 클럽원만 경기·대회 탭을 둔다(운영 화면도 같다). 게스트는 지금 그대로다.
  const tabbed = Boolean(tennistown?.players.some(player => player.id === profilePlayer));
  const tab = tabbed ? profileTab : "match";
  const tabs = `<div class="profile-tabs" role="tablist" aria-label="프로필 구분">${[["match", "경기"], ["tournament", "대회"]].map(([key, label]) =>
    `<button type="button" role="tab" id="profile-tab-${key}" data-profile-tab="${key}" aria-selected="${key === tab}" aria-controls="profile-panel" tabindex="${key === tab ? 0 : -1}">${label}</button>`).join("")}</div>`;
  dialog.innerHTML = tabbed
    ? `<div class="profile-sticky">${top}${tabs}</div>
      <div class="profile-body" id="profile-panel" role="tabpanel" aria-labelledby="profile-tab-${tab}">${tab === "match" ? matchBody : tennistownCard(profilePlayer) + tennistownResults(profilePlayer)}</div>`
    : `${top}<div class="profile-body">${matchBody}</div>`;
  if (opening) {
    dialog.showModal();
    // 닫을 때의 스크롤 위치가 남아 있으면 그래프가 화면 밖에서 움직이고 끝난다. 열 때마다 맨 위에서 시작한다.
    dialog.scrollTop = 0;
    // 열릴 때는 이름 제목에서 시작한다. 필터·전체 보기를 눌러 다시 그릴 때는 누른 버튼의 초점을 건드리지 않는다.
    dialog.querySelector("#player-profile-title").focus({ preventScroll: true });
  }
  playRatingTrend(dialog);
}

let trendId = 0;

function ratingTrend(values) {
  const width = 320, height = 120, padX = 10, top = 24, bottom = 24;
  const min = Math.min(...values, 1000), max = Math.max(...values, 1000);
  const span = Math.max(max - min, 40);
  const mid = (min + max) / 2;
  const low = mid - span / 2, high = mid + span / 2;
  const x = index => padX + index * (width - padX * 2) / (values.length - 1);
  const y = value => top + (1 - (value - low) / (high - low)) * (height - top - bottom);
  const points = values.map((value, index) => [x(index), y(value)]);
  const lengths = [0];
  for (let index = 1; index < points.length; index++) {
    lengths.push(lengths.at(-1) + Math.hypot(points[index][0] - points[index - 1][0], points[index][1] - points[index - 1][1]));
  }
  const total = lengths.at(-1) || 1;
  const line = points.map(([px, py], index) => `${index ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`).join(" ");
  const area = `${line} L${points.at(-1)[0].toFixed(1)},${height - bottom} L${points[0][0].toFixed(1)},${height - bottom} Z`;
  const base = y(1000);
  const [lastX, lastY] = points.at(-1);
  const first = Math.round(values[0]), last = Math.round(values.at(-1));
  const peakIndex = values.indexOf(Math.max(...values));
  const id = ++trendId;
  const dots = points.slice(1, -1).map(([px, py], index) =>
    `<circle class="trend-dot ${values[index + 1] >= values[index] ? "up" : "down"}" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="2.8" data-at="${(lengths[index + 1] / total).toFixed(4)}"/>`).join("");
  // 글자 자리: 끝 점수는 마지막 구간이 오르면 점 위, 내리면 점 아래에 두고, 선·점과 겹치면 반대쪽을 쓴다.
  // 1000 기준선 글자와 최고 점수 글자는 겹치지 않는 자리를 찾고, 없으면 숨긴다(끝 점수가 이미 가까이 있다).
  const textWidth = (text, size) => [...text].reduce((sum, ch) => sum + (ch > "\u1100" ? size : size * .6), 0);
  const hitsGraph = box => points.some(([px, py], index) => {
    if (px >= box.x0 - 6 && px <= box.x1 + 6 && py >= box.y0 - 6 && py <= box.y1 + 6) return true;
    if (!index) return false;
    const [qx, qy] = points[index - 1], steps = Math.ceil(Math.hypot(px - qx, py - qy) / 2);
    for (let step = 0; step <= steps; step++) {
      const sx = qx + (px - qx) * step / steps, sy = qy + (py - qy) * step / steps;
      if (sx >= box.x0 - 1.5 && sx <= box.x1 + 1.5 && sy >= box.y0 - 1.5 && sy <= box.y1 + 1.5) return true;
    }
    return false;
  });
  const overlaps = (a, b) => Boolean(a && b) && a.x0 < b.x1 + 2 && a.x1 > b.x0 - 2 && a.y0 < b.y1 + 2 && a.y1 > b.y0 - 2;
  const inside = box => box.y0 >= 0 && box.y1 <= height;
  const lastText = last.toLocaleString("ko-KR"), lastWidth = textWidth(lastText, 12);
  const endBox = side => { const baseline = side === "above" ? lastY - 9 : lastY + 19; return { x0: lastX - lastWidth, x1: lastX, y0: baseline - 10, y1: baseline + 3, baseline }; };
  const preferred = points.length > 1 && lastY > points.at(-2)[1] ? "below" : "above";
  const endSide = [preferred, preferred === "above" ? "below" : "above"].find(side => inside(endBox(side)) && !hitsGraph(endBox(side))) ?? preferred;
  const endLabel = endBox(endSide);
  const baseBox = side => { const baseline = side === "below" ? base + 11 : base - 4; return { x0: width - padX - textWidth("1000", 10), x1: width - padX, y0: baseline - 8, y1: baseline + 2, baseline }; };
  const peakShown = peakIndex > 0 && peakIndex < values.length - 1 && values[peakIndex] > last;
  const peakText = peakShown ? `최고 ${Math.round(values[peakIndex]).toLocaleString("ko-KR")}` : "";
  const peakBaseline = peakShown ? Math.max(10, points[peakIndex][1] - 8) : 0;
  const peakWidth = textWidth(peakText, 10);
  const peakBox = peakShown ? { x0: points[peakIndex][0] - peakWidth / 2, x1: points[peakIndex][0] + peakWidth / 2, y0: peakBaseline - 8, y1: peakBaseline + 2 } : null;
  const peakHidden = overlaps(peakBox, endLabel);
  const baseSide = ["below", "above"].find(side => { const box = baseBox(side); return inside(box) && !overlaps(box, endLabel) && !(peakShown && !peakHidden && overlaps(box, peakBox)) && !hitsGraph(box); });
  const baseLabel = baseSide ? `<text class="trend-base-label" x="${width - padX}" y="${baseBox(baseSide).baseline.toFixed(1)}" text-anchor="end">1000</text>` : "";
  const peak = peakShown && !peakHidden
    ? `<text class="trend-peak" x="${points[peakIndex][0].toFixed(1)}" y="${peakBaseline.toFixed(1)}" text-anchor="middle">${peakText}</text>` : "";
  return `<svg class="rating-spark" viewBox="0 0 ${width} ${height}" role="img" aria-label="레이팅 추이 ${first}점에서 ${last}점" data-trend>
    <defs>
      <linearGradient id="trend-fill-${id}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="currentColor" stop-opacity=".28"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/>
      </linearGradient>
      <clipPath id="trend-clip-${id}"><rect class="trend-reveal" x="0" y="0" width="${width}" height="${height}"/></clipPath>
    </defs>
    <line class="trend-base" x1="${padX}" x2="${width - padX}" y1="${base.toFixed(1)}" y2="${base.toFixed(1)}"/>
    ${baseLabel}
    <path class="trend-area" d="${area}" fill="url(#trend-fill-${id})" clip-path="url(#trend-clip-${id})"/>
    <path class="trend-line" d="${line}"/>
    ${dots}
    ${peak}
    <text class="trend-now-label${last < 1000 ? " is-low" : ""}" x="${lastX.toFixed(1)}" y="${endLabel.baseline.toFixed(1)}" text-anchor="end">${lastText}</text>
    <circle class="trend-pulse" cx="${lastX.toFixed(1)}" cy="${lastY.toFixed(1)}" r="4.5"/>
    <circle class="trend-now" cx="${lastX.toFixed(1)}" cy="${lastY.toFixed(1)}" r="4.5"/>
    <circle class="trend-head" cx="${points[0][0].toFixed(1)}" cy="${points[0][1].toFixed(1)}" r="5"/>
  </svg>`;
}

// 프로필을 열 때마다 선이 그려지고, 점수가 함께 올라가고, 지나간 경기 점이 튀어나온다.
function playRatingTrend(container) {
  const svg = container.querySelector("[data-trend]");
  if (!svg) return;
  const line = svg.querySelector(".trend-line");
  const head = svg.querySelector(".trend-head");
  const reveal = svg.querySelector(".trend-reveal");
  const dots = [...svg.querySelectorAll(".trend-dot")];
  const counter = container.querySelector("[data-count-from]");
  const from = Number(counter?.dataset.countFrom), to = Number(counter?.dataset.countTo);
  const length = line.getTotalLength();
  const width = Number(svg.viewBox.baseVal.width);
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const duration = 1400, delay = 150;
  const ease = t => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
  line.style.strokeDasharray = `${length}`;
  svg.classList.remove("done");
  let started = null;
  const frame = now => {
    if (!svg.isConnected) return;
    started ??= now;
    const progress = reduced ? 1 : Math.min(1, Math.max(0, (now - started - delay) / duration));
    const eased = ease(progress);
    line.style.strokeDashoffset = `${length * (1 - eased)}`;
    const point = line.getPointAtLength(length * eased);
    head.setAttribute("cx", point.x);
    head.setAttribute("cy", point.y);
    reveal.setAttribute("width", Math.max(0, point.x));
    for (const dot of dots) dot.classList.toggle("on", eased >= Number(dot.dataset.at));
    if (counter && Number.isFinite(from)) counter.textContent = Math.round(from + (to - from) * eased).toLocaleString("ko-KR");
    if (progress < 1) requestAnimationFrame(frame);
    else svg.classList.add("done");
  };
  requestAnimationFrame(frame);
}

// 기록이 있는 해가 둘 이상일 때만 고를 수 있다. 고른 해가 데이터에서 사라지면 전체로 돌아간다.
function rankingYears() {
  const years = ladderYears(data);
  if (years.length < 2 || !years.includes(rankingYear)) rankingYear = "all";
  return years;
}

// rankingYears() 뒤에 부른다. 분기 선택은 기록 있는 분기가 둘 이상일 때만 있고, 고른 분기가 사라지면 연간으로 돌아간다.
function rankingQuarters() {
  const found = rankingYear === "all" ? [] : ladderQuarters(data, rankingYear);
  const quarters = found.length < 2 ? [] : found;
  if (!quarters.includes(rankingQuarter)) rankingQuarter = 0;
  return quarters;
}

function quarterSwitch(quarters) {
  if (!quarters.length) return "";
  return `<div class="rating-segment ranking-quarter" role="group" aria-label="분기">${[0, ...quarters].map(quarter =>
    `<button type="button" class="secondary" data-ranking-quarter="${quarter}" aria-pressed="${rankingQuarter === quarter}">${quarter ? `${quarter}분기` : "연간"}</button>`).join("")}</div>`;
}

function yearSwitch(years) {
  if (years.length < 2) return "";
  return `<div class="rating-segment ranking-year" role="group" aria-label="전적 기간">${["all", ...years].map(year =>
    `<button type="button" class="secondary" data-ranking-year="${year}" aria-pressed="${rankingYear === year}">${year === "all" ? "전체" : `${year}년`}</button>`).join("")}</div>`;
}

// 한 해(또는 고른 분기)의 래더 전적. 배치 여부와 상관없이 ratings(임시 랭킹과 같은 범위)의 선수를 모두 센다.
function yearTable(ratings, currentPlayer = null) {
  const rows = yearlyWins(data, ratings.map(player => player.id), rankingYear, rankingQuarter);
  // 그 해 기록이 한 분기뿐이면 연간이어도 그 분기를 적는다.
  const found = ladderQuarters(data, rankingYear);
  const quarter = rankingQuarter || (found.length === 1 ? found[0] : 0);
  const period = `${rankingYear}년${quarter ? ` ${quarter}분기(${quarter * 3 - 2}~${quarter * 3}월)` : ""}`;
  if (!rows.length) return `<p class="muted">${period} 래더 기록이 있는 선수가 없어요.</p>`;
  return `<p class="meta rating-list-note">${period} 래더 전적이에요. 승률은 무승부를 빼고 계산해요</p>
    <table class="attendance-table"><thead><tr><th scope="col">순위 · 선수</th><th scope="col">전적</th><th scope="col">승률</th></tr></thead>
    <tbody>${rows.map(row => `<tr${row.id === currentPlayer ? ' class="rating-current" aria-current="true"' : ""}>
      <th scope="row"><div class="rating-player"><span class="rating-rank${row.rank === 1 ? " rating-rank-first" : ""}">${row.rank}<small>위</small></span>
        <button type="button" class="profile-name" data-player-profile="${escapeHtml(row.id)}">${matchPlayerName(row.id)}</button></div></th>
      <td>${pairRecord(row)}</td><td>${row.rate === null ? "—" : `${row.rate}%`}</td></tr>`).join("")}</tbody></table>`;
}

let rankingBoard = null;

function rankingBoardSwitch(official, provisional, board, attribute) {
  const placing = provisional.filter(player => player.matches && player.matches < placementMatches).length;
  return `<div class="rating-segment ranking-board" role="group" aria-label="랭킹 종류">
      <button type="button" class="secondary" ${attribute}="official" aria-pressed="${board === "official"}">정식 랭킹 ${official.length}명</button>
      <button type="button" class="secondary" ${attribute}="provisional" aria-pressed="${board === "provisional"}">임시 랭킹</button>
    </div>
    <p class="meta">${board === "official" ? `배치 ${placementMatches}경기를 마친 선수만 순위에 올라요.${placing ? ` 배치 중 ${placing}명은 임시 랭킹에서 볼 수 있어요.` : ""}`
      : "배치 중인 선수까지 넣은 순위예요. 배치 중 점수는 크게 움직여요."}</p>`;
}

function showPublicRanking(dialog, sort = "rating") {
  publicRankingSort = sort;
  const years = sort === "wins" ? rankingYears() : [];
  const byYear = sort === "wins" && rankingYear !== "all";
  const quarters = sort === "wins" ? rankingQuarters() : [];
  const { official, provisional } = playerRanks();
  const board = rankingBoard ?? (official.length >= 3 ? "official" : "provisional");
  const boardRankings = board === "official" ? official : provisional;
  const rankings = sort === "wins" ? winsRanked(boardRankings) : boardRankings;
  const sortSwitch = `<div class="rating-segment profile-ranking-sort" role="group" aria-label="랭킹 정렬">
        ${Object.entries({rating:"레이팅순",wins:"다승순",attendance:"출석",pairs:"페어"}).map(([key, label]) =>
          `<button type="button" class="secondary" data-profile-ranking-sort="${key}" aria-pressed="${sort === key}">${label}</button>`).join("")}
      </div>`;
  dialog.innerHTML = `<div class="profile-sticky ranking-head"><div class="profile-top row"><div class="profile-ranking-heading">
    ${profilePlayer ? '<button type="button" class="secondary profile-header-button profile-icon-button" data-profile-back aria-label="선수 상세로 돌아가기"><span aria-hidden="true">←</span></button>' : ""}
    <h2 id="player-profile-title" tabindex="-1">전체 랭킹</h2></div>
    <button type="button" class="secondary profile-header-button profile-icon-button" data-profile-close aria-label="전체 랭킹 닫기"><span aria-hidden="true">×</span></button></div>
    <div class="ranking-head-tabs">${sortSwitch}</div></div>
    <div class="profile-body">
      ${sort === "pairs" ? pairRanking() : sort === "attendance" ? attendanceBoard(profilePlayer) : `${yearSwitch(years)}${quarterSwitch(quarters)}
      ${byYear ? "" : rankingBoardSwitch(official, provisional, board, "data-profile-ranking-board")}
      ${isGuest(data.players.find(player => player.id === profilePlayer)) ? '<p class="meta">게스트는 클럽원 순위 집계 대상에서 제외됩니다.</p>' : ""}
      ${byYear ? yearTable(provisional, profilePlayer) : rankings.length ? ratingTable(rankings, profilePlayer) : `<p class="muted">${board === "official" ? "아직 배치를 마친 클럽원이 없어요. 임시 랭킹에서 지금 순위를 볼 수 있어요." : "표시할 클럽원이 없습니다."}</p>`}`}
    </div>`;
  dialog.scrollTop = 0;
}

function resultBadge(outcome) {
  const [label, tone] = outcome > 0 ? ["승", "win"] : outcome < 0 ? ["패", "loss"] : ["무", "draw"];
  return `<span class="badge result-badge ${tone}">${label}</span>`;
}

function historyResult(row) {
  const flip = [row.match.b1, row.match.b2].includes(profilePlayer);
  return `<strong class="score">${scoreDisplay(row.match, flip)}</strong>${resultBadge(row.outcome)}`;
}

function adminHistoryRow(row) {
  const { match, meeting } = row;
  const mine = [match.a1, match.a2].includes(profilePlayer) ? "a" : "b";
  const other = mine === "a" ? "b" : "a";
  const opponents = row.opponents.toSorted((a, b) =>
    Number(returnSide(match, other, b) === "deuce") - Number(returnSide(match, other, a) === "deuce")
  );
  const pair = (players, team) => players.map(id => {
    const side = returnSide(match, team, id);
    return `<span class="history-person"><strong>${matchPlayerName(id)}</strong>
      ${side ? `<small class="side-tag side-${side}">${returnSides[side]}</small>` : ""}</span>`;
  }).join('<span class="history-slash" aria-hidden="true">/</span>');
  // 타이브레이크는 메타 글자로 쓰고, 배지는 한 줄에 하나만 쓴다. 시간 종료와 자리 미기록이 함께면 시간 종료만 배지이고 자리 미기록은 글자로 적는다.
  const kind = matchScoreKind(match), noSide = !match.a_deuce || !match.b_deuce;
  const historyNotes = {
    text: [...(kind === "tiebreak" ? ["타이브레이크"] : []), ...(kind === "timed" && noSide ? ["자리 미기록"] : [])],
    badge: kind === "timed" ? "시간 종료" : noSide ? "자리 미기록" : ""
  };
  return `<li class="history-game">
    <div class="history-game-line"><div class="history-lineup">
      <div class="history-duo">${pair([profilePlayer, row.partner], mine)}</div><span class="meta">vs</span>
      <div class="history-duo">${pair(opponents, other)}</div>
    </div><div class="history-result">${historyResult(row)}${matchChange(match, profilePlayer) ? deltaChip(matchChange(match, profilePlayer).delta) : ""}</div></div>
    ${matchChange(match, profilePlayer) ? `<p class="rating-reason">${reasonHtml(matchChange(match, profilePlayer).reason)}</p>` : ""}
    <div class="meta history-game-meta">
      <span>${[escapeHtml(meeting.meeting_date), `${match.round}순서`, escapeHtml(match.court), matchMode(match) === "ladder" ? "래더" : "일반", ...historyNotes.text].join(" · ")}</span>
      ${historyNotes.badge ? `<span class="badge">${historyNotes.badge}</span>` : ""}
      <button type="button" class="secondary history-edit" data-profile-jump="${escapeHtml(match.id)}">경기 정정</button>
    </div></li>`;
}

function playerPanel() {
  const roles = new Set(["경기이사", "회장"]);
  for (const player of data.players) {
    if (player.club_role) roles.add(player.club_role);
  }
  const groups = [
    ["registered-members", "클럽원", data.players.filter(player => !player.archived && !isGuest(player))],
    ["registered-guests", "게스트", data.players.filter(player => !player.archived && isGuest(player))],
    ["archived-players", "보관된 선수", data.players.filter(player => player.archived)]
  ];
  return `${tennistownCheckPanel()}<section class="panel" id="player-registration"><h2>선수 등록</h2>
    <datalist id="club-roles">${[...roles].map(role => `<option value="${escapeHtml(role)}"></option>`).join("")}</datalist>
    <form data-action="player" class="stack">
      <div class="grid"><label class="field">닉네임<input name="nickname" required maxlength="30"></label>
      <label class="field">구분<select name="kind"><option value="member">클럽원</option><option value="guest">게스트</option></select></label>
      <div data-club-role><label class="field">직책<input name="club_role" list="club-roles" maxlength="30" placeholder="비워두면 클럽원"></label></div>
      <div data-guest-start hidden><label class="field">실력이 비슷한 클럽원<select name="similar_member">
        <option value="">고르지 않음 · 1000점</option>
        ${similarMemberOptions()}
      </select></label></div>
      <label class="field">관리자 메모<input name="note" maxlength="200"></label></div>
      <button>선수 등록</button></form>
    ${registrationReview ? playerRegistrationReview(registrationReview) : ""}
    <div class="player-groups">${groups.map(([id, label, players]) => `<details id="${id}" class="player-group" data-player-group${id === "registered-guests" ? " open" : ""}>
      <summary>${label} ${players.length}명</summary>
      ${players.length ? `<ul class="list">${players.map(playerListItem).join("")}</ul>` : `<p class="meta">표시할 선수가 없습니다.</p>`}</details>`).join("")}</div>
  </section>`;
}

function similarMemberOptions() {
  const ratings = new Map(calculateRatings().map(player => [player.id, player]));
  return data.players.filter(player => !player.archived && !isGuest(player) && ratings.get(player.id)?.matches)
    .map(player => ({ player, rating: Math.round(ratings.get(player.id).rating) }))
    .sort((a, b) => b.rating - a.rating)
    .map(({ player, rating }) => `<option value="${escapeHtml(player.id)}">${escapeHtml(player.nickname)} · ${rating.toLocaleString("ko-KR")}점</option>`).join("");
}

function playerRegistrationReview({player, candidates}) {
  const kind = player.kind === "member" ? "클럽원" : "게스트";
  return `<section class="position-form stack" id="player-registration-review" aria-labelledby="player-registration-review-title">
    <h3 id="player-registration-review-title" tabindex="-1">같은 이름의 선수 확인</h3>
    <p class="meta">${escapeHtml(player.nickname)} · 등록 구분 ${kind} · 입력한 메모 ${escapeHtml(player.note || "없음")}</p>
    <ul class="list">${candidates.map(candidate => `<li><form class="stack" data-action="reuse-player" data-id="${escapeHtml(candidate.id)}">
      <strong>${escapeHtml(candidate.nickname)}</strong> <span class="badge">${candidate.kind === "member" ? "클럽원" : "게스트"} · ${candidate.archived ? "보관 중" : "등록 중"}</span>
      <div class="meta">기존 관리자 메모 · ${escapeHtml(candidate.note || "없음")}</div>
      <button class="secondary">같은 사람 · 기존 기록 사용</button>
    </form></li>`).join("")}</ul>
    <form class="stack" data-action="distinct-player">
      <label class="field">다른 사람인 경우 사용할 표시 이름<input name="display_name" maxlength="30" required></label>
      <div class="row"><button class="secondary">다른 사람으로 새로 등록</button>
        <button type="button" class="secondary" data-click="cancel-player-review">취소</button></div>
    </form>
  </section>`;
}

function samePlayerName(first, second) {
  return first?.trim().toLowerCase() === second.trim().toLowerCase();
}

function playerStatusFilter(player) {
  return `&archived=eq.${Boolean(player.archived)}&kind=eq.${player.kind}`;
}

// 고른 구분에 필요한 칸만 보인다. 숨긴 칸은 disabled라 저장 값에 들어가지 않는다.
function tennistownVisible({ source, limit, pairSum, eventType, partner }) {
  return {
    limit: !pairSum, tier: !pairSum && limit === "tier", months: pairSum || limit === "months",
    main: source === "national", first: source === "tennistown",
    partner: isDoublesType(eventType), outside: isDoublesType(eventType) && partner === "__out"
  };
}

const monthsLabel = pairSum => pairSum ? "합산 구력(개월)" : "구력 제한(개월)";

function syncTennistownForm(form) {
  const value = name => form.querySelector(`[name="${name}"]`).value;
  const pairSum = form.querySelector('[name="is_pair_sum"]').checked;
  const visible = tennistownVisible({
    source: value("source"), limit: value("limit"), pairSum, eventType: value("event_type"), partner: value("partner_player")
  });
  for (const field of form.querySelectorAll("[data-tt-field]")) {
    field.hidden = !visible[field.dataset.ttField];
    const control = field.querySelector("input, select");
    if (control) control.disabled = field.hidden;
  }
  form.querySelector("[data-tt-months-label]").textContent = monthsLabel(pairSum);
}

// 파트너 칸의 현재 선택: 클럽원이면 선수 id, 클럽 밖이면 "__out", 없으면 빈 값.
function tennistownPartnerChoice(result) {
  if (result.partner?.player_id) return result.partner.player_id;
  return result.partner?.name || result.outside_partner ? "__out" : "";
}

function tennistownPartnerOptions(result, playerId) {
  const choice = tennistownPartnerChoice(result);
  const members = data.players.filter(player => player.kind === "member" && player.id !== playerId && (!player.archived || player.id === choice))
    .sort((a, b) => a.nickname.localeCompare(b.nickname, "ko"));
  const option = (value, label) => `<option value="${escapeHtml(value)}"${value === choice ? " selected" : ""}>${label}</option>`;
  return [option("", "없음"), ...members.map(player => option(player.id, escapeHtml(player.nickname) + (player.archived ? " (보관)" : ""))),
    option("__out", "클럽 밖 선수")].join("");
}

function tennistownFields(result = {}, playerId = "") {
  const source = result.source ?? "tennistown";
  const pairSum = Boolean(result.is_pair_sum);
  const limit = !result.id || result.tier ? "tier" : result.career_limit_months ? "months" : "none";
  const eventType = result.event_type ?? "md";
  const visible = tennistownVisible({ source, limit, pairSum, eventType, partner: tennistownPartnerChoice(result) });
  const options = (key, current) => Object.entries(tennistownLabels[key]).map(([value, label]) =>
    `<option value="${value}"${value === current ? " selected" : ""}>${label}</option>`).join("");
  const field = key => `data-tt-field="${key}"${visible[key] ? "" : " hidden"}`;
  const off = key => visible[key] ? "" : " disabled";
  const number = value => value ?? "";
  return `<label class="field tt-date">결승일<input type="date" name="final_date" value="${escapeHtml(result.final_date ?? "")}" required></label>
    <label class="field tt-title">대회명<input name="title" maxlength="100" value="${escapeHtml(result.title ?? "")}"></label>
    <label class="field">대회 구분<select name="source">${options("source", source)}</select></label>
    <label class="field">경기 방식<select name="event_type">${options("event_type", eventType)}</select></label>
    <label class="field">성적<select name="result">${options("result", result.result ?? "W")}</select></label>
    <label class="field">참가 팀 수<input type="number" name="draw_size" min="1" inputmode="numeric" value="${number(result.draw_size)}" required></label>
    <label class="field tt-partner" ${field("partner")}>파트너<select name="partner_player"${off("partner")}>${tennistownPartnerOptions(result, playerId)}</select></label>
    <label class="field tt-partner-name" ${field("outside")}>클럽 밖 파트너 이름<input name="outside_partner" maxlength="50" value="${escapeHtml(result.partner?.name ?? result.outside_partner ?? "")}"${off("outside")}></label>
    <label class="field" ${field("main")}>본선 드로 수<input type="number" name="main_draw_size" min="1" inputmode="numeric" value="${number(result.main_draw_size)}" placeholder="비워도 됨"${off("main")}></label>
    <label class="field tt-row-start" ${field("limit")}>등급<select name="limit">${options("limit", limit)}</select></label>
    <label class="field tt-tier" ${field("tier")}>티어<select name="tier">${options("tier", result.tier ?? "iron")}</select></label>
    <label class="field" ${field("months")}><span data-tt-months-label>${monthsLabel(pairSum)}</span><input type="number" name="career_limit_months" min="1" inputmode="numeric" value="${number(result.career_limit_months)}" required${off("months")}></label>
    <p class="meta tt-wide" ${field("limit")}>구력 24개월 이하 대회는 화이트, 36개월 이하 대회는 아이언으로 넣습니다.</p>
    <div class="tt-wide tt-checks">
      <label class="chip"><input type="checkbox" name="is_pair_sum"${pairSum ? " checked" : ""}>페어 합산 구력</label>
      <label class="chip" ${field("first")}><input type="checkbox" name="first_tt_entry"${result.first_tt_entry ? " checked" : ""}${off("first")}>첫 출전 입상</label>
    </div>
    <label class="field tt-wide">메모<input name="note" maxlength="200" value="${escapeHtml(result.note ?? "")}"></label>`;
}

function tennistownLimitText(result) {
  if (result.tier) return tennistownLabels.tier[result.tier];
  if (!result.career_limit_months) return "제한 없음";
  return `${result.is_pair_sum ? "합산 " : "구력 "}${result.career_limit_months}개월`;
}

// 기록 한 건만 가진 선수를 판정해 본다. 구력은 걸리지 않게 시작일을 대회일로 둔다.
// 입상 배지와 반영일은 아이언 기준이다(이벤트 = 12개월 이하는 아이언부터 제외). 화이트는 6개월 이하만 제외한다.
const judgeAlone = (result, date, tier = "iron") =>
  judgeTennistown({ id: result.player_id, tt_started_on: date }, [result], date).tiers[tier];
const countsAsWin = (result, tier = "iron") => !judgeAlone(result, "2999-12-31", tier).eligible;
// 대회 종류를 빼고 성적과 팀 수만 남긴 기록
const plainResult = result => ({
  ...result, source: "other", tier: null, career_limit_months: null, is_pair_sum: false, event_type: "md"
});

let winDrawCache;
// 성적별로 입상이 되기 시작하는 팀 수. 기준 숫자는 tennistown.js에만 둔다.
function winDraws() {
  winDrawCache ??= Object.fromEntries(["W", "RU", "SF"].map(result => [result,
    Array.from({ length: 128 }, (_, index) => index + 1).find(draw_size =>
      countsAsWin(plainResult({ player_id: "draw", final_date: "2026-01-01", result, draw_size })))]));
  return winDrawCache;
}

// 드로수와 대회 종류로 본 입상 인정 여부. 입상으로 인정되면 null, 아니면 이유. 날짜와는 무관하다.
function notWinReason(result) {
  const plain = plainResult(result);
  if (!countsAsWin(plain)) {
    const draws = winDraws();
    if (result.draw_size < draws.W) return `${draws.W}팀 미만이라 입상 아님`;
    if (result.draw_size < draws.RU) return `${draws.RU}팀 미만은 우승만 입상`;
    if (result.draw_size < draws.SF) return `${draws.SF}팀 미만은 준우승까지 입상`;
    return "4강까지만 입상";
  }
  if (result.source !== "national" && !countsAsWin(result)) {
    if (result.event_type === "team") return "단체전이라 판정 제외";
    // 6개월 초과 12개월 이하: 아이언 이상 판정에서만 빠지고 화이트에서는 입상으로 센다.
    return countsAsWin(result, "white") ? "1년 미만 이벤트라 아이언 이상 판정 제외(화이트에는 반영)" : "이벤트 대회라 판정 제외";
  }
  return null;
}

// 입상으로 인정되는 기록이 대회일 15일 전 규칙 때문에 아직 판정에서 빠지면, 반영되는 첫 대회일. 이미 반영 중이면 null.
function winCountsFrom(result) {
  const { eligible, blockedFrom } = judgeAlone(plainResult(result), today());
  return eligible ? blockedFrom : null;
}

// 관리자 목록과 회원 프로필이 같은 줄 구성을 쓴다. detail이 true일 때만 입상이 아닌 이유와 메모를 보여준다.
function tennistownResultLine(result, detail) {
  const countsFrom = notWinReason(result) ? null : winCountsFrom(result);
  const draw = `${result.draw_size}팀${result.main_draw_size ? `(본선 ${result.main_draw_size})` : ""}`;
  const reason = notWinReason(result);
  const partner = result.partner?.nickname ?? result.partner?.name;
  const facts = [tennistownLabels.source[result.source], tennistownLimitText(result), tennistownLabels.event_type[result.event_type],
    ...(partner ? [`페어 ${escapeHtml(partner)}`] : []), draw,
    ...(result.first_tt_entry ? ["첫 출전 입상"] : [])];
  return `<strong class="tt-result-rank${result.result === "W" ? " is-win" : ""}">${tennistownLabels.result[result.result]}</strong>
    <span class="tt-result-title">${escapeHtml(result.title || "대회명 없음")}</span>
    ${reason ? "" : '<span class="badge tt-win">입상</span>'}
    <div class="meta tt-result-facts"><span class="tt-result-date"><time datetime="${escapeHtml(result.final_date)}">${escapeHtml(result.final_date)}</time>${countsFrom ? ` · <span class="tt-win-note">${countsFrom.slice(5)}부터 반영</span>` : ""}</span>
      <span>${facts.map(fact => `<span>${fact}</span>`).join(" · ")}</span>
      ${detail && reason ? `<p>${reason}</p>` : ""}
      ${detail && result.note ? `<p>${escapeHtml(result.note)}</p>` : ""}</div>`;
}

function tennistownRow(result, key) {
  const id = escapeHtml(result.entry_id), playerId = escapeHtml(result.player_id);
  const label = `${escapeHtml(result.final_date)} ${escapeHtml(result.title || "대회명 없음")}`;
  return `${tennistownTypeRow(result, key, tennistownResultLine(result, true))}
    <details class="ball-entry-edit tt-result-edit"><summary aria-label="${label} 기록 수정">수정</summary>
      <form class="tt-form" data-action="tt-result-edit" data-id="${id}" data-player="${playerId}" data-tt-form>${tennistownFields(result, result.player_id)}
        <div class="ball-entry-buttons tt-wide"><button>수정 저장</button>
        <button type="button" class="secondary ball-entry-delete" data-click="delete-tt-result" data-id="${id}" data-player="${playerId}" aria-label="${label} 기록 삭제">삭제</button></div>
      </form></details></li>`;
}

const tennistownLoadError = '<p class="meta">테니스타운 기록을 불러오지 못했습니다. 새로고침해도 같으면 테니스타운 SQL이 적용됐는지 확인하세요.</p>';

function tennistownSection(player) {
  const id = escapeHtml(player.id);
  const heading = `<h3 id="tt-title-${id}">테니스타운</h3>`;
  if (!tennistown) return `<section class="tt-section" aria-labelledby="tt-title-${id}">${heading}
    ${tennistownLoadError}</section>`;
  const results = tennistown.results.filter(result => result.player_id === player.id);
  return `<section class="tt-section" aria-labelledby="tt-title-${id}">${heading}
    <form class="tt-player-form" data-action="tt-player" data-id="${id}">
      <label class="field">테니스 시작일<input type="date" name="tt_started_on" value="${escapeHtml(player.tt_started_on ?? "")}"></label>
      <label class="chip"><input type="checkbox" name="tt_not_joined"${player.tt_not_joined ? " checked" : ""}>미가입</label>
      <button>저장</button>
    </form>
    <h4>대회 성적</h4>
    <details class="tt-add" id="tt-add-${id}" data-player-group><summary>기록 추가</summary>
      <form class="tt-form" data-action="tt-result" data-player="${id}" data-tt-form>${tennistownFields({}, player.id)}
        <div class="ball-entry-buttons tt-wide"><button>기록 추가</button></div></form></details>
    ${results.length ? `${tennistownTypeFilter(results, `admin:${player.id}`)}<ul class="list tt-results">${results.map(result => tennistownRow(result, `admin:${player.id}`)).join("")}</ul>${tennistownTypeEmpty(results, `admin:${player.id}`)}` : '<p class="meta">아직 없습니다. 4강, 8강처럼 입상이 아닌 성적도 함께 넣으세요.</p>'}
  </section>`;
}

const tennistownPairRules = {
  bronze: "페어는 두 사람의 테린이 입상을 합쳐 2회 이하여야 합니다.",
  silver: "일반 입상자끼리는 페어로 나갈 수 없습니다. 전국 16강도 일반 입상자로 봅니다."
};

const firstEntryNote = "(첫 출전 입상 2회로 계산)";

// 첫 출전 입상은 브론즈·실버에서 2회로 센다. tennistown.js의 문구는 이 사실을 알려주지 않으므로, 첫 출전 표시를 뺀 판정과
// 비교해 영향을 받은 이유와 횟수에만 덧붙인다. 판정 결과(가능/불가, 횟수)는 tennistown.js가 준 그대로다.
function judgeWithNotes(player, results, date) {
  const judged = judgeTennistown(player, results, date);
  if (judged.status !== "ok" || !results.some(result => result.player_id === player.id && result.first_tt_entry)) return { ...judged, doubled: {} };
  const plain = judgeTennistown(player, results.map(result => result.first_tt_entry ? { ...result, first_tt_entry: false } : result), date);
  for (const key of ["bronze", "silver"]) {
    const own = reason => !reason.startsWith("상위 티어");
    judged.tiers[key].reasons = judged.tiers[key].reasons.map(reason =>
      own(reason) && !plain.tiers[key].reasons.includes(reason) ? reason + firstEntryNote : reason);
  }
  return { ...judged, doubled: { beginner: judged.counts.beginner !== plain.counts.beginner, open: judged.counts.open !== plain.counts.open } };
}

function tennistownPairCount(tier, counts, doubled) {
  if (tier === "bronze") return `테린이 입상 ${counts.beginner}회${doubled.beginner ? firstEntryNote : ""}`;
  if (tier === "silver") return `일반 입상 ${counts.open}회${doubled.open ? firstEntryNote : ""}${counts.nationalR16 ? ", 전국 16강" : ""}`;
  return "";
}

function tennistownCheckResult() {
  const { tier, view } = tennistownCheck;
  const date = tennistownCheck.date ?? today();
  if (!date) return '<p class="meta">대회일을 고르세요.</p>';
  const groups = { eligible: [], blocked: [], no_start: [], not_joined: [] };
  const eligiblePlayers = [];
  for (const player of tennistown.players) {
    const { status, tiers, counts, doubled } = judgeWithNotes(player, tennistown.results, date);
    const person = `<span class="tt-check-person"><strong>${escapeHtml(player.nickname)}</strong><span class="tt-check-start">시작 ${escapeHtml(player.tt_started_on ?? "")}</span></span>`;
    if (status !== "ok") {
      groups[status].push(`<li>${escapeHtml(player.nickname)}</li>`);
      continue;
    }
    const { eligible, reasons, blockedFrom } = tiers[tier];
    if (!eligible) {
      groups.blocked.push(`<li>${person}<span class="tt-check-side meta">${reasons.join(", ")}</span></li>`);
      continue;
    }
    eligiblePlayers.push({ id: player.id, counts, nickname: player.nickname });
    const pairCount = tennistownPairCount(tier, counts, doubled);
    // 실버는 구력 제한이 없어 목록에서는 입상 횟수만 보인다(프로필 카드는 "구력 제한 없음"을 유지).
    const until = tier === "silver" && !blockedFrom ? "" : tennistownUntil(tiers[tier]);
    const side = [pairCount ? `<span class="meta">${pairCount}</span>` : "", until].filter(Boolean).join(" · ");
    groups.eligible.push(`<li>${person}${side ? `<span class="tt-check-side">${side}</span>` : ""}</li>`);
  }
  const tabs = [["roster", `출전 명단 ${groups.eligible.length}명`], ["pairs", "추천 페어"]];
  const tabBar = `<div class="rating-segment tt-view-tabs" role="group" aria-label="결과 보기">${tabs.map(([key, label]) =>
    `<button type="button" class="secondary" data-tt-view="${key}" aria-pressed="${key === view}">${label}</button>`).join("")}</div>`;
  return `${tabBar}${view === "pairs" ? tennistownPairsView(eligiblePlayers, tier) : tennistownRosterView(groups, tier)}
    <p class="meta">구력 예외(최근 6개월 3회 출전, 본인 신고)와 선출·지도자 여부는 직접 확인하세요.</p>`;
}

// 출전 명단 탭: 출전 가능은 펼쳐 두고, 불가와 시작일 미등록·미가입은 접는다. 접힘 상태는 tennistownCheck.open에 둔다.
function tennistownRosterView(groups, tier) {
  const fold = (key, label, body) => `<details class="tt-fold" data-tt-fold="${key}"${tennistownCheck.open[key] ? " open" : ""}><summary>${label}</summary>${body}</details>`;
  const eligible = `<section data-tt-group="eligible"><h3>출전 가능</h3>
    ${groups.eligible.length && tennistownPairRules[tier] ? `<p class="meta">${tennistownPairRules[tier]}</p>` : ""}
    ${groups.eligible.length ? `<ul class="list">${groups.eligible.join("")}</ul>` : '<p class="meta">나갈 수 있는 클럽원이 없습니다.</p>'}</section>`;
  const blocked = groups.blocked.length
    ? fold("blocked", `출전 불가 ${groups.blocked.length}명`, `<section data-tt-group="blocked"><ul class="list">${groups.blocked.join("")}</ul></section>`) : "";
  const unknownRows = [["no_start", "시작일 미등록"], ["not_joined", "테니스타운 미가입"]].filter(([key]) => groups[key].length);
  const unknown = unknownRows.length
    ? fold("unknown", `시작일 미등록·미가입 ${unknownRows.reduce((sum, [key]) => sum + groups[key].length, 0)}명`,
      unknownRows.map(([key, label]) => `<section data-tt-group="${key}"><h4>${label}</h4><ul class="tt-check-names">${groups[key].join("")}</ul></section>`).join("")) : "";
  return `<div class="tt-check-groups">${eligible}${blocked || unknown ? `<div class="tt-folds">${blocked}${unknown}</div>` : ""}</div>`;
}

// 추천 페어 탭: 맨 위에 몇 명 중 추천인지 한 줄, 그 아래 추천 목록.
function tennistownPairsView(players, tier) {
  const head = `<h3 id="tt-pairs-title">출전 가능 ${players.length}명 중 추천</h3>`;
  if (players.length < 2) return `<section class="tt-pairs" aria-labelledby="tt-pairs-title">${head}<p class="meta">출전 가능한 클럽원이 2명 이상일 때 추천해요.</p></section>`;
  const list = recommendedPairs(players, tier);
  return `<section class="tt-pairs" aria-labelledby="tt-pairs-title">${head}${list
    ? `<p class="meta">함께 이긴 기록이 많은 페어부터, 기록이 없으면 레이팅 순이에요.</p>${list}` : '<p class="meta">페어 규칙에 맞는 조합이 없어요.</p>'}</section>`;
}

// 출전 가능한 클럽원끼리의 추천 페어. 티어의 페어 규칙(브론즈 테린이 입상 합계, 실버 일반 입상자끼리 불가)을 먼저 거른다.
function recommendedPairs(players, tier) {
  if (players.length < 2) return "";
  // 아직 경기에 한 번도 나오지 않은 클럽원은 대진 데이터에 없으므로, 이름은 출전 목록의 닉네임을 먼저 쓴다.
  const names = new Map(players.map(player => [player.id, player.nickname]));
  const nameOf = id => names.get(id) ?? nickname(id);
  const ratingOf = new Map(calculateRatings().map(player => [player.id, player.rating]));
  const pairs = new Map(clubPairs().map(pair => [pair.ids.join("|"), pair]));
  const openWinner = counts => counts.open > 0 || counts.nationalR16;
  const candidates = [];
  for (let i = 0; i < players.length; i++) for (let j = i + 1; j < players.length; j++) {
    const [first, second] = [players[i], players[j]];
    if (tier === "bronze" && first.counts.beginner + second.counts.beginner > 2) continue;
    if (tier === "silver" && openWinner(first.counts) && openWinner(second.counts)) continue;
    const ids = [first.id, second.id].sort();
    const pair = pairs.get(ids.join("|"));
    const average = ids.reduce((sum, id) => sum + (ratingOf.get(id) ?? 1000), 0) / 2;
    candidates.push({ ids, pair, average, played: Boolean(pair?.total) });
  }
  if (!candidates.length) return "";
  // 세 단계: ① 순승(승-패) 1 이상 → ② 기록 없음·순승 0 → ③ 순승 마이너스. 단계 안에서는 함께 뛴 기록이 있는 페어를 먼저
  // 순승 큰 순 → 승수 많은 순 → 평균 레이팅 순으로, 기록이 없는 페어는 그 뒤에 평균 레이팅 순으로 세운다.
  // 한 선수는 최대 2번까지만 나오게 한다(레이팅 1위와의 조합으로만 목록이 채워지는 것을 막는다).
  const net = candidate => candidate.played ? candidate.pair.wins - candidate.pair.losses : 0;
  const stage = candidate => net(candidate) >= 1 ? 0 : net(candidate) === 0 ? 1 : 2;
  const byOrder = (a, b) => (stage(a) - stage(b)) || (b.played - a.played)
    || (a.played ? net(b) - net(a) || b.pair.wins - a.pair.wins : 0)
    || b.average - a.average;
  const top = [], appearances = new Map();
  for (const candidate of candidates.sort(byOrder)) {
    if (candidate.ids.some(id => (appearances.get(id) ?? 0) >= 2)) continue;
    top.push(candidate);
    candidate.ids.forEach(id => appearances.set(id, (appearances.get(id) ?? 0) + 1));
    if (top.length === 5) break;
  }
  return `<ol class="list pair-ranking">${top.map(({ ids, pair, average }, index) => {
      const side = pairSuggestion(ids, pair, nameOf);
      const history = pair?.total ? `함께 ${pair.total}전 ${pairRecord(pair)}` : "함께 뛴 래더 기록 없음";
      return `<li><span class="pair-rank">${index + 1}</span>
        <div class="pair-main"><strong>${side ? side.label : ids.map(id => escapeHtml(nameOf(id))).join(" · ")}</strong>
          <span class="meta">${[history, side?.reason].filter(Boolean).join(" · ")}</span></div>
        <div class="pair-record"><strong>${pair?.decided >= pairMinGames ? `${pair.rate}%` : "—"}</strong><span class="meta">평균 ${Math.round(average).toLocaleString("ko-KR")}</span></div></li>`;
    }).join("")}</ol>`;
}

// 어느 자리로 나갈지: 자리 기록이 있으면 더 잘한 배치, 없으면 두 사람의 주 포지션이 겹치지 않을 때 그 배치.
function pairSuggestion(ids, pair, nameOf = nickname) {
  const label = (deuce, ad) => `포 ${escapeHtml(nameOf(deuce))} · 백 ${escapeHtml(nameOf(ad))}`;
  const recorded = Object.entries(pair?.sides ?? {}).filter(([, record]) => record.decided >= 2)
    .sort(([, a], [, b]) => b.score - a.score || b.decided - a.decided)[0];
  if (recorded) {
    const [deuce, record] = recorded;
    return { label: label(deuce, ids.find(id => id !== deuce)), reason: `이 자리일 때 ${pairRecord(record)}` };
  }
  const [a, b] = ids.map(id => primaryPosition(playerHistory(data, id, "ladder")));
  if (a === "deuce" && b !== "deuce" || b === "ad" && a !== "ad") return { label: label(ids[0], ids[1]), reason: "주 포지션 기준" };
  if (b === "deuce" && a !== "deuce" || a === "ad" && b !== "ad") return { label: label(ids[1], ids[0]), reason: "주 포지션 기준" };
  return null;
}

function tennistownCheckPanel() {
  return `<section class="panel tt-check-panel" id="tt-check-panel"><details id="tt-check" data-player-group>
    <summary><h2>테니스타운 출전 확인</h2></summary>
    ${tennistown ? tennistownCheckBody() : tennistownLoadError}
  </details></section>`;
}

// 대회일·대회 종류·등급 선택과 결과. 운영 화면 패널과 회원 화면 다이얼로그가 같은 마크업을 쓴다(읽기 전용).
function tennistownKindOptions() {
  const kinds = Object.entries(tournamentKinds);
  return kinds.length < 2 ? "" : `<label class="field">대회<select data-tt-kind>${kinds.map(([key, kind]) =>
    `<option value="${key}"${key === tennistownCheck.kind ? " selected" : ""}>${escapeHtml(kind.label)}</option>`).join("")}</select></label>`;
}

function tennistownTierButtons() {
  return Object.entries(tournamentKinds[tennistownCheck.kind].tiers).map(([key, label]) =>
    `<button type="button" data-tt-tier="${key}" aria-pressed="${key === tennistownCheck.tier}">${escapeHtml(label)}</button>`).join("");
}

function tennistownCheckBody() {
  const kindSelect = tennistownKindOptions();
  return `<div class="tt-check-controls${kindSelect ? " has-kind" : ""}"><label class="field">대회일<input type="date" data-tt-date value="${tennistownCheck.date ?? today()}"></label>
      ${kindSelect}<div class="tt-tiers" role="group" aria-label="복식 등급">${tennistownTierButtons()}</div></div>
    <div id="tt-check-result">${tennistownCheckResult()}</div>`;
}

// 회원 화면의 "대회 출전" 버튼이 여는 다이얼로그. 공개 함수가 주는 클럽원(게스트 제외)만 나온다.
function tennistownSheet() {
  return sheetFrame("테니스타운 출전 확인", tennistownCheckBody());
}

// 아래 선수 등록에 입력 중인 내용이 지워지지 않게 명단만 다시 그린다.
function updateTennistownCheck() {
  root.querySelector(".tt-tiers").innerHTML = tennistownTierButtons();
  root.querySelector("#tt-check-result").innerHTML = tennistownCheckResult();
}

function playerListItem(player) {
  const isMember = player.kind === "member";
  // 직책·구분은 메타 글자로, 배지는 보관 상태에만 쓴다. 클럽원·게스트 목록에서는 구분이 제목에 있으므로 직책만 적고, 구분이 섞이는 보관 목록에서는 구분도 적는다.
  const kindText = player.club_role || (isMember ? "클럽원" : "게스트");
  const name = escapeHtml(player.nickname);
  const id = escapeHtml(player.id);
  const archiveButton = `<button type="button" class="secondary player-archive" data-click="archive-player" data-id="${id}" aria-label="${name} 보관">보관</button>`;
  const kindButton = `<button type="button" class="secondary" data-click="change-player-kind" data-id="${id}" aria-label="${name} ${isMember ? "게스트로 전환" : "클럽원으로 전환"}">${isMember ? "게스트로 전환" : "클럽원 전환"}</button>`;
  const identity = `<div class="player-list-identity"><strong>${name}</strong>
      ${player.archived ? '<span class="badge">보관</span>' : ""}
      ${player.archived || player.club_role ? `<span class="meta">${escapeHtml(kindText)}</span>` : ""}
      ${player.note ? `<span class="meta">${escapeHtml(player.note)}</span>` : ""}
      ${isGuest(player) && Number.isFinite(player.start_rating) ? `<span class="meta">시작 ${player.start_rating.toLocaleString("ko-KR")}점</span>` : ""}</div>`;
  if (player.archived) return `<li><div class="player-list-row">${identity}</div>
    <p class="meta player-list-note">같은 닉네임으로 다시 등록하면 복구할 수 있습니다.</p></li>`;
  return `<li><details class="player-manage" id="player-manage-${id}" data-player-group><summary><span class="player-list-row">${identity}
      <span class="player-manage-label" aria-label="${name} 관리">관리</span></span></summary>
    <div class="player-controls">
      ${isMember ? `<form class="player-role-form" data-action="club-role" data-id="${id}">
        <label class="field">직책<input name="club_role" list="club-roles" maxlength="30" value="${escapeHtml(player.club_role ?? "")}" placeholder="비워두면 클럽원"></label>
        <button>직책 저장</button>
      </form>` : ""}
      <form class="player-role-form" data-action="player-note" data-id="${id}">
        <label class="field">관리자 메모<input name="note" maxlength="200" value="${escapeHtml(player.note ?? "")}" placeholder="비우고 저장하면 삭제"></label>
        <button>메모 저장</button>
      </form>
      <div class="player-actions">${kindButton}${archiveButton}</div>
      ${isMember ? tennistownSection(player) : ""}
    </div></details></li>`;
}

// 새 모임의 코트 기본값: 그 날짜의 취소되지 않은 예약. 장부를 못 읽었으면 아무것도 고르지 않는다.
const bookedOn = date => bookedCourtNames(ledger?.courtBookings ?? [], date);

function meetingPanel() {
  const courts = bookedOn(today());
  return `<section class="panel" id="new-meeting"><div class="row"><h3>새 모임</h3>
    ${data.meetings.length ? '<button type="button" class="secondary" data-click="cancel-new-meeting">취소</button>' : ""}</div>
    <form data-action="meeting" class="stack">
    <fieldset class="meeting-kind"><legend>모임 종류</legend>
      <label class="chip"><input type="radio" name="kind" value="matches" checked>대진 있는 모임</label>
      <label class="chip"><input type="radio" name="kind" value="attendance">출석만 기록</label></fieldset>
    <div class="grid">
      <label class="field">날짜<input type="date" name="date" value="${today()}" required></label>
      <label class="field">장소<input name="venue" value="학익배수지" maxlength="100" required></label>
      ${meetingScheduleFields({ starts_at: "20:00", ends_at: "22:00", courts }, courts.length > 0)}
    </div><p class="meta" data-kind-only="matches">등록된 클럽원은 기본으로 포함됩니다. 불참자와 게스트는 참가 명단에서 조정하세요.</p>
    <fieldset class="stack attendance-fields" data-kind-only="attendance" hidden disabled>${attendanceFields({ courts, roster: [] })}
      <p class="meta planned-note" hidden>모임이 끝나면 출석을 확정해 주세요</p></fieldset>
    <button>모임 만들기</button></form></section>`;
}

// 코트별 캔 수 칸. values에 없는 코트는 1캔.
function canInputs(courts, values = {}) {
  return courts.map(court => `<label class="field">${escapeHtml(court)} 캔 수<input type="number" min="0" max="10" inputmode="numeric" data-court="${escapeHtml(court)}" value="${escapeHtml(values[court] ?? 1)}" required></label>`).join("");
}

// 출석만 기록의 참석자와 새 공 칸. 새 모임은 roster가 비어 있고, 수정은 저장된 값을 채운다.
function attendanceFields(meeting) {
  const players = data.players.filter(player => !player.archived || meeting.roster.includes(player.id))
    .sort((a, b) => a.nickname.localeCompare(b.nickname, "ko"));
  const members = players.filter(player => !isGuest(player));
  const guests = players.filter(isGuest);
  const chip = player => `<label class="chip"><input type="checkbox" name="player" value="${escapeHtml(player.id)}"${meeting.roster.includes(player.id) ? " checked" : ""}>
    ${escapeHtml(player.nickname)}${player.archived ? " · 보관" : ""}</label>`;
  const counts = meeting.id ? Object.fromEntries(meeting.courts.map(court => [court, courtBallCount(meeting, court)])) : {};
  // 새 공을 켰는지는 저장된 캔 수로 본다. 바꿔 넣은 코트는 키가 없어 1캔으로 읽히므로 코트별 값으로 보지 않는다.
  const saved = Object.values(meeting.ball_usage ?? {});
  const provided = saved.length ? saved.some(count => Number(count) > 0) : Object.values(counts).some(count => count > 0);
  return `<div><strong class="attendance-title">참석한 클럽원</strong>
      <div class="chips">${members.map(chip).join("") || '<span class="muted">등록된 클럽원이 없습니다.</span>'}</div></div>
    ${guests.length ? `<details${guests.some(player => meeting.roster.includes(player.id)) ? " open" : ""}><summary>게스트 (출석 집계에서 빠집니다)</summary>
      <div class="chips">${guests.map(chip).join("")}</div></details>` : ""}
    <label class="chip new-ball"><input type="checkbox" name="new_ball"${provided ? " checked" : ""}>클럽에서 새 공 제공</label>
    <fieldset class="grid attendance-cans"${provided ? "" : " hidden disabled"}>${canInputs(meeting.courts, provided ? counts : {})}</fieldset>`;
}

// 저장할 참석자와 캔 수. 새 공이 없어도 모든 코트를 0으로 적는다(키가 없으면 1캔으로 센다).
function attendancePayload(form, element, courts) {
  const roster = form.getAll("player");
  if (!roster.length) throw new Error("참석한 사람을 한 명 이상 선택하세요.");
  const inputs = [...element.querySelectorAll("[data-court]")];
  const ball_usage = Object.fromEntries(courts.map(court => {
    const count = form.has("new_ball") ? Number(inputs.find(input => input.dataset.court === court)?.value ?? 1) : 0;
    if (!Number.isInteger(count) || count < 0 || count > 10) throw new Error("캔 수는 0에서 10 사이로 입력하세요.");
    return [court, count];
  }));
  return { roster, ball_usage };
}

// 새 모임 폼: 출석만 기록에서 시작 시간이 아직 안 된 모임이면 예정 모임이다. 새 공 칸은 확정할 때 고른다.
// 화면에 보인 상태(data-planned)대로 저장해, 폼을 열어 둔 사이 시작 시간이 지나도 확인 창과 저장이 같다.
function syncNewMeeting(form) {
  const attendance = form.elements.namedItem("kind").value === "attendance";
  const date = form.elements.namedItem("date").value;
  const start = form.elements.namedItem("start").value;
  const future = attendance && Boolean(date && start) && !hasStarted({ meeting_date: date, starts_at: start });
  form.dataset.planned = future;
  form.querySelector("button:not([type])").textContent = !attendance ? "모임 만들기" : future ? "예정 모임 저장" : "출석 저장";
  form.querySelector(".attendance-title").textContent = future ? "참석 예정" : "참석한 클럽원";
  form.querySelector(".planned-note").hidden = !future;
  const newBall = form.elements.namedItem("new_ball");
  newBall.disabled = future;
  newBall.closest(".new-ball").hidden = future;
  const cans = form.querySelector(".attendance-cans");
  cans.hidden = cans.disabled = future || !newBall.checked;
}

// 출석만 기록은 저장하면 삭제 말고는 날짜를 못 바꾸므로 날짜와 인원을 한 번 확인한다. 입력 오류는 저장 단계에서 알린다.
function confirmAttendance(action, form, id, planned) {
  const count = form.getAll("player").length;
  if (action === "attendance-confirm") {
    const meeting = data.meetings.find(item => item.id === id);
    return !meeting || !count || window.confirm(`${meetingDateText(meeting)} 출석을 ${count}명으로 확정할까요?`);
  }
  const date = String(form.get("date") ?? "");
  if (action !== "meeting" || form.get("kind") !== "attendance" || !date || !count) return true;
  const duplicate = data.meetings.some(meeting => meeting.meeting_date === date)
    ? "\n같은 날짜에 모임이 이미 있습니다." : "";
  const question = planned === "true" ? `예정 모임을 저장할까요? 참석 예정 ${count}명` : `출석 ${count}명을 저장할까요?`;
  return window.confirm(`${meetingDateText({ meeting_date: date })} ${question}${duplicate}`);
}

// 공개 버튼 이름. 이 버튼을 가리키는 안내도 같은 이름을 쓴다.
function shareLabel(meeting) {
  if (meeting.shared) return "공유 중지";
  if (meeting.cancellation_reason) return "취소 공지 공개";
  return byMeeting(meeting.id).length ? "대진 공개" : "일정 공개";
}

// 예정 모임의 출석 확정. 시작 시간 전에는 누를 수 없다.
function attendanceConfirmPanel(meeting) {
  const waiting = !hasStarted(meeting);
  return `<section class="panel stack attendance-confirm"${waiting ? ` data-wait="${meeting.id}"` : ""}><h2>출석 확정</h2><p class="meta">대진 없이 모인 날에만 눌러 주세요. 대진을 저장하면 이 칸은 사라져요</p>${waiting
    ? `<p class="meta">${meetingDateText(meeting)} ${escapeHtml(meeting.starts_at.slice(0, 5))}부터 확정할 수 있어요</p><button type="button" disabled>출석 확정</button>`
    : `<form class="stack" data-action="attendance-confirm" data-id="${meeting.id}">${attendanceFields(meeting)}<button>출석 확정</button></form>`}</section>`;
}

// 종료 시간이 지났는데 출석을 확정하지 않은 예정 모임.
function unconfirmedNotice() {
  const overdue = meetingsByDate().filter(meeting => hasEnded(meeting) && planned(meeting));
  return overdue.length ? `<section class="panel unconfirmed" role="status"><strong>출석을 확정하지 않은 모임이 있어요</strong>
    <div class="row">${overdue.map(meeting => `<button type="button" class="secondary" data-click="goto-meeting" data-id="${meeting.id}">${meetingDateText(meeting)}</button>`).join("")}</div></section>` : "";
}

function attendanceEditor(meeting) {
  const hasResults = data.matches.some(match => match.meeting_id === meeting.id && (isScored(match) || match.score_entry_locked));
  return `<section class="panel stack"><h2>참석 ${meeting.roster.length}명</h2><p class="meta">대진 없이 진행한 모임</p>
    ${meeting.shared ? "" : `<p class="meta">비공개 상태라 출석에 들어가지 않습니다. ${shareLabel(meeting)}를 눌러 주세요.</p>`}
    <form class="stack" data-action="attendance-edit" data-id="${meeting.id}">${attendanceFields(meeting)}<button>출석 저장</button></form>
    <div class="meeting-delete-row"><span class="meta">시간·코트를 고치거나 다시 확정하려면 되돌리세요.</span>
      <button type="button" class="secondary" data-click="unconfirm-attendance" data-id="${meeting.id}">확정 취소</button></div>
    ${hasResults ? "" : `<div class="meeting-delete-row"><span class="meta">날짜를 잘못 골랐다면 지우고 다시 만드세요.</span>
      <button type="button" class="secondary meeting-danger" data-click="delete-attendance" data-id="${meeting.id}">출석 기록 삭제</button></div>`}
  </section>`;
}

function meetingScheduleFields(meeting, booked = false) {
  return `<label class="field">시작<input type="time" name="start" value="${escapeHtml(meeting.starts_at.slice(0, 5))}" required></label>
    <label class="field">종료<input type="time" name="end" value="${escapeHtml(meeting.ends_at.slice(0, 5))}" required></label>
    ${courtPicker(meeting.courts, booked)}`;
}

const bookedNote = "예약된 코트를 체크했어요";

function courtPicker(courts, booked) {
  const { boxes, others } = splitCourts(courts);
  return `<fieldset class="court-picker"><legend>코트</legend>
    <div class="chips">${boxes.map(box => `<label class="chip"><input type="checkbox" name="court" value="${escapeHtml(box.value)}"${box.checked ? " checked" : ""}>${box.number}번</label>`).join("")}
      <label class="chip"><input type="checkbox" name="other_court"${others.length ? " checked" : ""}>다른 코트</label></div>
    <label class="field court-other"${others.length ? "" : " hidden"}>다른 코트 이름 (쉼표로 구분)<input name="other_courts" placeholder="예: 6코트" value="${escapeHtml(others.join(", "))}"${others.length ? "" : " disabled"}></label>
    <p class="meta court-note" role="status">${booked ? bookedNote : ""}</p>
  </fieldset>`;
}

// 다른 코트 체크에 맞춰 입력칸을 보이고 감춘다.
function syncOtherCourt(form) {
  const field = form.querySelector(".court-other");
  field.hidden = field.querySelector("input").disabled = !form.elements.namedItem("other_court").checked;
}

// 폼에서 고른 코트 이름. previous는 수정 중인 모임의 저장값(순서 유지).
const formCourts = (form, previous) => joinCourts(form.getAll("court"), form.has("other_court") ? String(form.get("other_courts") ?? "") : "", previous);

// 새 모임의 캔 수 칸을 고른 코트에 맞춘다. 해제했다가 다시 고른 코트도 입력한 값을 되살린다.
function syncCourtCans(form) {
  const cans = form.querySelector(".attendance-cans");
  form.canValues = { ...form.canValues, ...Object.fromEntries([...cans.querySelectorAll("[data-court]")].map(input => [input.dataset.court, input.value])) };
  cans.innerHTML = canInputs(formCourts(new FormData(form)), form.canValues);
}

// 날짜를 바꾸면 예약에 맞춰 다시 고른다. 코트를 직접 바꾼 뒤에는 덮어쓰지 않는다.
function applyBookedCourts(form) {
  if (form.courtsTouched) return;
  const courts = bookedOn(form.elements.namedItem("date").value);
  const { boxes, others } = splitCourts(courts);
  for (const input of form.querySelectorAll('input[name="court"]')) input.checked = boxes.some(box => box.checked && box.value === input.value);
  form.elements.namedItem("other_court").checked = others.length > 0;
  form.elements.namedItem("other_courts").value = others.join(", ");
  form.querySelector(".court-note").textContent = courts.length ? bookedNote : "";
  syncOtherCourt(form);
  syncCourtCans(form);
}

function meetingEditForm(meeting) {
  return `<details><summary>모임 정보 수정</summary>
    <form class="stack" data-action="edit-meeting" data-id="${meeting.id}">
      <div class="grid">${meetingScheduleFields(meeting)}</div>
      <p class="meta">대진이 있는 코트는 미기록 대진을 먼저 옮긴 뒤 제외할 수 있습니다.</p>
      <button>모임 정보 저장</button>
    </form>
  </details>`;
}

const meetingCanceledBadge = '<span class="badge meeting-canceled">취소됨</span>';

function meetingCancellationNotice(meeting) {
  return `<p class="meeting-cancellation"><strong>취소 사유</strong> ${escapeHtml(meeting.cancellation_reason)}</p>`;
}

function meetingManagement(meeting) {
  const canceled = Boolean(meeting.cancellation_reason);
  const hasResults = data.matches.some(match => match.meeting_id === meeting.id && (isScored(match) || match.score_entry_locked));
  if (meeting.closed && !canceled) return "";
  return `<details class="meeting-management"><summary>모임 취소·삭제 관리</summary>
    ${hasResults ? '<p class="meta">스코어가 저장된 적이 있는 모임은 취소하거나 삭제할 수 없습니다. 남은 대진을 취소한 뒤 모임을 마감하세요.</p>' : `
      ${canceled ? `<button type="button" class="secondary" data-click="restore-meeting" data-id="${meeting.id}">모임 복구</button>
        <p class="meta">기존 대진과 참가 명단을 비공개 상태로 복구합니다.</p>` : `
        <form class="meeting-cancel-form" data-action="cancel-meeting" data-id="${meeting.id}">
          <label class="field">취소 사유<input name="reason" maxlength="100" placeholder="예: 우천으로 코트 사용 불가" required></label>
          <button class="secondary meeting-danger">모임 취소</button>
        </form>
        <p class="meta">공개 중인 모임은 기존 링크에 취소 사유가 표시됩니다.</p>`}
      ${meeting.shared ? '<p class="meta">모임 삭제는 비공개 상태에서만 가능합니다.</p>' : `<div class="meeting-delete-row"><span class="meta">모임과 저장된 대진을 영구 삭제합니다.</span>
        <button type="button" class="secondary meeting-danger" data-click="delete-meeting" data-id="${meeting.id}">모임 삭제</button></div>`}
    `}
  </details>`;
}

function courtOptions(courts, selectedCourt) {
  return courts.map(court => `<option value="${escapeHtml(court)}"${court === selectedCourt ? " selected" : ""}>${escapeHtml(court)}</option>`).join("");
}

function playerField(label, key, roster, selectedPlayer) {
  const options = roster.map(id =>
    `<option value="${escapeHtml(id)}"${id === selectedPlayer ? " selected" : ""}>${playerName(id)}</option>`
  ).join("");
  return `<label class="field">${label}<select name="${key}" required><option value="">선수 선택</option>${options}</select></label>`;
}

function rosterPanel(meeting) {
  const players = data.players.filter(player => !player.archived || meeting.roster.includes(player.id))
    .sort((a, b) => a.nickname.localeCompare(b.nickname, "ko"));
  const members = players.filter(p => p.kind === "member");
  const guests = players.filter(isGuest);
  const attendingGuests = guests.filter(p => meeting.roster.includes(p.id)).length;
  const playerCheckbox = p => `<label class="chip">
    <input type="checkbox" name="player" value="${escapeHtml(p.id)}" ${meeting.roster.includes(p.id) ? "checked" : ""} ${meeting.closed ? "disabled" : ""}>
    ${escapeHtml(p.nickname)}${p.archived ? " · 보관" : ""}</label>`;
  return `<section class="panel"><h2>참가 명단 ${meeting.roster.length}명</h2>
    ${ladderNotice(meeting)}
    <form class="stack" data-action="roster" data-id="${meeting.id}">
      <div><strong>클럽원</strong>
        <div class="chips">${members.map(playerCheckbox).join("") || '<span class="muted">등록된 클럽원이 없습니다.</span>'}</div></div>
      ${guests.length ? `<details${attendingGuests ? " open" : ""}>
        <summary>게스트 ${attendingGuests}명 참가</summary>
        <div class="chips">${guests.map(playerCheckbox).join("")}</div></details>` : ""}
      ${meeting.closed ? "" : '<p class="meta">처음 오는 게스트는 <a href="#player-registration">선수 등록</a>에서 게스트로 추가한 뒤 이 명단에서 선택하세요.</p>'}
      ${meeting.closed ? "" : "<button>명단 저장</button>"}</form></section>`;
}

function fixedPairPanel(meeting) {
  if (meeting.closed || meeting.roster.length < 2) return "";
  const paired = meeting.fixed_pairs ?? [];
  const available = schedulingRoster(meeting).filter(id => !paired.includes(id));
  return `<section class="panel stack"><h2>고정 페어</h2>
    <p class="muted">두 선수는 같은 팀으로 출전하며, 새 자동 대진에 지정한 리턴 자리가 반영됩니다.</p>
    ${paired.length ? `<ul class="list">${fixedPairs(paired).map(([first, second]) => `<li>
      <form class="row" data-action="remove-pair" data-id="${meeting.id}">
        <span>${fixedPairLabel(first, second)}</span>
        <input type="hidden" name="first" value="${escapeHtml(first)}">
        <button class="secondary" aria-label="${fixedPairLabel(first, second)} 고정 해제">해제</button>
      </form></li>`).join("")}</ul>` : ""}
    ${available.length >= 2 ? `<form class="stack" data-action="add-pair" data-id="${meeting.id}">
      <div class="match-form-positions">${playerField(returnSides.deuce, "first", available)}${playerField(returnSides.ad, "second", available)}</div>
      <button class="secondary">고정 페어 추가</button>
    </form>` : ""}
  </section>`;
}

function matchForm(meeting, match) {
  const round = match?.round ?? (byMeeting(meeting.id).length ? "" : 1);
  const assigned = match && {
    a1: match.a_deuce ?? match.a1,
    a2: match.a_deuce === match.a2 ? match.a1 : match.a2,
    b1: match.b_deuce ?? match.b1,
    b2: match.b_deuce === match.b2 ? match.b1 : match.b2,
  };
  const roster = [...new Set([...schedulingRoster(meeting), ...Object.values(assigned ?? {})])];
  const pairOptions = fixedPairs(meeting.fixed_pairs).filter(pair => pair.every(id => roster.includes(id))).map(([first, second]) =>
    `<option value="${escapeHtml(first)}" data-partner="${escapeHtml(second)}">${fixedPairLabel(first, second)}</option>`
  ).join("");
  return `<form data-action="${match ? "edit-match" : "match"}" class="stack" data-id="${match?.id ?? meeting.id}">
    <div class="grid"><label class="field">코트<select name="court">${courtOptions(meeting.courts, match?.court)}</select></label>
    <label class="field">순서<input name="round" type="number" min="1" max="99" value="${round}" required></label>
    <label class="field">모드<select name="mode">${modeOptions(match?.mode)}</select>${modeNote(meeting)}</label></div>
    ${["a", "b"].map(team => `<fieldset class="match-form-team">
      <legend>${team.toUpperCase()}팀</legend>
      <div class="match-form-positions">${matchPositions.filter(([key]) => key.startsWith(team)).map(([key, label]) =>
        playerField(label, key, roster, assigned?.[key])).join("")}</div>
      ${pairOptions ? `<label class="field match-form-pair">고정 페어<select data-pair-team="${team}"><option value="">페어 선택</option>${pairOptions}</select></label>` : ""}
    </fieldset>`).join("")}
    <button>${match ? "대진 저장" : "대진 추가"}</button>
  </form>`;
}

function automaticSchedulePanel(meeting) {
  if (meeting.closed || schedulingRoster(meeting).length < 4) return "";
  const draft = scheduleDraft?.meetingId === meeting.id ? scheduleDraft : null;
  const firstRound = nextRound(meeting.id);
  const maxRounds = 100 - firstRound;
  return `<section id="automatic-schedule" class="panel stack">
    <h2>자동 대진</h2>
    ${maxRounds > 0 ? `<form class="stack" data-action="draft-schedule" data-id="${meeting.id}">
      <div class="grid">
        <label class="field">추가할 순서 수<input name="rounds" type="number" min="1" max="${maxRounds}" value="${Math.min(draft?.rounds ?? 4, maxRounds)}" required></label>
        <label class="field">모드<select name="mode">${modeOptions(draft?.mode)}</select>${modeNote(meeting)}</label>
        <label class="field">대진 방식<select name="style"><option value="close">접전 위주</option><option value="mix"${draft?.style === "mix" ? " selected" : ""}>골고루 섞기</option></select></label>
      </div>
      <p class="meta">접전 위주는 같은 날 같은 파트너를 먼저 피하고, 그 안에서 예상 승률을 되도록 ${closeRange()} 안으로 맞춰요. 골고루 섞기는 승률 차이보다 같은 파트너·상대를 피하는 걸 우선해요.</p>
      <p class="meta">${firstRound}순서부터 추가합니다.</p>
      <button class="secondary">${draft?.rounds ? "초안 다시 만들기" : "대진 초안 만들기"}</button>
    </form>` : ""}
    <details ${draft?.importText ? "open" : ""}>
      <summary>AI 대진 가져오기</summary>
      <form class="stack" data-action="import-schedule" data-id="${meeting.id}">
        <label class="field">추가 조건(선택)
          <textarea name="conditions" rows="2" placeholder="예) 홍길동 1순서 제외, 김철수는 마지막 순서 제외">${escapeHtml(aiConditions)}</textarea>
        </label>
        <button type="button" class="secondary" data-click="copy-schedule-prompt" data-id="${meeting.id}">AI 요청문 복사</button>
        <label class="field">AI가 만든 대진
          <textarea name="schedule" rows="6" spellcheck="false" placeholder="${escapeHtml(importHeader)}" required>${escapeHtml(draft?.importText ?? "")}</textarea>
        </label>
        <button class="secondary">검사 및 미리보기</button>
      </form>
    </details>
    ${draft ? `<section class="stack">
      <h3>${draft.importText ? "가져온 대진" : "대진 초안"} · ${draft.matches.length}경기</h3>
      ${draftBalance(draft.matches)}
      ${matchCountSummary(meeting, byMeeting(meeting.id), { id: "draft-match-counts", open: true, draft: draft.matches })}
      <ul class="list">${draft.matches.map(match => `<li>
        <strong>${match.round}순서 · ${escapeHtml(match.court)}</strong> <span class="meta">${matchMode(match) === "ladder" ? "래더" : "일반"}</span>
        <div class="match-line">${["a", "b"].map(team => `<span>${[match[team + "1"], match[team + "2"]].map(id => {
          const side = returnSide(match, team, id);
          return `${matchPlayerName(id)}${side ? ` <small class="side-tag side-${side}">${returnSides[side]}</small>` : ""}`;
        }).join(" · ")}</span>`).join('<span class="score">vs</span>')}</div>
        ${matchOdds(match)}
      </li>`).join("")}</ul>
      <form data-action="save-schedule" data-id="${meeting.id}">
        <button>${meeting.shared ? "대진 저장 및 공개" : "대진 일괄 저장"}</button>
      </form>
    </section>` : ""}
  </section>`;
}

const closeRange = () => `${Math.round(50 - closeMatchLimit * 100)}:${Math.round(50 + closeMatchLimit * 100)}`;

// 초안 전체가 얼마나 접전인지 한 줄로: 예상 승률이 기준 안에 드는 래더 경기 수와 가장 기운 경기.
function draftBalance(matches) {
  const ladder = matches.filter(match => matchMode(match) === "ladder");
  if (!ladder.length) return "";
  const details = ratingDetails();
  const rows = ladder.map(match => ({ match, expected: teamExpected(details, [match.a1, match.a2], [match.b1, match.b2], data.players) }));
  const close = rows.filter(row => Math.abs(row.expected - 0.5) <= closeMatchLimit + 1e-9).length;
  const worst = rows.reduce((a, b) => Math.abs(b.expected - 0.5) > Math.abs(a.expected - 0.5) ? b : a);
  const favorite = Math.round(Math.max(worst.expected, 1 - worst.expected) * 100);
  return `<p class="draft-balance"><strong>예상 승률 ${closeRange()} 안 ${close}/${ladder.length}경기</strong>
    <span class="meta">가장 기운 경기 ${worst.match.round}순서 ${escapeHtml(worst.match.court)} · ${favorite}:${100 - favorite}</span></p>`;
}

function addMatchPanel(meeting) {
  if (meeting.closed) return "";
  if (schedulingRoster(meeting).length < 4) return '<p class="panel muted">대진을 추가하려면 배정 가능한 선수가 4명 이상 필요합니다.</p>';
  return `<section class="panel"><h2>대진 추가</h2>${matchForm(meeting)}</section>`;
}

// 다승순으로 볼 때는 순위 숫자도 승수 기준으로 다시 매긴다. 승수가 같으면 레이팅 순서를 유지한다.
function winsRanked(players) {
  let rank = 0;
  let previousWins;
  return [...players].sort((a, b) => b.wins - a.wins).map((player, index) => {
    if (!player.matches) return { ...player, rank: null };
    if (player.wins !== previousWins) rank = index + 1;
    previousWins = player.wins;
    return { ...player, rank };
  });
}

function rankedRatings(ratings, includeGuests) {
  const guests = new Set(data.players.filter(isGuest).map(player => player.id));
  const eligible = ratings.filter(player => includeGuests || !guests.has(player.id)).sort((a, b) =>
    Number(Boolean(b.matches)) - Number(Boolean(a.matches)) ||
    b.rating - a.rating || nickname(a.id).localeCompare(nickname(b.id), "ko")
  );
  let rank = 0;
  let previousPoints;
  return eligible.map((player, index) => {
    if (!player.matches) return { ...player, rank: null };
    const points = Math.round(player.rating);
    if (points !== previousPoints) rank = index + 1;
    previousPoints = points;
    return { ...player, rank };
  });
}

// 전체 랭킹의 출석 탭(회원·운영 공용). 운영은 보관하지 않은 클럽원, 회원은 출전 확인의 클럽원 목록을 쓴다.
function attendanceBoard(currentPlayer = null) {
  const players = admin ? data.players : tennistown?.players ?? data.players;
  const { from, total, rows } = attendanceRanking({ players, meetings: data.meetings, matches: data.matches }, today());
  if (!total) return '<p class="muted">아직 집계할 모임이 없어요. 마감된 모임부터 셉니다.</p>';
  return `<p class="meta rating-list-note attendance-note">${from}부터 모임 ${total}회 · 공개되고 마감된 모임부터 셉니다</p>
    <table class="attendance-table"><thead><tr><th scope="col">순위 · 선수</th><th scope="col">출석</th><th scope="col">최근 참석일</th></tr></thead>
    <tbody>${rows.map(row => `<tr${row.id === currentPlayer ? ' class="rating-current" aria-current="true"' : ""}>
      <th scope="row"><div class="rating-player"><span class="rating-rank${row.rank === 1 ? " rating-rank-first" : ""}">${row.rank ? `${row.rank}<small>위</small>` : '<span aria-label="순위 없음">—</span>'}</span>
        <button type="button" class="profile-name" data-player-profile="${escapeHtml(row.id)}">${escapeHtml(row.nickname)}</button></div></th>
      <td><strong>${row.count}</strong>회</td><td class="meta">${row.last ? shortDay(row.last) : "—"}</td></tr>`).join("")}</tbody></table>`;
}

let adminRankingBoard = null;

function ratingPanel() {
  const all = calculateRatings();
  const official = rankedRatings(all.filter(player => player.matches >= placementMatches), showRatingGuests);
  const provisional = rankedRatings(all, showRatingGuests);
  const board = adminRankingBoard ?? (official.filter(player => !isGuest(data.players.find(item => item.id === player.id))).length >= 3 ? "official" : "provisional");
  const boardRatings = board === "official" ? official : provisional;
  const ratings = ratingSort === "wins" ? winsRanked(boardRatings) : boardRatings;
  const sortButton = (mode, label) => `<button type="button" class="secondary" data-rating-sort="${mode}" aria-pressed="${ratingSort === mode}">${label}</button>`;
  const rated = ratingSort === "rating" || ratingSort === "wins";
  const years = ratingSort === "wins" ? rankingYears() : [];
  const byYear = ratingSort === "wins" && rankingYear !== "all";
  const quarters = ratingSort === "wins" ? rankingQuarters() : [];
  const guestSwitch = place => !rated ? "" : `<div class="rating-segment ${place}" role="group" aria-label="게스트 표시">
        <button type="button" class="secondary" data-rating-guests="exclude" aria-pressed="${!showRatingGuests}">게스트 제외</button>
        <button type="button" class="secondary" data-rating-guests="include" aria-pressed="${showRatingGuests}">게스트 포함</button>
      </div>`;
  return `<section id="ratings-panel" class="panel rating-panel">
    <h3>전체 랭킹</h3>
    <div class="row rating-toolbar">
      <p class="meta">${rated ? "래더 복식 기록으로 계산합니다." : ""}</p>
      <button type="button" class="secondary rating-refresh" data-click="refresh-ratings">새로고침</button>
    </div>
    <div class="ranking-bar">
      <div class="rating-segment rating-sort" role="group" aria-label="정렬">${sortButton("rating","레이팅순")}${sortButton("wins","다승순")}${sortButton("attendance","출석")}${sortButton("pairs","페어")}</div>
      ${guestSwitch("guests-wide")}
    </div>
    ${!rated && years.length < 2 ? "" : `<div class="rating-controls">
      ${years.length < 2 ? "" : `<div class="ranking-period">${yearSwitch(years)}${quarterSwitch(quarters)}</div>`}
      ${guestSwitch("guests-narrow")}
    </div>`}
    ${rated && !byYear ? rankingBoardSwitch(official, provisional, board, "data-rating-board") : ""}
    ${ratingSort === "attendance" ? attendanceBoard() : ratingSort === "pairs" ? pairRanking()
      : byYear ? yearTable(provisional)
      : ratings.length ? ratingTable(ratings) : `<p class="muted">${board === "official" ? "아직 배치를 마친 선수가 없어요. 임시 랭킹에서 지금 순위를 볼 수 있어요." : data.players.length && !showRatingGuests ? "표시할 클럽원이 없습니다. 게스트 포함을 선택하면 게스트를 볼 수 있습니다." : "등록된 선수가 없습니다."}</p>`}
  </section>
  <section class="panel stack" id="rating-export">
    <h3>기록 내려받기</h3>
    <p class="meta">계산 결과를 CSV로 받아요. 엑셀이나 구글 시트에서 바로 열 수 있어요. 원본 백업은 Supabase에서 받으세요.</p>
    <div class="row">
      <button type="button" class="secondary" data-csv="ranking">랭킹 CSV</button>
      <button type="button" class="secondary" data-csv="changes">경기별 변동 CSV</button>
    </div>
  </section>`;
}

// 운영 랭킹: 탭 줄이 화면 위에 붙을 만큼 내려온 상태에서 목록을 바꾸면, 붙은 채로 새 내용의 처음부터 보인다.
function renderRanking() {
  const y = window.scrollY;
  render();
  const panel = root.querySelector("#ratings-panel");
  // 탭 줄의 원래 자리: 위 도구 줄 아래 2px(겹쳐진 여백).
  const top = panel.querySelector(".rating-toolbar").getBoundingClientRect().bottom + window.scrollY + 2;
  const stuck = y >= top - 1;
  // 새 목록이 짧으면 그 자리까지 내려갈 수 없으므로 칸을 화면 높이만큼 남긴다.
  if (stuck) panel.style.minHeight = `${top - panel.getBoundingClientRect().top - window.scrollY + window.innerHeight}px`;
  window.scrollTo({ top: stuck ? top : y, behavior: "instant" });
}

function csvCell(value) {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function downloadCsv(kind) {
  const details = ratingDetails();
  const meetingOf = new Map(data.meetings.map(meeting => [meeting.id, meeting]));
  const member = id => isGuest(data.players.find(player => player.id === id)) ? "게스트" : "클럽원";
  const placed = player => player.matches >= placementMatches;
  let rows;
  if (kind === "ranking") {
    const official = rankedRatings(details.ratings.filter(placed), true);
    const provisional = rankedRatings(details.ratings, true);
    rows = [["임시 순위", "정식 순위", "선수", "구분", "레이팅", "RD", "시작 점수", "래더 경기", "승", "무", "패", "배치", "클러치 승", "클러치 패"],
      ...provisional.map(player => [
        player.rank ?? "", official.find(item => item.id === player.id)?.rank ?? "", nickname(player.id), member(player.id),
        Math.round(player.rating), Math.round(player.rd), player.start, player.matches, player.wins, player.draws, player.losses,
        placed(player) ? "완료" : `${player.matches}/${placementMatches}`, player.clutchWins, player.clutchLosses
      ])];
  } else {
    rows = [["모임 날짜", "순서", "코트", "A팀", "B팀", "스코어", "경기 구분", "보정", "선수", "선수 구분", "팀", "변동", "변동 후", "배치 중", "게스트 포함 경기", "이유"]];
    const ordered = data.matches.filter(match => details.changes.has(match.id)).sort((a, b) =>
      meetingOf.get(a.meeting_id).meeting_date.localeCompare(meetingOf.get(b.meeting_id).meeting_date) || sortMatches(a, b));
    for (const match of ordered) {
      const record = details.changes.get(match.id);
      const ids = [match.a1, match.a2, match.b1, match.b2];
      const withGuest = ids.some(id => member(id) === "게스트") ? "예" : "";
      const kindLabel = { timed: "시간 종료", tiebreak: "타이브레이크", draw: "무승부" }[matchScoreKind(match)] ?? "";
      for (const id of ids) {
        const change = record[id];
        rows.push([
          meetingOf.get(match.meeting_id).meeting_date, match.round, match.court,
          `${nickname(match.a1)}/${nickname(match.a2)}`, `${nickname(match.b1)}/${nickname(match.b2)}`,
          `${match.score_a}:${match.score_b}${Number.isInteger(match.tiebreak_points) ? `(${match.tiebreak_points})` : ""}`, kindLabel,
          change.coefficient.toFixed(2), nickname(id), member(id), [match.a1, match.a2].includes(id) ? "A" : "B",
          Math.round(change.delta), Math.round(change.rating), change.placement ? "예" : "", withGuest, change.reason
        ]);
      }
    }
  }
  const csv = "\ufeff" + rows.map(row => row.map(csvCell).join(",")).join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  link.download = `gentleman-ladder-${kind === "ranking" ? "ranking" : "changes"}-${today()}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

// 페어 성적은 래더 경기만, 보관하지 않은 클럽원끼리만 센다(게스트 제외). 데이터가 바뀔 때만 다시 계산한다.
let pairCache = null;
function clubPairs() {
  if (pairCache?.source !== data) {
    const members = new Set(data.players.filter(player => !player.archived && !isGuest(player)).map(player => player.id));
    pairCache = { source: data, pairs: pairStats(data, id => members.has(id)) };
  }
  return pairCache.pairs;
}

const pairRecord = record => `${record.wins}승 ${record.losses}패${record.draws ? ` ${record.draws}무` : ""}`;

// 두 사람이 자리를 정해 뛴 기록 중 더 많이 뛴 배치를 "포 ○○ · 백 ○○ 4승 1패"로 보여준다.
function pairSideLine(pair) {
  const [deuce, record] = Object.entries(pair.sides).sort(([, a], [, b]) => b.total - a.total)[0] ?? [];
  if (!record) return "";
  const ad = pair.ids.find(id => id !== deuce);
  return `포 ${escapeHtml(nickname(deuce))} · 백 ${escapeHtml(nickname(ad))}일 때 ${pairRecord(record)}`;
}

// 선수 프로필: 포(듀스)·백(애드)에 섰을 때 가장 잘 맞은 파트너. 이긴 경기가 진 경기보다 많을 때만 보인다.
function profilePartners(player) {
  if (isGuest(data.players.find(item => item.id === player))) return "";
  const best = bestPartners(clubPairs(), player);
  const line = (side, label) => best[side]
    ? `<div><dt>${label}</dt><dd><strong>${escapeHtml(nickname(best[side].partner))}</strong> <span class="meta">${pairRecord(best[side])}</span></dd></div>` : "";
  const rows = line("deuce", "내가 포일 때") + line("ad", "내가 백일 때");
  return rows ? `<section class="profile-partners" aria-label="잘 맞는 파트너"><h3>잘 맞는 파트너</h3><dl>${rows}</dl>
    <p class="meta">래더, 자리를 기록한 경기 ${pairMinGames}경기 이상</p></section>` : "";
}

// 선수 프로필: 래더에서 자주 만난 상대. 승패는 보고 있는 선수 기준이라 전적 열 위에 그 이름을 적는다.
function profileRivals(player) {
  // 회원 화면의 일정 데이터에는 보관 여부가 없어, 보관하지 않은 클럽원 목록(tennistown.players)을 읽었으면 그 안의 상대만 남긴다.
  const active = tennistown && new Set(tennistown.players.map(item => item.id));
  const rivals = frequentOpponents(data, player).filter(rival => !active || active.has(rival.id));
  if (!rivals.length) return "";
  return `<section class="profile-rivals" aria-labelledby="profile-rivals-title">
    <div class="profile-rivals-head"><h3 id="profile-rivals-title">자주 만난 상대</h3><span class="meta">${escapeHtml(nickname(player))} 기준 승패</span></div>
    <ul id="profile-rivals-list">${(fullRivals ? rivals : rivals.slice(0, shownRivals)).map(rival =>
      `<li><strong>${escapeHtml(nickname(rival.id))}</strong><span>${pairRecord(rival)}</span></li>`).join("")}</ul>
    ${rivals.length > shownRivals ? `<button type="button" class="secondary" data-profile-rivals aria-controls="profile-rivals-list" aria-expanded="${fullRivals}">${fullRivals ? `${shownRivals}명만 보기` : "모두 보기"}</button>` : ""}
    <p class="meta">래더에서 2경기 이상 만난 클럽원이에요</p></section>`;
}

function pairRanking(limit = 10) {
  const ranked = clubPairs().filter(pair => pair.decided >= pairMinGames)
    .sort((a, b) => b.score - a.score || b.decided - a.decided).slice(0, limit);
  if (!ranked.length) return `<p class="muted">아직 ${pairMinGames}경기 이상 함께 뛴 페어가 없어요.</p>`;
  return `<p class="meta pair-ranking-note">래더에서 ${pairMinGames}경기 이상(무승부 제외) 함께 뛴 클럽원 페어예요. 경기 수가 적은 페어는 승률을 조금 낮춰 줄을 세웠어요.</p>
    <ol class="list pair-ranking">${ranked.map((pair, index) => `<li>
      <span class="pair-rank">${index + 1}</span>
      <div class="pair-main"><strong>${pair.ids.map(id => escapeHtml(nickname(id))).join(" · ")}</strong>
        ${pairSideLine(pair) ? `<span class="meta">${pairSideLine(pair)}</span>` : ""}</div>
      <div class="pair-record"><strong>${pair.rate}%</strong><span class="meta">${pairRecord(pair)}</span></div>
    </li>`).join("")}</ol>`;
}

function ratingTable(ratings, currentPlayer = null) {
  const sideLabels = { ad: "애드", deuce: "듀스" };
  return `<p class="meta rating-list-note">승률은 무승부를 빼고 계산하고, 주 포지션은 애드·듀스 각각 5경기부터 표시합니다.</p>
    <div class="rating-table-wrap"><table class="rating-table" role="table">
      <thead role="rowgroup"><tr role="row">
        <th scope="col" role="columnheader">순위 · 선수</th><th scope="col" role="columnheader">레이팅</th><th scope="col" role="columnheader">래더 전적</th><th scope="col" role="columnheader">애드</th><th scope="col" role="columnheader">듀스</th>
      </tr></thead>
      <tbody role="rowgroup">${ratings.map(player => {
        const rows = playerHistory(data, player.id, "ladder");
        const position = primaryPosition(rows);
        const sides = sideSummary(rows);
        const current = player.id === currentPlayer;
        const name = matchPlayerName(player.id);
        const placement = `배치 ${Math.min(player.matches, placementMatches)}/${placementMatches}`;
        return `<tr role="row"${current ? ' class="rating-current" aria-current="true"' : ""}>
          <th scope="row" role="rowheader"><div class="rating-player">
            <span class="rating-rank${player.rank === 1 ? " rating-rank-first" : ""}">${player.rank ? `${player.rank}<small>위</small>` : '<span aria-label="순위 미집계">—</span>'}</span>
            <span class="rating-player-details"><button type="button" class="profile-name" data-player-profile="${escapeHtml(player.id)}">${name}</button>
            ${sideLabels[position] ? `<small class="side-tag side-${position}">${sideLabels[position]}</small>` : position === "tie" ? '<small class="meta">동률</small>' : ""}</span>
          </div></th>
          <td role="cell" class="rating-score-cell"><strong class="rating-value">${player.matches ? `${Math.round(player.rating).toLocaleString("ko-KR")}<small class="rating-mobile-only">점</small>` : "—"}</strong>
            <small class="meta rating-desktop-only">${placement}</small></td>
          <td role="cell" class="rating-wins-cell"><span class="rating-mobile-only" aria-hidden="true">래더 </span><strong>${player.wins}승 ${player.losses}패</strong>${player.draws ? ` <small class="meta rating-draws">${player.draws}무</small>` : ""}<small class="meta rating-desktop-only">${player.matches}경기</small><span class="rating-mobile-only"> · ${placement}</span>${player.clutchWins + player.clutchLosses ? `<small class="meta rating-clutch">클러치 ${player.clutchWins}승 ${player.clutchLosses}패</small>` : ""}</td>
          ${Object.entries(sides).map(([side, summary]) => `<td role="cell" class="rating-side-cell rating-side-${side}">
            <span class="rating-mobile-only" aria-hidden="true">${sideLabels[side]} </span>${summary.total ?
              `<strong class="rating-side-rate${summary.rate === null ? "" : ` side-tag side-${side}`}">${summary.rate === null ? "무승부만" : `${summary.rate}%`}</strong> <small class="meta rating-side-count">(${summary.total}경기)</small>` : '<span class="meta"><span class="rating-desktop-only">—</span><span class="rating-mobile-only">기록 없음</span></span>'}</td>`).join("")}
        </tr>`;
      }).join("")}</tbody>
    </table></div>`;
}

function adminView() {
  if (!session) return `<section class="panel"><h2>관리자 로그인</h2>
    ${kakaoInApp ? `<div class="login-external">
      <p>카카오톡 안에서는 로그인이 자주 풀려요. 기본 브라우저에서 열면 비밀번호 자동 완성도 쓸 수 있어요.</p>
      <a class="button secondary" href="kakaotalk://web/openExternal?url=${encodeURIComponent(location.href)}">기본 브라우저로 열기</a>
    </div>` : ""}
    <form data-action="login" class="stack">
    <label class="field">이메일<input type="email" name="email" autocomplete="username" required></label>
    <label class="field">비밀번호<input type="password" name="password" autocomplete="current-password" required></label>
    <div class="login-remember"><label class="chip"><input type="checkbox" name="remember">로그인 유지</label>
      <p class="meta">이 기기에서 로그아웃할 때까지 로그인돼요. 내 휴대폰에서만 켜세요.</p></div>
    <button>로그인</button></form></section>`;
  const title = adminMenus.find(([key]) => key === adminMenu)[1];
  const nav = adminMenus.map(([key, label]) => `<button type="button" class="admin-nav-item" data-admin-menu="${key}"${key === adminMenu ? ' aria-current="page"' : ""}>${label}</button>`).join("");
  const content = {
    meeting: adminMeetingView,
    players: playerPanel,
    records: ratingPanel,
    club: clubPanel
  }[adminMenu]();
  return `<div class="admin-shell">
    <nav class="admin-nav" aria-label="관리 메뉴">${nav}</nav>
    <div class="admin-content">
      <div class="admin-head"><h2 id="admin-title" tabindex="-1">${title}</h2>
        <button class="secondary" data-click="logout">로그아웃</button></div>
      ${content}
    </div>
  </div>
  <dialog id="player-profile" class="admin-profile" aria-labelledby="player-profile-title"></dialog>`;
}

function adminMeetingView() {
  const meeting = data.meetings.find(item => item.id === selected);
  if (!meeting || creatingMeeting) return unconfirmedNotice() + meetingPanel();
  const canceled = Boolean(meeting.cancellation_reason);
  const tabs = meetingTabs.map(([key, label]) => `<button type="button" data-meeting-tab="${key}" aria-pressed="${key === meetingTab}">${label}</button>`).join("");
  const canceledNotice = `<p class="muted">취소된 모임입니다. 일정 탭에서 취소 내용을 확인하세요.</p>`;
  const body = {
    schedule: () => `${meeting.closed ? "" : meetingEditForm(meeting)}${meetingManagement(meeting)}${ballUsagePanel(meeting, true)}`,
    roster: () => canceled ? canceledNotice : rosterPanel(meeting) + fixedPairPanel(meeting),
    // 대진이 있으면 당일 확인할 코트별 대진을 먼저, 초안을 만드는 중이면 자동 대진을 먼저 보여준다.
    matches: () => canceled ? canceledNotice
      : byMeeting(meeting.id).length && scheduleDraft?.meetingId !== meeting.id
        ? matchList(meeting, true) + automaticSchedulePanel(meeting) + addMatchPanel(meeting)
        : automaticSchedulePanel(meeting) + addMatchPanel(meeting) + matchList(meeting, true)
  }[meetingTab]();
  const share = shareLabel(meeting);
  const restored = restoredMeeting === meeting.id && !meeting.shared && !canceled;
  return `${unconfirmedNotice()}<section class="panel stack meeting-head">
      <div class="meeting-head-select">${meetingSelector()}
        <button type="button" class="secondary" data-click="new-meeting">새 모임</button></div>
      <div class="row">${meetingSchedule(meeting)}${canceled ? meetingCanceledBadge : meeting.closed ? '<span class="badge">마감됨</span>'
        : `<span class="badge ${meeting.shared ? "live" : ""}">${meeting.shared ? "공개 중" : "공유 전"}</span>`}</div>
      ${canceled ? meetingCancellationNotice(meeting) : ""}
      ${restored ? `<p class="meeting-restored"><strong>회원에게는 아직 안 보여요.</strong> 복구한 모임은 비공개예요. 다시 보이게 하려면 ${share}를 누르세요.</p>` : ""}
      ${share !== "일정 공개" || meeting.closed || restored ? "" : `<p class="meta">대진이 없어도 공개할 수 있어요. 회원에게 ${meeting.roster.length ? `일정과 참가 예정 ${meeting.roster.length}명이` : "일정이"} 보여요</p>`}
      <div class="meeting-actions" role="group" aria-label="모임 관리">
      <button type="button"${meeting.shared ? ' class="secondary"' : ""} data-click="share" data-id="${meeting.id}">${share}</button>
      ${meeting.shared ? `<button type="button" class="secondary" data-click="copy" data-id="${meeting.id}">링크 복사</button>` : ""}
      ${meeting.closed || canceled || !byMeeting(meeting.id).length ? "" : `<button type="button" class="secondary meeting-close" data-click="close" data-id="${meeting.id}">모임 마감</button>`}
      </div>
    </section>
    ${attendanceOnly(meeting) ? attendanceEditor(meeting) : `${planned(meeting) ? attendanceConfirmPanel(meeting) : ""}<div class="meeting-tabs" role="group" aria-label="모임 화면">${tabs}</div>
    <div class="meeting-tab-body stack">${body}</div>`}`;
}

function render() {
  debugLog(`render() scrollY=${Math.round(window.scrollY)} 열린 다이얼로그=${Boolean(root.querySelector("dialog[open]"))}`);
  const playerGroups = new Map([...root.querySelectorAll("[data-player-group]")].map(group => [group.id, group.open]));
  root.removeAttribute("aria-busy");
  root.innerHTML = admin ? adminView() : publicView();
  if (!admin && publicSheet) showPublicSheet();
  if (!admin && roundJump) {
    roundJump = false;
    // 고른 사람이 이 모임 대진에 있으면 내 경기 줄이 화면 밖으로 밀리지 않게 옮기지 않는다.
    if (!myMatches(data, selected, myPlayer())) {
      debugLog(`scrollIntoView(현재 순서) 호출 전 scrollY=${Math.round(window.scrollY)}`);
      root.querySelector(".round-group.is-current")?.scrollIntoView({ block: "start" });
    }
  }
  for (const group of root.querySelectorAll("[data-player-group]")) {
    if (playerGroups.has(group.id)) group.open = playerGroups.get(group.id);
  }
}

async function run(button, action, success) {
  if (busy) return;
  busy = true;
  dataChanges += 1;
  if (button) button.disabled = true;
  message("");
  try {
    await action();
    if (success) message(success);
  } catch (error) {
    message(error.message, true);
  } finally {
    if (button) button.disabled = false;
    busy = false;
  }
}

// 취소하면 DB가 스코어 있는 마지막 순서 뒤의 번호를 빈틈없이 다시 매긴다.
function cancelMatches(button, click, id, round) {
  const findTargets = () => {
    if (click === "cancel-match") {
      const match = data.matches.find(item => item.id === id && !item.canceled && !isScored(item));
      return match && !data.meetings.find(item => item.id === match.meeting_id)?.closed ? [match] : [];
    }
    return cancelTargets(data.meetings.find(item => item.id === id), click === "cancel-round" ? round : null);
  };
  const snapshot = matches => JSON.stringify(matches.map(match =>
    [match.id, match.round, match.court, ...matchPositions.map(([key]) => match[key])]).sort());
  const targets = findTargets();
  const question = {
    "cancel-match": "이 대진을 취소할까요?",
    "cancel-round": `${round}순서의 ${targets.length}경기를 모두 취소할까요?`,
    "cancel-all": `스코어가 없는 ${targets.length}경기를 모두 취소할까요?\n스코어가 입력된 경기는 남습니다.`
  }[click];
  const renumbering = click === "cancel-all" ? "" : "\n빈 순서가 있으면 뒤 순서의 번호가 앞당겨질 수 있습니다.";
  if (!window.confirm(question + renumbering)) return;
  run(button, async () => {
    // 그 사이 번호가 바뀌면 다른 순서를 취소할 수 있어, 최신 대진이 확인한 내용과 같을 때만 진행한다.
    await load();
    if (!targets.length || snapshot(findTargets()) !== snapshot(targets)) {
      throw new Error("대진이 변경되었습니다. 바뀐 대진을 확인하고 다시 시도하세요.");
    }
    const [name, body] = {
      "cancel-match": ["ladder_cancel_match", { p_match: id, p_round: targets[0].round, p_lineup: matchPositions.map(([key]) => targets[0][key]) }],
      "cancel-round": ["ladder_cancel_round", { p_meeting: id, p_round: round }],
      "cancel-all": ["ladder_cancel_all", { p_meeting: id }]
    }[click];
    const result = await api(`/rest/v1/rpc/${name}`, { method: "POST", body });
    selectedRound = null;
    await load();
    message(click === "cancel-all" ? `${Number(result)}경기를 취소했습니다.` : "대진을 취소했습니다.");
  });
}

async function manageMeeting(id, action, reason = null) {
  await api("/rest/v1/rpc/ladder_manage_meeting", {
    method: "POST", body: { p_meeting: id, p_action: action, p_reason: reason }
  });
  if (scheduleDraft?.meetingId === id) scheduleDraft = null;
  selectedRound = null;
  correctionMatchId = undefined;
  await load();
  root.querySelector("#meeting-select")?.focus();
}

function scorePayload(form, participant = false) {
  const scoreA = form.get("a");
  const scoreB = form.get("b");
  if (!scoreA || !scoreB) throw new Error("A팀과 B팀 스코어를 모두 입력하세요.");
  const a = Number(scoreA);
  const b = Number(scoreB);
  const high = Math.max(a, b);
  const low = Math.min(a, b);
  if (high === 7) throw new Error("7:5, 7:6은 6:5로 입력하고 타이브레이크 진 팀 포인트를 적어 주세요.");
  let tiebreak = null;
  if (high === 6 && low === 5) {
    const points = String(form.get("tiebreak") ?? "").trim();
    if (!points) throw new Error("6:5는 타이브레이크 진 팀 포인트를 입력하세요.");
    tiebreak = Number(points);
    if (!Number.isInteger(tiebreak) || tiebreak < 0 || tiebreak > 30) throw new Error("타이브레이크 포인트는 0에서 30 사이로 입력하세요.");
  }
  if (!scoreKind(a, b, tiebreak)) {
    throw new Error("6:0~6:4, 6:5(타이브레이크), 5:5, 양 팀 5게임 이하 스코어만 저장할 수 있어요.");
  }
  return { score_a: a, score_b: b, tiebreak_points: tiebreak };
}

function schedulePayload(form, previous) {
  const courts = formCourts(form, previous);
  const starts_at = form.get("start");
  const ends_at = form.get("end");
  if (!courts.length || courts.length > 8) throw new Error("코트를 1~8개 선택하세요. 다른 코트는 쉼표로 구분해 적어 주세요.");
  if (!starts_at || !ends_at || ends_at <= starts_at) throw new Error("종료 시간은 시작 시간보다 늦어야 합니다.");
  return { starts_at, ends_at, courts };
}

async function saveFixedPairs(meeting, action, first, second) {
  const previous = meeting.fixed_pairs ?? [];
  let pairs = fixedPairs(previous);
  if (action === "add-pair") {
    if (first === second) throw new Error("서로 다른 선수 두 명을 선택하세요.");
    if (previous.includes(first) || previous.includes(second)) throw new Error("이미 고정 페어에 포함된 선수가 있습니다.");
    const conflicting = byMeeting(meeting.id).find(match =>
      !isScored(match) && pairConflict(matchPositions.map(([key]) => match[key]), [[first, second]])
    );
    if (conflicting) {
      throw new Error(`${conflicting.round}순서 · ${conflicting.court} 대진을 먼저 수정하세요. 두 선수가 함께 같은 팀에 있어야 합니다.`);
    }
    pairs.push([first, second]);
  } else {
    pairs = pairs.filter(pair => !pair.includes(first));
  }
  const previousValue = encodeURIComponent(`{${previous.join(",")}}`);
  await update("meetings", meeting.id, { fixed_pairs: pairs.flat() }, "&fixed_pairs=eq." + previousValue);
}

function matchPayload(meeting, match, text, scheduled = byMeeting(meeting.id)) {
  const players = Object.fromEntries(matchPositions.map(([key]) => [key, text(key)]));
  const ids = Object.values(players);
  if (new Set(ids).size < 4 || ids.includes("")) throw new Error("서로 다른 선수 4명을 선택하세요.");
  const court = text("court");
  const round = Number(text("round"));
  if (!Number.isInteger(round) || round < 1 || round > 99) throw new Error("경기 순서를 1부터 99 사이로 입력하세요.");
  if (!meeting.courts.includes(court)) throw new Error(`모임에 등록되지 않은 코트입니다 (${court}).`);
  if (!ids.every(player => meeting.roster.includes(player))) throw new Error("모임 참가 명단에 있는 선수만 선택하세요.");
  const eligible = schedulingRoster(meeting);
  const assignedPlayers = match ? matchPositions.map(([key]) => match[key]) : [];
  if (ids.some(player => !eligible.includes(player) && !assignedPlayers.includes(player))) {
    throw new Error("보관된 선수와 해당 고정 페어는 새로 배정할 수 없습니다. 필요한 경우 선수 기록을 복구하거나 고정 페어를 해제하세요.");
  }
  const sameRound = scheduled.filter(other => other.round === round && (!match || other.id !== match.id));
  if (sameRound.some(other => other.court === court)) {
    throw new Error(`${court} ${round}순서에 이미 대진이 있습니다. 실제 경기 순서와 코트를 확인하세요.`);
  }
  const assigned = new Set(sameRound.flatMap(other => matchPositions.map(([key]) => other[key])));
  const overlapping = ids.filter(player => assigned.has(player));
  if (overlapping.length) {
    throw new Error(`${round}순서의 다른 대진에 이미 배정된 선수가 있습니다 (${overlapping.map(nickname).join(", ")}).`);
  }
  const pair = pairConflict(ids, fixedPairs(meeting.fixed_pairs));
  if (pair) throw new Error(`고정 페어 ${pair.map(nickname).join(" · ")} 두 선수를 같은 팀에 배정하세요.`);
  return { court, round, mode: text("mode"), ...players };
}

function importSchedule(meeting, input) {
  const body = input.trim().replace(/^```(?:tsv|text)?[ \t]*\r?\n/i, "").replace(/\r?\n[ \t]*```$/, "");
  const playerIds = new Map(schedulingRoster(meeting).map(id => [nickname(id), id]));
  const pairs = fixedPairs(meeting.fixed_pairs);
  const scheduled = [...byMeeting(meeting.id)];
  const imported = [];
  for (const [index, line] of body.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    const fields = line.split("\t").map(value => value.trim());
    if (index === 0 && fields.join("\t") === importHeader) continue;
    try {
      if (fields.length !== importColumns.length || fields.includes("")) {
        throw new Error("탭으로 구분한 7개 항목을 모두 입력하세요.");
      }
      const [round, court, ...values] = fields;
      const mode = { 래더: "ladder", 일반: "casual", ladder: "ladder", casual: "casual" };
      const modeLabel = values[4];
      if (!Object.hasOwn(mode, modeLabel)) throw new Error("모드는 래더 또는 일반으로 입력하세요.");
      // AI가 "1순서", "2번째"처럼 써도 숫자로 읽는다.
      const roundNumber = round.match(/^(\d+)\s*(?:순서|번째)?$/)?.[1];
      if (!roundNumber) throw new Error("순서는 1, 2, 3처럼 숫자로 입력하세요.");
      const columns = new Map([["round", roundNumber], ["court", court], ["mode", mode[modeLabel]]]);
      for (const [position, [key]] of matchPositions.entries()) {
        const name = values[position];
        if (!playerIds.has(name)) throw new Error(`참가 명단에 없는 선수입니다 (${name}).`);
        columns.set(key, playerIds.get(name));
      }
      const payload = matchPayload(meeting, null, key => columns.get(key), scheduled);
      const match = applyFixedPairPositions({ meeting_id: meeting.id, ...payload }, pairs);
      imported.push(match);
      scheduled.push(match);
    } catch (error) {
      throw new Error(`대진 ${index + 1}번째 줄 · ${error.message}`);
    }
  }
  if (!imported.length) throw new Error("가져올 경기 대진을 한 줄 이상 붙여넣으세요.");
  return imported.sort(sortMatches);
}

// 자동 대진과 같은 기준(같은 날 파트너 중복 금지 → 접전 → 반복 피하기)을 AI에게 그대로 알려준다.
// 레이팅·주 포지션을 요청문에 넣어 랭킹 CSV를 따로 첨부하지 않아도 되게 한다.
function schedulePrompt(meeting, rounds = 4, conditions = "") {
  const existing = byMeeting(meeting.id).sort(sortMatches).map(match =>
    [match.round, match.court, ...matchPositions.map(([key]) => nickname(match[key])), matchMode(match) === "ladder" ? "래더" : "일반"].join("\t")
  );
  const roster = schedulingRoster(meeting);
  const ratings = new Map(calculateRatings().map(player => [player.id, player]));
  const sideNames = { deuce: "듀스(포)", ad: "애드(백)", tie: "둘 다", "": "미정" };
  const people = roster.map(id => {
    const player = data.players.find(item => item.id === id);
    const rating = ratings.get(id);
    const placing = !rating?.matches || rating.matches < placementMatches;
    return [nickname(id) + (isGuest(player) ? "(게스트)" : ""), Math.round(rating?.rating ?? player?.start_rating ?? 1000) + (placing ? "(배치 중)" : ""),
      sideNames[primaryPosition(playerHistory(data, id, "ladder"))] ?? "미정"].join("\t");
  });
  const pairs = fixedPairs(meeting.fixed_pairs).filter(pair => pair.every(id => roster.includes(id))).map(([deuce, ad]) =>
    `${nickname(deuce)} (${returnSides.deuce}) + ${nickname(ad)} (${returnSides.ad})`);
  const previous = data.meetings.filter(item => item.id !== meeting.id && !item.cancellation_reason && item.meeting_date < meeting.meeting_date && byMeeting(item.id).length)
    .sort((a, b) => b.meeting_date.localeCompare(a.meeting_date))[0];
  const lastPairs = previous ? [...new Set(byMeeting(previous.id).flatMap(match => [[match.a1, match.a2], [match.b1, match.b2]])
    .filter(team => team.every(id => roster.includes(id))).map(team => team.map(nickname).sort().join("+")))] : [];
  const firstRound = nextRound(meeting.id);
  const request = firstRound <= 99
    ? `${firstRound}순서부터 ${Math.min(rounds, 100 - firstRound)}개 순서, 래더`
    : "1~99순서 중 아직 비어 있는 코트에 래더 경기 추가";
  return [
    "아래 자료로 테니스 복식 대진을 짜줘.",
    `기본 요청: ${request}`,
    `사용 가능한 코트: ${meeting.courts.join(", ")}`,
    "",
    "[참가자] 닉네임\t레이팅\t주 포지션",
    ...people,
    "",
    `고정 페어: ${pairs.join(", ") || "없음"}`,
    `직전 모임(${previous?.meeting_date ?? "없음"})에서 같이 뛴 페어: ${lastPairs.join(", ") || "없음"}`,
    conditions.trim() ? `\n[추가 조건] 아래 조건은 다른 기준보다 먼저 지켜줘.\n${conditions.trim()}` : "",
    "",
    "[기준] 위에서부터 우선순위가 높아.",
    "1. 같은 순서에 선수나 코트를 중복 배정하지 않는다. 고정 페어는 함께 쉬거나 같은 팀으로 경기한다.",
    "2. 출전 횟수를 고르게 하고, 같은 사람이 연속으로 오래 쉬지 않게 한다.",
    "3. 오늘 같은 파트너와 두 번 이상 짝이 되지 않게 한다.",
    "4. 접전: 두 팀의 평균 레이팅 차이를 되도록 70점 이내로 맞춘다. 70점 안 조합이 없으면 차이가 가장 작은 조합을 쓴다. 배치 중인 선수의 레이팅은 덜 정확하다.",
    "5. 직전 모임 페어와 오늘 이미 만난 상대는 되도록 피한다.",
    "6. 각 팀의 1번 열에는 듀스(포), 2번 열에는 애드(백) 선수를 넣고, 주 포지션이 있으면 맞춰준다.",
    existing.length ? `\n기존 대진은 유지하고 번호와 배정이 겹치지 않는 추가 경기만 출력해줘.\n${existing.join("\n")}` : "",
    "",
    "[출력] 아래 헤더와 경기별 한 줄을 포함한 TSV 코드 블록 하나로 출력해줘. 열은 실제 탭으로 구분하고, 참가자 닉네임과 코트명을 그대로(게스트 표시 없이) 쓰고, 모드는 래더 또는 일반, 순서 열에는 1, 2, 3처럼 숫자만 써줘.",
    importHeader,
    "코드 블록 아래에는 확인용으로 순서별 쉬는 사람과 경기별 팀 평균 레이팅 차이를 짧게 적어줘."
  ].filter(line => line !== null).join("\n").replace(/\n{3,}/g, "\n\n");
}

function unchangedMatch(match) {
  const fields = ["court", "round", "mode", ...matchPositions.map(([key]) => key)];
  const filter = new URLSearchParams(fields.map(key => [key, "eq." + match[key]]));
  filter.set("canceled", "eq.false");
  return "&" + filter.toString();
}

function unchangedPositions(match) {
  const filter = new URLSearchParams(["a_deuce", "b_deuce"].map(key =>
    [key, match[key] ? "eq." + match[key] : "is.null"]));
  return "&" + filter.toString();
}

function unchangedTennistown(player) {
  const filter = new URLSearchParams({
    tt_started_on: player.tt_started_on ? "eq." + player.tt_started_on : "is.null",
    tt_not_joined: "eq." + Boolean(player.tt_not_joined)
  });
  return "&" + filter.toString();
}

const unchangedResult = result => "&updated_at=eq." + encodeURIComponent(result.updated_at);

// 등급은 limit(tier | months | none)으로 고르고, 합산이면 등급 대신 합산 개월만 저장한다.
// 고른 구분에 맞지 않는 칸은 값이 남아 있어도 비운다.
function tennistownPayload(form) {
  const text = name => String(form.get(name) ?? "").trim();
  const count = (name, error) => {
    const value = Number(text(name));
    if (!Number.isInteger(value) || value < 1) throw new Error(error);
    return value;
  };
  if (!text("final_date")) throw new Error("결승일을 입력하세요.");
  const source = text("source");
  const pairSum = form.has("is_pair_sum");
  const limit = pairSum ? "months" : text("limit");
  return {
    final_date: text("final_date"), title: text("title"), source,
    tier: limit === "tier" ? text("tier") : null,
    career_limit_months: limit === "months" ? count("career_limit_months", "구력 제한은 1개월 이상의 정수로 입력하세요.") : null,
    is_pair_sum: pairSum, result: text("result"),
    draw_size: count("draw_size", "참가 팀 수는 1 이상의 정수로 입력하세요."),
    main_draw_size: source === "national" && text("main_draw_size") ? count("main_draw_size", "본선 드로 수는 1 이상의 정수로 입력하세요.") : null,
    event_type: text("event_type"),
    first_tt_entry: source === "tennistown" && form.has("first_tt_entry"),
    note: text("note")
  };
}

function swapReturnSides(team) {
  const ad = team.querySelector('[data-position-slot="ad"]');
  const deuce = team.querySelector('[data-position-slot="deuce"]');
  const adPlayer = ad.querySelector("[data-position-name]");
  const deucePlayer = deuce.querySelector("[data-position-name]");
  ad.append(deucePlayer);
  deuce.append(adPlayer);
  team.querySelector('input[type="hidden"]').value = adPlayer.dataset.positionName;
}

function returnDropTarget(event) {
  const slot = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-position-slot]");
  return slot && slot !== positionDrag.slot && slot.closest("[data-position-team]") === positionDrag.team ? slot : null;
}

root.addEventListener("pointerdown", event => {
  const player = event.target.closest("[data-position-name]");
  if (!player || event.button !== 0 || positionDrag) return;
  player.setPointerCapture(event.pointerId);
  player.classList.add("dragging");
  positionDrag = {
    player, pointerId: event.pointerId, slot: player.closest("[data-position-slot]"),
    team: player.closest("[data-position-team]"), target: null
  };
});

root.addEventListener("pointermove", event => {
  if (positionDrag?.pointerId !== event.pointerId) return;
  const target = returnDropTarget(event);
  if (target === positionDrag.target) return;
  positionDrag.target?.classList.remove("drop-target");
  target?.classList.add("drop-target");
  positionDrag.target = target;
});

function finishPositionDrag(event) {
  if (positionDrag?.pointerId !== event.pointerId) return;
  const { player, team, target } = positionDrag;
  const swap = event.type === "pointerup" && returnDropTarget(event);
  positionDrag = null;
  player.classList.remove("dragging");
  target?.classList.remove("drop-target");
  if (swap) swapReturnSides(team);
}

root.addEventListener("pointerup", finishPositionDrag);
root.addEventListener("pointercancel", finishPositionDrag);

// 출전 확인의 접힌 칸을 열고 닫은 상태를 기억해, 대회일·등급을 바꿔 결과를 다시 그려도 그대로 둔다(toggle은 거품이 없어 캡처로 받는다).
root.addEventListener("toggle", event => {
  const key = event.target.dataset?.ttFold;
  if (key) tennistownCheck.open[key] = event.target.open;
}, true);

root.addEventListener("change", event => {
  const team = event.target.dataset.pairTeam;
  if (team && event.target.value) {
    const { form, value, selectedOptions } = event.target;
    form.elements.namedItem(team + "1").value = value;
    form.elements.namedItem(team + "2").value = selectedOptions[0].dataset.partner;
    event.target.value = "";
    return;
  }
  if (event.target.name === "kind" && event.target.form?.dataset.action === "player") {
    event.target.form.querySelector("[data-club-role]").hidden = event.target.value === "guest";
    event.target.form.querySelector("[data-guest-start]").hidden = event.target.value !== "guest";
    return;
  }
  if (event.target.matches("[data-tt-date]")) {
    tennistownCheck.date = event.target.value;
    updateTennistownCheck();
    return;
  }
  if (event.target.matches("[data-tt-kind]")) {
    const kind = tournamentKinds[event.target.value] ? event.target.value : tennistownCheck.kind;
    tennistownCheck.kind = kind;
    if (!(tennistownCheck.tier in tournamentKinds[kind].tiers)) tennistownCheck.tier = Object.keys(tournamentKinds[kind].tiers)[0];
    updateTennistownCheck();
    return;
  }
  if (event.target.name === "kind" && event.target.form?.dataset.action === "meeting") {
    const { form, value } = event.target;
    for (const part of form.querySelectorAll("[data-kind-only]")) {
      part.hidden = part.dataset.kindOnly !== value;
      if (part.tagName === "FIELDSET") part.disabled = part.hidden;
    }
    syncNewMeeting(form);
    return;
  }
  if (event.target.name === "court" || event.target.name === "other_court") {
    const { form } = event.target;
    if (form?.querySelector(".court-picker")) {
      syncOtherCourt(form);
      form.querySelector(".court-note").textContent = "";
      if (form.dataset.action === "meeting") {
        form.courtsTouched = true;
        syncCourtCans(form);
      }
      return;
    }
  }
  if (event.target.name === "date" && event.target.form?.dataset.action === "meeting") {
    applyBookedCourts(event.target.form);
    syncNewMeeting(event.target.form);
    return;
  }
  if (event.target.name === "start" && event.target.form?.dataset.action === "meeting") {
    syncNewMeeting(event.target.form);
    return;
  }
  if (event.target.name === "new_ball") {
    const cans = event.target.form.querySelector(".attendance-cans");
    cans.hidden = cans.disabled = !event.target.checked;
    return;
  }
  const tennistownForm = event.target.closest("[data-tt-form]");
  if (tennistownForm) {
    syncTennistownForm(tennistownForm);
    return;
  }
  if (event.target.id !== "meeting-select") return;
  selected = event.target.value;
  selectedRound = null;
  correctionMatchId = undefined;
  render();
});

root.addEventListener("input", event => {
  const field = event.target;
  if (field.matches('[data-action="import-schedule"] [name="conditions"]')) aiConditions = field.value;
  // 다른 코트 이름을 쓰면 새 모임의 캔 수 칸도 같은 이름으로 맞춘다(ball_usage의 키가 courts와 같아야 한다).
  if (field.name === "other_courts" && field.form?.dataset.action === "meeting") {
    field.form.courtsTouched = true;
    field.form.querySelector(".court-note").textContent = "";
    syncCourtCans(field.form);
    return;
  }
  if (field.matches("[data-score-input]")) {
    const form = field.form;
    const value = name => form.elements.namedItem(name).value === "" ? null : Number(form.elements.namedItem(name).value);
    const [a, b] = [value("a"), value("b")];
    const tiebreak = form.querySelector("[data-score-tiebreak]");
    tiebreak.hidden = !(Math.max(a, b) === 6 && Math.min(a, b) === 5);
    if (tiebreak.hidden) tiebreak.querySelector("input").value = "";
    form.querySelector("[data-score-hint]").textContent = scoreHint(a, b);
    return;
  }
  if (field.name !== "schedule" || !scheduleDraft?.importText || field.form?.dataset.id !== scheduleDraft.meetingId) return;
  const save = root.querySelector('[data-action="save-schedule"] button');
  if (save) save.disabled = field.value.trim() !== scheduleDraft.importText;
});

function highlightCorrectionCard(event) {
  if (!admin || !session) return;
  const card = event.target.closest(".match[id^='match-']");
  if (!card) return;
  const matchId = card.id.slice("match-".length);
  if (matchId === correctionMatchId) return;
  root.querySelector(".match.correction-target")?.classList.remove("correction-target");
  correctionMatchId = matchId;
  card.classList.add("correction-target");
}

root.addEventListener("focusin", highlightCorrectionCard);

// 탭을 바꾸면 새 화면을 맨 위에서 보여주고, 초점은 눌렀던 탭에 둔다.
function switchProfileTab(tab) {
  if (tab === profileTab) return;
  profileTab = tab;
  showPlayerProfile();
  const dialog = root.querySelector("#player-profile");
  dialog.scrollTop = 0;
  dialog.querySelector(`[data-profile-tab="${tab}"]`)?.focus({ preventScroll: true });
}

root.addEventListener("keydown", event => {
  const tab = event.target.closest?.("[data-profile-tab]");
  if (!tab || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
  event.preventDefault();
  const keys = [...root.querySelectorAll("[data-profile-tab]")].map(button => button.dataset.profileTab);
  const at = keys.indexOf(tab.dataset.profileTab);
  const next = event.key === "Home" ? 0 : event.key === "End" ? keys.length - 1 : (at + (event.key === "ArrowRight" ? 1 : -1) + keys.length) % keys.length;
  switchProfileTab(keys[next]);
});
// 다이얼로그가 열려 있는 동안 뒤 화면을 고정한다. 터치 기기는 body를 고정(position: fixed)해 아이폰 사파리에서도
// 뒤 화면이 스크롤되지 않게 하고, 닫을 때 스크롤 위치를 되돌린다. 열고 닫는 곳마다 부르지 않고, 다이얼로그의
// open 속성과 화면을 다시 그리는 것(다이얼로그가 사라짐)을 한곳에서 본다.
let scrollLockY = null;
function syncScrollLock() {
  const locked = Boolean(root.querySelector("dialog[open]"));
  if (locked && scrollLockY === null) {
    scrollLockY = window.scrollY;
    document.body.style.setProperty("--scroll-lock-top", `-${scrollLockY}px`);
    document.body.classList.add("scroll-locked");
  } else if (!locked && scrollLockY !== null) {
    const y = scrollLockY;
    scrollLockY = null;
    document.body.classList.remove("scroll-locked");
    document.body.style.removeProperty("--scroll-lock-top");
    window.scrollTo({ top: y, behavior: "instant" });
  }
}
new MutationObserver(syncScrollLock).observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["open"] });

// 운영 화면의 하단 메뉴(760px 이하, 화면 아래에 고정)는 키보드와 겹치므로, 텍스트 입력에 초점이 있는 동안 숨긴다.
// 체크박스·버튼·select는 키보드가 열리지 않으니 제외한다. 칸 사이를 옮길 때 깜빡이지 않도록 초점이 빠진 뒤 잠깐 기다려
// 다른 텍스트 칸으로 갔는지 본다. 안드로이드는 뒤로가기로 키보드만 내려도 초점이 남으므로, 키보드가 줄였던
// 화면(visualViewport)이 원래 크기로 돌아오면 다시 보인다(그 칸을 다시 누르면 다시 숨긴다).
const textInputTypes = new Set(["text", "number", "date", "search", "tel", "email", "url", "password", "time"]);
const isTextField = element => element instanceof HTMLTextAreaElement || (element instanceof HTMLInputElement && textInputTypes.has(element.type));
const phoneAdminNav = () => Boolean(document.querySelector(".admin-nav")) && window.matchMedia("(max-width: 760px)").matches;
let keyboardHideTimer = null, keyboardBaseline = 0, keyboardShrunk = false;
function setKeyboardOpen(open) {
  clearTimeout(keyboardHideTimer);
  document.body.classList.toggle("keyboard-open", open);
  if (open) {
    keyboardBaseline = window.visualViewport?.height ?? window.innerHeight;
    keyboardShrunk = false;
  }
}
root.addEventListener("focusin", event => {
  if (isTextField(event.target) && phoneAdminNav()) setKeyboardOpen(true);
});
root.addEventListener("focusout", () => {
  clearTimeout(keyboardHideTimer);
  keyboardHideTimer = setTimeout(() => {
    if (!isTextField(document.activeElement)) setKeyboardOpen(false);
  }, 150);
});
root.addEventListener("pointerup", event => {
  if (isTextField(event.target) && phoneAdminNav() && !document.body.classList.contains("keyboard-open")) setKeyboardOpen(true);
});
window.visualViewport?.addEventListener("resize", () => {
  if (!document.body.classList.contains("keyboard-open")) return;
  const height = window.visualViewport.height;
  if (height < keyboardBaseline - 120) keyboardShrunk = true;
  else if (keyboardShrunk && height >= keyboardBaseline - 60) setKeyboardOpen(false);
});

root.addEventListener("input", event => {
  if (event.target.matches?.('.court-form input[name="refund_amount"]')) event.target.dataset.touched = "1";
  if (event.target.id === "court-import-text") courtImport = { ...(courtImport ?? { reimburseNew: true }), text: event.target.value };
});
// 예약 폼: 취소 칸은 상태가 예약취소일 때만 보이고, 환불액은 사유·취소일을 바꿀 때 규정대로 다시 채운다(직접 고친 뒤에는 그대로).
root.addEventListener("change", event => {
  if (event.target.matches?.("[data-court-reimburse]")) { courtImport = { ...courtImport, reimburseNew: event.target.checked }; return; }
  const form = event.target.closest?.(".court-form");
  if (!form) return;
  if (event.target.name === "account_id") {
    // 클럽 비용 아님 계정이면 예약번호·금액·신청일·지급일·상태·취소 칸을 숨기고 끈다. 코트는 5번, 시간은 그 달 평소 시간으로 채운다.
    const free = event.target.selectedOptions[0]?.dataset.free === "1";
    for (const part of form.querySelectorAll("[data-money]")) {
      part.hidden = free;
      for (const input of part.querySelectorAll("input, select")) input.disabled = free;
    }
    const { court, starts_at, ends_at, status } = form.elements;
    if (free) {
      if (!court.value) court.value = EXTRA_COURT;
      const { usualStart, usualEnd } = event.target.dataset;
      if (usualStart && usualEnd) { starts_at.value = usualStart; ends_at.value = usualEnd; }
      status.value = "paid";
    }
    form.querySelector(".court-cancel").hidden = free || status.value !== "canceled";
    return;
  }
  const { status, canceled_on, cancel_reason, refund_amount, amount, play_date, applied_on } = form.elements;
  if (event.target === status) {
    form.querySelector(".court-cancel").hidden = status.value !== "canceled";
    if (status.value === "canceled" && !canceled_on.value) canceled_on.value = today();
  }
  if (status.value !== "canceled" || refund_amount.dataset.touched === "1" || event.target === refund_amount) return;
  const refund = canceled_on.value ? refundFor({ amount: Number(amount.value), play_date: play_date.value, canceled_on: canceled_on.value, applied_on: applied_on.value || null, reason: cancel_reason.value }) : null;
  if (refund && Number.isFinite(refund.refund)) refund_amount.value = refund.refund;
  else if (event.target !== status) refund_amount.value = "";
});

root.addEventListener("close", event => {
  if (event.target.id === "public-sheet") {
    publicSheet = null;
    calendarMonth = null;
    resultCard = null;
  }
}, true);

root.addEventListener("submit", event => {
  event.preventDefault();
  const { action, id } = event.target.dataset;
  const form = new FormData(event.target);
  const text = name => String(form.get(name) ?? "").trim();
  const clubRole = () => {
    const role = text("club_role");
    return role && role !== "클럽원" ? role : null;
  };
  const post = (table, body) => rest(table, "", { method: "POST", body, prefer: "return=representation" });
  if (action === "cancel-meeting") {
    run(event.submitter, async () => {
      const reason = text("reason");
      if (!reason) throw new Error("취소 사유를 입력하세요.");
      await manageMeeting(id, "cancel", reason);
    }, "모임을 취소했습니다.");
    return;
  }
  if (!confirmPartnerRemoval(action, form, event.target.dataset) || !confirmAttendance(action, form, id, event.target.dataset.planned)) return;
  run(event.submitter, async () => {
    if (action === "public-positions") {
      const match = data.matches.find(item => item.id === id);
      const meeting = data.meetings.find(item => item.id === selected);
      if (!match || !meeting || !canEnterPosition(match, meeting)) throw new Error("지금은 자리를 저장할 수 없습니다.");
      await api("/rest/v1/rpc/ladder_save_public_positions", {
        method: "POST", auth: false, body: {
          p_match: id, p_lineup: matchPositions.map(([key]) => match[key]),
          p_a_deuce: text("a_deuce"), p_b_deuce: text("b_deuce"),
          p_previous_a_deuce: match.a_deuce ?? null, p_previous_b_deuce: match.b_deuce ?? null
        }
      });
      await load();
      return;
    }
    if (action === "admin-positions") {
      const match = data.matches.find(item => item.id === id && !item.canceled);
      if (!admin || !session || !match) throw new Error("관리자만 자리를 정정할 수 있습니다.");
      await update("matches",id,{a_deuce:text("a_deuce"),b_deuce:text("b_deuce")},unchangedMatch(match) + unchangedPositions(match));
      await load();
      return;
    }
    if (action === "participant-score") {
      const match = data.matches.find(item => item.id === id);
      const meeting = data.meetings.find(item => item.id === selected);
      if (!match || !meeting || !canEnterScore(match, meeting)) {
        throw new Error("이 경기는 지금 점수를 입력할 수 없습니다.");
      }
      const score = scorePayload(form, true);
      await api("/rest/v1/rpc/ladder_submit_public_score", {
        method: "POST", auth: false, body: {
          p_match: id, p_lineup: matchPositions.map(([key]) => match[key]),
          p_score_a: score.score_a, p_score_b: score.score_b, p_tiebreak: score.tiebreak_points
        }
      });
      await load();
      return;
    }
    if (action === "import-schedule") {
      const meeting = data.meetings.find(item => item.id === id);
      const importText = text("schedule");
      const matches = importSchedule(meeting, importText);
      scheduleDraft = { meetingId: id, importText, matches, snapshot: scheduleSnapshot(meeting) };
      render();
      return;
    }
    if (action === "draft-schedule") {
      const meeting = data.meetings.find(item => item.id === id);
      const rounds = Number(text("rounds"));
      const mode = text("mode");
      const style = text("style") === "mix" ? "mix" : "close";
      const matches = generateSchedule(meeting, rounds, mode, style);
      scheduleDraft = { meetingId: id, rounds, mode, style, matches, snapshot: scheduleSnapshot(meeting) };
      render();
      return;
    }
    if (action === "save-schedule") {
      const draft = scheduleDraft;
      if (draft?.meetingId !== id) throw new Error("저장할 대진을 미리 확인해 주세요.");
      await load();
      const meeting = data.meetings.find(item => item.id === id);
      if (!meeting || draft.snapshot !== scheduleSnapshot(meeting)) {
        throw new Error("참가 명단, 모임 또는 대진이 변경되었습니다. 초안을 다시 만들어 주세요.");
      }
      await post("matches", draft.matches);
      scheduleDraft = null;
      await load();
      return;
    }
    if (action === "login") {
      storeSession(await api("/auth/v1/token?grant_type=password", {
        method: "POST", auth: false, body: { email: text("email"), password: form.get("password") }
      }), form.has("remember"));
    }
    if (action === "player") {
      const kind = text("kind");
      const player = { nickname: text("nickname"), kind, note: text("note") };
      const similar = kind === "guest" ? calculateRatings().find(item => item.id === text("similar_member")) : null;
      if (similar?.matches) player.start_rating = Math.round(similar.rating);
      const role = kind === "member" ? clubRole() : null;
      if (role) player.club_role = role;
      const players = await adminRecords("players", "nickname.asc");
      const candidates = players.filter(existing => samePlayerName(existing.nickname, player.nickname) ||
        samePlayerName(existing.identity_name, player.nickname));
      if (candidates.length) {
        registrationReview = {player, candidates};
        render();
        root.querySelector("#player-registration-review-title")?.focus();
        return;
      }
      await post("players", player);
      registrationReview = undefined;
      message("선수를 등록했습니다.");
    }
    if (action === "reuse-player" || action === "distinct-player") {
      if (!registrationReview) throw new Error("선수 등록에서 이름을 다시 확인하세요.");
      const {player, candidates} = registrationReview;
      if (action === "reuse-player") {
        const existing = candidates.find(item => item.id === id);
        if (!existing) throw new Error("확인할 선수 기록이 없습니다.");
        const club_role = player.kind === "member"
          ? player.club_role ?? existing.club_role ?? null : null;
        await update("players", id, {archived: false, kind: player.kind, club_role}, playerStatusFilter(existing));
      } else {
        const nickname = text("display_name");
        if (!nickname || samePlayerName(nickname, player.nickname)) throw new Error("다른 사람은 구분할 수 있는 표시 이름을 입력하세요.");
        await post("players", {...player, nickname, identity_name: player.nickname});
      }
      registrationReview = undefined;
    }
    if (action === "club-role") {
      await update("players", id, { club_role: clubRole() });
    }
    if (action === "ball-purchase" || action === "ball-entry-edit") {
      const count = Number(text("count"));
      const unit = text("unit") === "cans" ? "cans" : "boxes";
      if (unit === "boxes" && (!Number.isInteger(count) || count < 1 || count > 20)) throw new Error("박스는 1에서 20 사이로 입력하세요.");
      if (unit === "cans" && (!Number.isInteger(count) || count < 1 || count > 500)) throw new Error("낱개 구매는 1에서 500캔 사이로 입력하세요.");
      const entry = {
        purchased_on: text("purchased_on"),
        boxes: unit === "boxes" ? count : null,
        cans: unit === "cans" ? count : null,
        note: text("note")
      };
      if (action === "ball-purchase") await post("ball_purchases", entry);
      else await update("ball_purchases", id, entry);
    }
    if (action === "court-booking" || action === "court-booking-edit") {
      const editing = action === "court-booking-edit";
      const before = editing ? ledger?.courtBookings.find(item => item.id === id) : null;
      if (editing && !before) throw new Error("기록이 변경되었습니다. 새로고침하고 다시 시도하세요.");
      const [start, end] = [Number(text("starts_at")), Number(text("ends_at"))];
      if (!(start < end)) throw new Error("끝 시각이 시작보다 늦어야 합니다.");
      const court = Number(text("court"));
      if (!Number.isInteger(court) || court < 1 || court > 20) throw new Error("코트는 1번에서 20번 사이로 입력하세요.");
      // 클럽 비용 아님 계정은 금액·예약번호·신청일·지급일·상태 칸이 꺼져 있어 빈 값으로 들어온다(금액 0, 나머지 비움, 결제완료).
      const amount = Number(text("amount"));
      if (!Number.isInteger(amount) || amount < 0 || amount > 10000000) throw new Error("금액을 확인하세요.");
      const bookingNo = text("booking_no") || null;
      if (bookingNo && ledger.courtBookings.some(item => item.booking_no === bookingNo && item.id !== id)) throw new Error("같은 예약번호가 이미 있습니다.");
      const canceled = text("status") === "canceled";
      const refundText = text("refund_amount");
      if (canceled && !text("canceled_on")) throw new Error("취소일을 입력하세요.");
      const refund = canceled && refundText !== "" ? Number(refundText) : null;
      if (refund !== null && (!Number.isInteger(refund) || refund < 0 || refund > amount)) throw new Error("환불액은 0원에서 예약 금액 사이로 입력하세요.");
      const body = {
        account_id: text("account_id"), booking_no: bookingNo, play_date: text("play_date"),
        starts_at: String(start).padStart(2, "0") + ":00", ends_at: String(end).padStart(2, "0") + ":00",
        court, amount, applied_on: text("applied_on") || null, reimbursed_on: text("reimbursed_on") || null,
        status: canceled ? "canceled" : "paid", note: text("note"),
        canceled_on: canceled ? text("canceled_on") : null, cancel_reason: canceled ? text("cancel_reason") || null : null,
        refund_amount: refund, returned_on: canceled ? text("returned_on") || null : null
      };
      if (editing) await update("court_bookings", id, body, unchangedResult(before));
      else {
        await post("court_bookings", body);
        courtTool = null;
      }
      courtDetail = null;
    }
    if (action === "court-note") {
      const month = event.target.dataset.month;
      const note = text("note");
      if (!/^\d{4}-\d{2}$/.test(month)) throw new Error("월을 확인할 수 없습니다. 새로고침하고 다시 시도하세요.");
      if (note.length > 200) throw new Error("메모는 200자까지 입력할 수 있습니다.");
      if (!note) await rest("court_month_notes", "?month=eq." + month + "-01", { method: "DELETE" });
      else await rest("court_month_notes", "?on_conflict=month", { method: "POST", prefer: "resolution=merge-duplicates,return=representation", body: { month: month + "-01", note } });
      courtNoteEdit = false;
    }
    if (action === "court-account" || action === "court-account-edit") {
      const label = text("label");
      if (!label || label.length > 40) throw new Error("클럽 명칭은 1자에서 40자 사이로 입력하세요.");
      if (ledger.courtAccounts.some(item => item.label.trim() === label && item.id !== id)) throw new Error("같은 클럽 명칭이 이미 있습니다.");
      const holder = text("holder_name");
      if (holder.length > 30) throw new Error("예약자 이름은 30자까지 입력할 수 있습니다.");
      const holderKey = holder.replace(/\s+/g, "");
      if (holderKey && ledger.courtAccounts.some(item => !item.archived && item.id !== id && (item.holder_name ?? "").replace(/\s+/g, "") === holderKey)) throw new Error("같은 예약자 이름이 다른 계정에 있습니다.");
      const clubExpense = !form.has("not_club_expense");
      if (action === "court-account") await post("court_accounts", { label, holder_name: holder, club_expense: clubExpense, sort_order: Math.max(0, ...ledger.courtAccounts.map(item => item.sort_order)) + 1 });
      else await update("court_accounts", id, { label, holder_name: holder, club_expense: clubExpense }, unchangedResult(ledger.courtAccounts.find(item => item.id === id)));
      courtAccountEdit = null;
    }
    if (action === "player-note") {
      await update("players", id, { note: text("note") });
    }
    if (action === "tt-player") {
      const player = data.players.find(item => item.id === id);
      if (!player || isGuest(player)) throw new Error("클럽원의 테니스타운 정보만 저장할 수 있습니다.");
      await update("players", id, {
        tt_started_on: text("tt_started_on") || null, tt_not_joined: form.has("tt_not_joined")
      }, playerStatusFilter(player) + unchangedTennistown(player));
    }
    if (action === "tt-result") {
      const player = data.players.find(item => item.id === event.target.dataset.player);
      if (!player || isGuest(player)) throw new Error("클럽원의 대회 성적만 저장할 수 있습니다.");
      const { entry, players } = tennistownPlan(form, player.id);
      await saveTennistownEntry(null, null, entry, players);
      revealTennistownRecord(player.id, entry.event_type);
    }
    if (action === "tt-result-edit") {
      const result = tennistownRecord(id, event.target.dataset.player);
      if (!result) throw new Error("수정할 대회 성적이 없습니다.");
      const { entry, players } = tennistownPlan(form, result.player_id, result);
      await saveTennistownEntry(result.entry_id, result.updated_at, entry, players);
      revealTennistownRecord(result.player_id, entry.event_type);
    }
    if (action === "meeting") {
      const schedule = schedulePayload(form);
      let extra = { roster: data.players.filter(player => player.kind === "member" && !player.archived).map(player => player.id) };
      if (form.get("kind") === "attendance") {
        // 요청 한 번으로 공개(시작 시간이 됐으면 마감까지)를 끝내 중간 상태를 남기지 않는다. 미래 날짜는 새 공 칸이 꺼져 있어 모두 0캔이다.
        extra = { ...attendancePayload(form, event.target, schedule.courts), shared: true, closed: event.target.dataset.planned !== "true" };
      }
      const [meeting] = await post("meetings", { meeting_date: text("date"), venue: text("venue"), ...schedule, ...extra });
      selected = meeting.id;
      selectedRound = null;
      creatingMeeting = false;
      meetingTab = "roster";
    }
    if (action === "attendance-confirm") {
      const before = data.meetings.find(item => item.id === id);
      const roster = form.getAll("player");
      // 입력을 지우지 않도록 다시 읽기 전에 먼저 알린다.
      if (before?.fixed_pairs?.some(player => !roster.includes(player))) {
        throw new Error("고정 페어에 든 사람을 빼려면 참가 명단 탭에서 고정 페어를 먼저 해제하세요.");
      }
      attendancePayload(form, event.target, before?.courts ?? []);
      await load();
      const meeting = data.meetings.find(item => item.id === id);
      if (meeting && byMeeting(id).length) throw new Error("그 사이 대진이 생겨 출석 확정을 멈췄습니다. 대진을 확인하고 모임 마감을 사용하세요.");
      if (!meeting || !planned(meeting) || !hasStarted(meeting) || String(meeting.courts) !== String(before.courts)) {
        throw new Error("모임이 그 사이 바뀌었습니다. 다시 확인해 주세요.");
      }
      await update("meetings", id, { ...attendancePayload(form, event.target, meeting.courts), closed: true }, "&closed=eq.false");
    }
    if (action === "attendance-edit") {
      const meeting = data.meetings.find(item => item.id === id);
      if (!meeting || !attendanceOnly(meeting)) throw new Error("대진 없이 마감한 모임만 고칠 수 있습니다.");
      await update("meetings", id, attendancePayload(form, event.target, meeting.courts), "&closed=eq.true");
    }
    if (action === "edit-meeting") {
      const meeting = data.meetings.find(item => item.id === id);
      const changes = schedulePayload(form, meeting?.courts);
      // 새 공을 끈 예정 모임에 넣은 코트는 0캔으로 적는다(키가 없으면 재고에서 1캔으로 센다).
      const saved = meeting?.ball_usage ?? {};
      if (meeting && planned(meeting) && Object.keys(saved).length && Object.values(saved).every(count => Number(count) === 0)) {
        changes.ball_usage = { ...saved, ...Object.fromEntries(changes.courts.map(court => [court, 0])) };
      }
      await update("meetings", id, changes);
    }
    if (action === "roster") {
      const roster = form.getAll("player");
      const meeting = data.meetings.find(item => item.id === id);
      if (meeting.fixed_pairs?.some(player => !roster.includes(player))) {
        throw new Error("고정 페어를 해제한 뒤 해당 선수를 참가 명단에서 빼세요.");
      }
      if (byMeeting(id).some(g => [g.a1, g.a2, g.b1, g.b2].some(player => !roster.includes(player)))) {
        throw new Error("이미 대진에 들어간 선수는 해당 대진을 먼저 취소해야 명단에서 뺄 수 있습니다.");
      }
      await update("meetings", id, { roster });
    }
    if (action === "add-pair" || action === "remove-pair") {
      const meeting = data.meetings.find(item => item.id === id);
      await saveFixedPairs(meeting, action, text("first"), text("second"));
    }
    if (action === "match" || action === "edit-match") {
      const match = action === "edit-match" ? data.matches.find(item => item.id === id) : null;
      const meeting = data.meetings.find(item => item.id === (match?.meeting_id ?? id));
      const payload = matchPayload(meeting, match, text);
      const positions = { a_deuce: payload.a1, b_deuce: payload.b1 };
      if (match) await update("matches", id, { ...payload, ...positions }, unchangedMatch(match) + unchangedPositions(match));
      else await post("matches", { meeting_id: id, ...payload, ...positions });
    }
    if (action === "score") {
      const match = data.matches.find(item => item.id === id);
      await update("matches", id, scorePayload(form), unchangedMatch(match));
    }
    await load();
  }, ["login", "player", "draft-schedule", "import-schedule"].includes(action) ? "" : action === "ball-purchase" ? "재고를 기록했습니다." : action === "ball-entry-edit" ? "재고 기록을 수정했습니다." : action === "court-booking" ? "예약을 추가했습니다." : action === "court-booking-edit" ? "예약을 수정했습니다." : action === "court-account" ? "계정을 추가했습니다." : action === "court-account-edit" ? "계정을 저장했습니다." : action === "court-note" ? "메모를 저장했습니다." : action === "tt-result" ? "대회 성적을 추가했습니다." : action === "tt-result-edit" ? "대회 성적을 수정했습니다." : "저장했습니다.");
});

function goAdminMenu(key) {
  adminMenu = key;
  creatingMeeting = false;
  render();
  window.scrollTo({ top: 0 });
  root.querySelector("#admin-title")?.focus({ preventScroll: true });
}

// 휴대폰 하단 고정 메뉴(.admin-nav): 아이폰은 탭하는 사이 손가락이 몇 px 밀리면 스크롤로 보고 click을 보내지 않거나 늦게 보낸다.
// 같은 메뉴 버튼 위에서 눌렀다 떼면(터치만) 움직임이 있어도 pointerup에서 바로 이동하고, 뒤따르는 click은 한 번만 무시한다.
// 마우스·키보드는 기존대로 click으로 처리한다.
let navDown = null, navClickSkip = false, navSkipTimer = null;
root.addEventListener("pointerdown", event => {
  navClickSkip = false;
  clearTimeout(navSkipTimer);
  const item = event.pointerType === "touch" ? event.target.closest?.(".admin-nav-item") : null;
  navDown = item ? { item, id: event.pointerId } : null;
});
root.addEventListener("pointerup", event => {
  const down = navDown;
  navDown = null;
  if (!down || event.pointerType !== "touch" || event.pointerId !== down.id) return;
  // 터치는 처음 누른 요소가 포인터를 계속 잡으므로(event.target이 그대로) 손가락이 실제로 놓인 자리의 요소로 본다.
  const item = document.elementFromPoint(event.clientX, event.clientY)?.closest(".admin-nav-item");
  if (!item || item !== down.item || !item.isConnected) return;
  navClickSkip = true;
  navSkipTimer = setTimeout(() => { navClickSkip = false; }, 1000);
  goAdminMenu(item.dataset.adminMenu);
});
root.addEventListener("pointercancel", () => { navDown = null; });

root.addEventListener("click", event => {
  highlightCorrectionCard(event);
  const roundButton = event.target.closest("[data-match-round]");
  if (roundButton) {
    const list = roundButton.closest("#match-list");
    selectedRound = roundButton.dataset.matchRound === "" ? null : Number(roundButton.dataset.matchRound);
    for (const button of list.querySelectorAll("[data-match-round]")) {
      button.setAttribute("aria-pressed", String(button === roundButton));
    }
    for (const group of list.querySelectorAll("[data-round-group]")) {
      group.hidden = selectedRound !== null && Number(group.dataset.roundGroup) !== selectedRound;
    }
    return;
  }
  const jumpButton = event.target.closest("[data-my-jump]");
  if (jumpButton) {
    const card = document.getElementById("match-" + jumpButton.dataset.myJump);
    if (!card) return;
    if (card.closest("[data-round-group]").hidden) root.querySelector('[data-match-round=""]').click();
    card.dataset.jumped = "";
    card.scrollIntoView({ block: "center" });
    card.focus({ preventScroll: true });
    return;
  }
  const pickButton = event.target.closest("[data-my-pick]");
  if (pickButton) {
    setMyPlayer(pickButton.dataset.myPick);
    root.querySelector("#public-sheet")?.close();
    publicSheet = null;
    render();
    root.querySelector("#my-next")?.focus();
    return;
  }
  const typeFilter = event.target.closest("[data-tt-type-filter]");
  if (typeFilter) {
    const section = typeFilter.closest("section"), choice = typeFilter.dataset.ttTypeFilter;
    tennistownTypeChoice.set(typeFilter.closest("[data-tt-type-key]").dataset.ttTypeKey, choice);
    for (const button of section.querySelectorAll("[data-tt-type-filter]")) button.setAttribute("aria-pressed", String(button === typeFilter));
    let shown = 0;
    for (const row of section.querySelectorAll("li[data-tt-type]")) {
      row.hidden = !tennistownTypeShows(row.dataset.ttType, choice);
      if (!row.hidden) shown += 1;
    }
    const empty = section.querySelector(".tt-type-empty");
    empty.textContent = `${tennistownTypeLabels[choice]} 기록이 없습니다.`;
    empty.hidden = shown > 0;
    return;
  }
  const tierButton = event.target.closest("[data-tt-tier]");
  if (tierButton) {
    tennistownCheck.tier = tierButton.dataset.ttTier;
    updateTennistownCheck();
    root.querySelector(`[data-tt-tier="${tennistownCheck.tier}"]`)?.focus({ preventScroll: true });
    return;
  }
  const viewButton = event.target.closest("[data-tt-view]");
  if (viewButton) {
    tennistownCheck.view = viewButton.dataset.ttView;
    updateTennistownCheck();
    root.querySelector(`[data-tt-view="${tennistownCheck.view}"]`)?.focus({ preventScroll: true });
    return;
  }
  if (event.target.closest("[data-result-share]")) {
    shareResultCard();
    return;
  }
  const sheetButton = event.target.closest("[data-public-sheet], [data-sheet-close], [data-calendar-month], [data-calendar-pick], [data-meeting-step]");
  if (sheetButton) {
    const { publicSheet: sheet, calendarMonth: month, calendarPick: pick, meetingStep: step } = sheetButton.dataset;
    if (sheetButton.hasAttribute("data-sheet-close")) {
      root.querySelector("#public-sheet")?.close();
      return;
    }
    if (pick || step) {
      selected = pick || step;
      selectedRound = null;
      publicSheet = null;
      calendarMonth = null;
      root.querySelector("#public-sheet")?.close();
      roundJump = true;
      render();
      root.querySelector(".meeting-date")?.focus({ preventScroll: true });
      return;
    }
    if (month) calendarMonth = month;
    if (sheet) {
      publicSheet = sheet;
      calendarMonth = null;
      // 출전 확인은 열 때마다 오늘 대회일, 화이트부터 보여준다.
      if (sheet === "tennistown") tennistownCheck = freshTennistownCheck();
    }
    showPublicSheet();
    root.querySelector("#public-sheet-title")?.focus({ preventScroll: true });
    return;
  }
  const menuButton = event.target.closest("[data-admin-menu]");
  if (menuButton) {
    // 터치로 이미 pointerup에서 이동했다면 뒤따라 오는 click은 한 번만 무시한다(두 번 처리 방지).
    if (navClickSkip) { navClickSkip = false; return; }
    goAdminMenu(menuButton.dataset.adminMenu);
    return;
  }
  const tabButton = event.target.closest("[data-meeting-tab]");
  if (tabButton) {
    meetingTab = tabButton.dataset.meetingTab;
    render();
    root.querySelector(`[data-meeting-tab="${meetingTab}"]`)?.focus();
    return;
  }
  const clubTabButton = event.target.closest("[data-club-tab]");
  if (clubTabButton) {
    clubTab = clubTabButton.dataset.clubTab;
    render();
    root.querySelector(`[data-club-tab="${clubTab}"]`)?.focus();
    return;
  }
  const guestButton = event.target.closest("[data-rating-guests]");
  if (guestButton) {
    const mode = guestButton.dataset.ratingGuests;
    showRatingGuests = mode === "include";
    renderRanking();
    [...root.querySelectorAll(`[data-rating-guests="${mode}"]`)].find(button => button.offsetParent)?.focus({ preventScroll: true });
    return;
  }
  const boardButton = event.target.closest("[data-profile-ranking-board], [data-rating-board]");
  if (boardButton) {
    const dialog = boardButton.closest("#player-profile");
    if (dialog) {
      rankingBoard = boardButton.dataset.profileRankingBoard;
      showPublicRanking(dialog);
      dialog.querySelector(`[data-profile-ranking-board="${rankingBoard}"]`)?.focus({preventScroll:true});
    } else {
      adminRankingBoard = boardButton.dataset.ratingBoard;
      renderRanking();
      root.querySelector(`[data-rating-board="${adminRankingBoard}"]`)?.focus({ preventScroll: true });
    }
    return;
  }
  const csvButton = event.target.closest("[data-csv]");
  if (csvButton) {
    downloadCsv(csvButton.dataset.csv);
    return;
  }
  const periodButton = event.target.closest("[data-ranking-year], [data-ranking-quarter]");
  if (periodButton) {
    const { rankingYear: year, rankingQuarter: quarter } = periodButton.dataset;
    // 다른 해를 고르면 연간부터 본다.
    if (year && year !== rankingYear) { rankingYear = year; rankingQuarter = 0; }
    if (quarter) rankingQuarter = Number(quarter);
    const dialog = periodButton.closest("#player-profile");
    if (dialog) showPublicRanking(dialog, "wins");
    else renderRanking();
    (dialog ?? root).querySelector(year ? `[data-ranking-year="${year}"]` : `[data-ranking-quarter="${quarter}"]`)?.focus({ preventScroll: true });
    return;
  }
  const sortButton = event.target.closest("[data-rating-sort]");
  if (sortButton) {
    ratingSort = sortButton.dataset.ratingSort;
    renderRanking();
    root.querySelector(`[data-rating-sort="${ratingSort}"]`)?.focus({ preventScroll: true });
    return;
  }
  const rankingButton = event.target.closest("[data-profile-ranking], [data-profile-back], [data-profile-ranking-sort]");
  if (rankingButton) {
    const dialog = root.querySelector("#player-profile");
    if (rankingButton.hasAttribute("data-profile-back")) {
      showPlayerProfile();
      dialog.querySelector("[data-profile-ranking]").focus({preventScroll:true});
      dialog.scrollTop = profileScrollTop;
    } else if (rankingButton.hasAttribute("data-profile-ranking")) {
      // 상단 `랭킹` 버튼으로 바로 열면 돌아갈 프로필이 없다.
      if (!dialog.open) profilePlayer = undefined;
      profileScrollTop = dialog.scrollTop;
      // 새로 열면 레이팅순·전체부터, 프로필에서 돌아오면 다승순과 고른 해를 유지한다.
      if (!dialog.open) { rankingYear = "all"; rankingQuarter = 0; }
      showPublicRanking(dialog, dialog.open && publicRankingSort === "wins" ? "wins" : "rating");
      if (!dialog.open) dialog.showModal();
      dialog.scrollTop = 0;
      dialog.querySelector("#player-profile-title").focus({preventScroll:true});
    } else {
      const sort = rankingButton.dataset.profileRankingSort;
      showPublicRanking(dialog, sort);
      dialog.querySelector(`[data-profile-ranking-sort="${sort}"]`)?.focus({preventScroll:true});
    }
    return;
  }
  const profileTabButton = event.target.closest("[data-profile-tab]");
  if (profileTabButton) {
    switchProfileTab(profileTabButton.dataset.profileTab);
    return;
  }
  const profileButton = event.target.closest("[data-player-profile], [data-profile-close], [data-profile-filter], [data-profile-full], [data-profile-rivals], [data-profile-jump]");
  if (profileButton) {
    if (profileButton.dataset.profileJump) {
      const match = data.matches.find(item => item.id === profileButton.dataset.profileJump);
      if (!admin || !match) return;
      root.querySelector("#player-profile").close();
      selected = match.meeting_id;
      selectedRound = match.round;
      adminMenu = "meeting";
      meetingTab = "matches";
      creatingMeeting = false;
      correctionMatchId = match.id;
      render();
      const card = document.getElementById("match-" + match.id);
      card?.scrollIntoView({block:"center"});
      card?.focus({preventScroll:true});
      return;
    }
    if (profileButton.hasAttribute("data-profile-close")) {
      root.querySelector("#player-profile").close();
      return;
    }
    if (profileButton.dataset.playerProfile) {
      profilePlayer = profileButton.dataset.playerProfile;
      profileTab = "match";
      for (const key of tennistownTypeChoice.keys()) if (key.startsWith("profile:")) tennistownTypeChoice.delete(key);
      profileFilter = "all";
      fullProfile = false;
      fullRivals = false;
    }
    if (profileButton.dataset.profileFilter) profileFilter = profileButton.dataset.profileFilter;
    const toggleHistory = profileButton.hasAttribute("data-profile-full");
    if (toggleHistory) fullProfile = !fullProfile;
    const toggleRivals = profileButton.hasAttribute("data-profile-rivals");
    if (toggleRivals) fullRivals = !fullRivals;
    const fromRanking = profileButton.dataset.playerProfile && profileButton.closest("#player-profile");
    // 아이폰은 눌러도 버튼에 초점이 가지 않는다. 프로필을 닫으면 누른 이름으로 돌아오도록 먼저 둔다.
    if (profileButton.closest("#public-sheet")) profileButton.focus({ preventScroll: true });
    showPlayerProfile();
    // 랭킹 표에서 고른 선수는 이미 열린 다이얼로그 안에서 바뀌므로, 새로 연 것처럼 맨 위와 이름에서 시작한다.
    if (fromRanking) {
      fromRanking.scrollTop = 0;
      fromRanking.querySelector("#player-profile-title").focus({ preventScroll: true });
    }
    if (profileButton.dataset.profileFilter) root.querySelector(`[data-profile-filter="${profileFilter}"]`)?.focus();
    if (toggleRivals) root.querySelector("[data-profile-rivals]")?.focus({ preventScroll: true });
    if (toggleHistory) root.querySelector(fullProfile ? "[data-profile-more]" : "[data-profile-full]")?.focus();
    return;
  }
  const swapButton = event.target.closest("[data-swap-side]");
  if (swapButton) {
    swapReturnSides(swapButton.closest("[data-position-team]"));
    return;
  }
  const button = event.target.closest("[data-click]");
  if (!button) return;
  const { click, id } = button.dataset;
  const meeting = data.meetings.find(item => item.id === id);

  if (click === "ball-add") {
    const court = button.dataset.court;
    if (!meeting || !window.confirm(`${court}에 새 공 1캔을 추가할까요?`)) return;
    run(button, async () => {
      await api("/rest/v1/rpc/ladder_add_public_ball", { method: "POST", body: { p_meeting: id, p_court: court }, auth: false });
      await load();
    }, `${court}에 1캔을 추가했습니다.`);
    return;
  }

  if (click === "ball-adjust") {
    const court = button.dataset.court;
    if (!admin || !meeting || meeting.closed) return;
    const next = Math.max(0, courtBallCount(meeting, court) + Number(button.dataset.delta));
    run(button, async () => {
      await update("meetings", id, { ball_usage: { ...meetingBallUsage(meeting), [court]: next } }, "&closed=eq.false");
      await load();
    }, `${court} 캔볼을 ${next}캔으로 바꿨습니다.`);
    return;
  }

  // 판 칸·할 일 → 판 아래 패널. 다시 그린 뒤에도 판의 가로 스크롤과 누른 버튼의 초점을 유지한다.
  if (["court-cell", "court-empty", "court-todo-open", "court-add-here", "court-detail-close"].includes(click)) {
    const same = detail => courtDetail && Object.keys(detail).every(key => courtDetail[key] === detail[key]);
    const { date, court } = button.dataset;
    const next = click === "court-cell" ? { type: "booking", id }
      : click === "court-todo-open" ? { type: "booking", id }
      : click === "court-empty" ? { type: "empty", date, court: Number(court) }
      : click === "court-add-here" ? { type: "add", date, court: Number(court) } : null;
    const toggles = click === "court-cell" || click === "court-empty";
    const left = root.querySelector(".cb-scroll")?.scrollLeft ?? 0;
    const trigger = courtDetail && click === "court-detail-close" ? root.querySelector('[aria-expanded="true"][aria-controls="court-detail"]') : null;
    courtDetail = next && !(toggles && same(next)) ? next : null;
    if (courtDetail?.type === "add" && courtTool === "add") courtTool = null;
    render();
    const scroller = root.querySelector(".cb-scroll");
    if (scroller) scroller.scrollLeft = left;
    const focusTarget = click === "court-detail-close" ? (trigger && root.querySelector(`[data-click="${trigger.dataset.click}"]${trigger.dataset.id ? `[data-id="${trigger.dataset.id}"]` : `[data-date="${trigger.dataset.date}"][data-court="${trigger.dataset.court}"]`}`))
      : click === "court-add-here" ? root.querySelector("#court-add-cell select")
      : root.querySelector(`[data-click="${click}"]${id ? `[data-id="${id}"]` : `[data-date="${date}"][data-court="${court}"]`}`);
    focusTarget?.focus({ preventScroll: true });
    const panel = courtDetail && root.querySelector("#court-detail");
    if (panel) {
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      // 화면보다 큰 폼은 위쪽에 맞추고, 작은 메뉴는 보일 만큼만 움직인다.
      panel.scrollIntoView({ block: panel.getBoundingClientRect().height > window.innerHeight * 0.85 ? "start" : "nearest", behavior: reduced ? "instant" : "smooth" });
    }
    return;
  }

  if (click === "court-free") {
    const account = courtFreeAccount();
    if (!admin || !account) return;
    run(button, async () => {
      const usual = usualTime(courtMonthBookings(button.dataset.date.slice(0, 7)));
      await rest("court_bookings", "", { method: "POST", prefer: "return=representation",
        body: freeBookingPayload({ account_id: account.id, play_date: button.dataset.date, court: Number(button.dataset.court), usual }) });
      courtDetail = null;
      await load();
    }, `${shortDay(button.dataset.date)} ${button.dataset.court}번 코트를 ${account.label} 칸으로 표시했습니다.`);
    return;
  }

  if (click === "court-note-edit") {
    courtNoteEdit = button.dataset.edit === "1";
    render();
    root.querySelector(courtNoteEdit ? ".cb-note-form textarea" : '[data-click="court-note-edit"]')?.focus();
    return;
  }

  if (click === "court-month") {
    const [year, month] = courtMonth.split("-").map(Number);
    const next = new Date(Date.UTC(year, month - 1 + Number(button.dataset.delta), 1)).toISOString().slice(0, 7);
    courtMonth = next;
    courtDetail = null;
    courtNoteEdit = false;
    render();
    root.querySelector(`[data-click="court-month"][data-delta="${button.dataset.delta}"]`)?.focus();
    return;
  }

  if (click === "court-tool") {
    courtTool = courtTool === button.dataset.tool ? null : button.dataset.tool;
    if (courtTool === "add" && courtDetail?.type === "add") courtDetail = null;
    render();
    root.querySelector(`[data-click="court-tool"][data-tool="${button.dataset.tool}"]`)?.focus();
    return;
  }

  if (click === "court-copy-prompt") {
    run(button, async () => {
      const prompt = bookingPrompt(ledger.courtAccounts);
      try {
        await navigator.clipboard.writeText(prompt);
      } catch {
        window.prompt("AI 요청문을 복사하세요.", prompt);
      }
    }, "AI 요청문을 준비했습니다.");
    return;
  }

  if (click === "court-preview") {
    const text = root.querySelector("#court-import-text")?.value ?? "";
    const { rows, errors } = parseBookingTable(text, ledger.courtAccounts);
    courtImport = { text, reimburseNew: courtImport?.reimburseNew ?? true, preview: { errors, diff: diffBookings(rows, ledger.courtBookings) } };
    if (!text.trim()) message("붙여넣은 내용이 없습니다.", true);
    render();
    root.querySelector("#court-import-text")?.focus();
    return;
  }

  if (click === "court-import-save") {
    const preview = courtImport?.preview;
    if (!admin || !preview) return;
    run(button, async () => {
      const { inserts, updates } = importPayload(preview.diff, { today: today(), reimburseNew: courtImport.reimburseNew, accounts: ledger.courtAccounts });
      const keys = [...new Set(inserts.flatMap(Object.keys))];
      try {
        if (inserts.length) await rest("court_bookings", "", { method: "POST", body: inserts.map(row => Object.fromEntries(keys.map(key => [key, row[key] ?? null]))), prefer: "return=minimal" });
        for (const { id: bookingId, body, updated_at } of updates) await update("court_bookings", bookingId, body, "&updated_at=eq." + encodeURIComponent(updated_at));
      } catch (error) {
        courtImport = { ...courtImport, preview: null };
        await load().catch(() => {});
        throw new Error(`${error.message} 일부만 저장됐을 수 있으니 목록을 확인하고 미리보기부터 다시 하세요.`);
      }
      courtImport = null;
      courtTool = null;
      await load();
    }, `예약 ${preview.diff.added.length + preview.diff.changed.length}건을 저장했습니다.`);
    return;
  }

  if (click === "court-mark") {
    event.preventDefault(); // 줄(summary) 안의 버튼이라 줄이 접히고 펼쳐지지 않게 한다.
    const booking = ledger?.courtBookings.find(item => item.id === id);
    const field = button.dataset.field;
    if (!admin || !booking || !["reimbursed_on", "returned_on"].includes(field)) return;
    run(button, async () => {
      await update("court_bookings", id, { [field]: today() }, unchangedResult(booking));
      await load();
    }, field === "returned_on" ? "반환받은 것으로 기록했습니다." : "예약자에게 보낸 것으로 기록했습니다.");
    return;
  }

  if (click === "delete-court-booking") {
    const booking = ledger?.courtBookings.find(item => item.id === id);
    if (!admin || !booking || !window.confirm(`${booking.play_date} ${courtTime(booking)} ${booking.court}번 코트 예약 기록을 삭제할까요? 잘못 넣은 기록을 지울 때만 쓰세요.`)) return;
    run(button, async () => {
      await remove("court_bookings", id, unchangedResult(booking));
      courtDetail = null;
      await load();
    }, "예약 기록을 삭제했습니다.");
    return;
  }

  if (click === "court-account-edit") {
    const before = courtAccountEdit;
    courtAccountEdit = button.dataset.target || null;
    render();
    // 취소하면 그 폼을 열었던 버튼으로 초점을 옮긴다.
    if (!courtAccountEdit) {
      [...root.querySelectorAll('[data-click="court-account-edit"]')].find(item => item.dataset.target === before)?.focus();
      return;
    }
    // 열면 첫 칸으로. 터치 기기는 칸에 초점을 주면 바로 올라온 키보드(아이폰은 그 위 막대까지)가 칸을 가리므로
    // 폼 자체에 초점을 두고 화면 위쪽으로 올린다. 키보드는 칸을 직접 누를 때 나온다.
    const panel = root.querySelector(".court-account-form");
    if (window.matchMedia?.("(pointer: coarse)").matches) {
      panel?.focus({ preventScroll: true });
      panel?.scrollIntoView({ block: "start" });
    } else panel?.elements.label.focus();
    return;
  }

  if (click === "court-account-archive") {
    const account = ledger?.courtAccounts.find(item => item.id === id);
    if (!admin || !account) return;
    run(button, async () => {
      await update("court_accounts", id, { archived: !account.archived }, unchangedResult(account));
      courtAccountEdit = null;
      await load();
    }, account.archived ? "계정을 복구했습니다." : "계정을 보관했습니다.");
    return;
  }

  if (click === "delete-ball-purchase") {
    const purchase = balls?.purchases.find(item => item.id === id);
    if (!admin || !purchase || !window.confirm(`${purchase.purchased_on} ${entryAmount(purchase)} 기록을 삭제할까요? 재고에서도 빠집니다.`)) return;
    run(button, async () => {
      await rest("ball_purchases", "?id=eq." + encodeURIComponent(id), { method: "DELETE" });
      await load();
    }, "재고 기록을 삭제했습니다.");
    return;
  }

  if (click === "delete-tt-result") {
    const result = tennistownRecord(id, button.dataset.player);
    if (!admin || !result || !window.confirm(`${nickname(result.player_id)} · ${result.final_date} ${result.title || "대회명 없음"} 대회 성적을 삭제할까요?${result.partner?.player_id ? `\n파트너 ${result.partner.nickname}님과 두 사람 기록에서 모두 지워집니다.` : ""}`)) return;
    run(button, async () => {
      await remove("tt_entries", result.entry_id, unchangedResult(result));
      await load();
    }, "대회 성적을 삭제했습니다.");
    return;
  }

  if (click === "new-meeting" || click === "cancel-new-meeting") {
    creatingMeeting = click === "new-meeting";
    render();
    root.querySelector(creatingMeeting ? '#new-meeting [name="date"]' : "#meeting-select")?.focus();
    return;
  }
  if (click === "cancel-player-review") {
    registrationReview = undefined;
    render();
    root.querySelector('[data-action="player"] [name="nickname"]')?.focus();
    return;
  }

  if (click === "archive-player" || click === "change-player-kind") {
    const player = data.players.find(item => item.id === id);
    if (!admin || !player || player.archived) return;
    const archiving = click === "archive-player";
    const kind = player.kind === "member" ? "guest" : "member";
    const label = kind === "member" ? "클럽원" : "게스트";
    if (!window.confirm(archiving
      ? `${player.nickname} 선수를 보관할까요? 이미 등록된 대진과 경기 기록은 보존됩니다.`
      : `${player.nickname} 선수를 ${label}(으)로 전환할까요? 기존 경기 기록을 이어서 사용합니다.`)) return;
    const clearNote = !archiving && Boolean(player.note)
      && window.confirm(`관리자 메모 "${player.note}"도 삭제할까요?\n취소를 누르면 메모를 그대로 둡니다.`);
    const body = archiving ? {archived: true} : {kind, club_role: null, ...(clearNote ? {note: ""} : {})};
    run(button, async () => {
      await update("players", id, body, playerStatusFilter(player));
      registrationReview = undefined;
      await load();
    }, archiving ? "선수를 보관했습니다." : `${label}(으)로 전환했습니다.`);
    return;
  }

  if (click === "refresh-ratings") {
    run(button, load, "경기 기록을 업데이트했습니다.");
    return;
  }
  if (click === "copy-schedule-prompt") {
    run(button, async () => {
      const rounds = root.querySelector('[data-action="draft-schedule"] [name="rounds"]');
      aiConditions = root.querySelector('[data-action="import-schedule"] [name="conditions"]')?.value ?? "";
      const prompt = schedulePrompt(meeting, Number(rounds?.value) || 4, aiConditions);
      try {
        await navigator.clipboard.writeText(prompt);
      } catch {
        window.prompt("AI 요청문을 복사하세요.", prompt);
      }
    }, "AI 요청문을 준비했습니다.");
    return;
  }
  if (click === "copy") {
    const url = new URL("./", location.href);
    url.searchParams.set("meeting", id);
    run(button, async () => {
      if (navigator.clipboard) await navigator.clipboard.writeText(url.href);
      else window.prompt("조회 링크를 복사하세요.", url.href);
    }, "조회 링크를 준비했습니다.");
    return;
  }
  if (click === "restore-meeting") {
    run(button, () => {
      restoredMeeting = id;
      return manageMeeting(id, "restore");
    }, "모임을 비공개 상태로 복구했습니다.");
    return;
  }
  if (click === "delete-meeting") {
    if (!meeting || !window.confirm(`${meeting.meeting_date} · ${meeting.venue} 모임을 영구 삭제할까요? 저장된 대진도 함께 삭제되며 복구할 수 없습니다.`)) return;
    run(button, () => manageMeeting(id, "delete"), "모임을 삭제했습니다.");
    return;
  }
  if (click === "goto-meeting") {
    selected = id;
    selectedRound = null;
    correctionMatchId = undefined;
    creatingMeeting = false;
    render();
    root.querySelector("#meeting-select")?.focus();
    return;
  }
  if (click === "unconfirm-attendance") {
    if (!meeting || !attendanceOnly(meeting)) return;
    if (!meeting.shared) { message(`비공개 모임은 먼저 ${shareLabel(meeting)}를 눌러 주세요.`, true); return; }
    if (!window.confirm(`${meetingDateText(meeting)} 출석 확정을 취소할까요? 출석 집계에서 빠지고, 다시 확정해야 합니다.`)) return;
    run(button, async () => {
      try {
        await update("meetings", id, { closed: false }, "&closed=eq.true");
      } catch (error) {
        await load();
        throw error;
      }
      meetingTab = "schedule";
      await load();
    }, "출석 확정을 취소했습니다.");
    return;
  }
  if (click === "delete-attendance") {
    if (!meeting || !attendanceOnly(meeting) || !window.confirm(`${meeting.meeting_date} · ${meeting.venue} 출석 기록을 삭제할까요? 복구할 수 없습니다.`)) return;
    run(button, async () => {
      // 삭제 함수는 마감 전 비공개 모임만 지우므로 먼저 되돌린다.
      await update("meetings", id, { closed: false, shared: false }, "&closed=eq.true");
      try {
        await manageMeeting(id, "delete");
      } catch (error) {
        meetingTab = "schedule";
        await load();
        throw new Error(`삭제하지 못해 비공개 모임으로 남았습니다. 일정 탭의 '모임 취소·삭제 관리'에서 다시 삭제하세요. (${error.message})`);
      }
    }, "출석 기록을 삭제했습니다.");
    return;
  }
  if (click === "close" && meeting && balls && byMeeting(id).length && byMeeting(id).every(isScored)) {
    const detail = meeting.courts.map(court => `${court} ${courtBallCount(meeting, court)}캔`).join(", ");
    if (!window.confirm(`캔볼 사용량을 ${meetingBallTotal(meeting)}캔(${detail})으로 확정하고 모임을 마감할까요?`)) return;
  }
  if (["cancel-match", "cancel-round", "cancel-all"].includes(click)) {
    cancelMatches(button, click, id, Number(button.dataset.round));
    return;
  }
  if (click === "clear-score" && !window.confirm("이 스코어를 삭제할까요?")) return;
  run(button, async () => {
    if (click === "logout") {
      try {
        await api("/auth/v1/logout?scope=local", { method: "POST" });
      } finally {
        storeSession(null);
        scheduleDraft = null;
        correctionMatchId = undefined;
        render();
      }
    }
    if (click === "share") {
      await update("meetings", id, { shared: !meeting.shared });
      restoredMeeting = null;
    }
    if (click === "close") {
      const matches = byMeeting(id);
      if (!matches.length || matches.some(match => !isScored(match))) {
        throw new Error("경기 결과를 모두 저장하고 미진행 대진은 취소한 뒤 마감하세요.");
      }
      await update("meetings", id, { closed: true });
    }
    if (click === "clear-score") await update("matches", id, { score_a: null, score_b: null, tiebreak_points: null });
    await load();
  }, "처리했습니다.");
});

// 화면을 열어 둔 채 시작 시간이 되면 출석 확정 패널만 다시 그린다(다른 폼의 입력은 그대로).
if (admin) setInterval(() => {
  const panel = root.querySelector(".attendance-confirm[data-wait]");
  const meeting = panel && data.meetings.find(item => item.id === panel.dataset.wait);
  if (meeting && hasStarted(meeting)) panel.outerHTML = attendanceConfirmPanel(meeting);
}, 1000);

// 화면이 다시 보일 때 한 번, 오늘 모임이 마감·취소 전이면 30초마다(가려진 동안은 refreshBlocked가 막는다).
if (!admin) {
  document.addEventListener("visibilitychange", refreshSchedule);
  window.addEventListener("pageshow", event => { if (event.persisted) refreshSchedule(); });
  setInterval(() => {
    const meeting = data.meetings.find(item => item.id === selected);
    if (meeting?.meeting_date === today() && !meeting.closed && !meeting.cancellation_reason) refreshSchedule();
  }, 30000);
}

load().catch(error => {
  root.removeAttribute("aria-busy");
  root.innerHTML = '<section class="panel"><p>기록을 불러오지 못했습니다.</p><button type="button" id="reload">새로고침</button></section>';
  document.querySelector("#reload").addEventListener("click", () => location.reload());
  if (admin && !session) render();
  message(error.message, true);
});
