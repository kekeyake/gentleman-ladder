import { calculateRatings, placementMatches } from "./rating.js?v=admin-rating";

const project = "https://iffwhgnmzojaiuclnwxd.supabase.co";
const key = "sb_publishable_2w9fOOMqsizHsaVqLBSNyg_qbF88XXL";
const root = document.querySelector("#app");
const notice = document.querySelector("#notice");
const toast = document.querySelector("#notice-toast");
const noticeClose = document.querySelector("#notice-close");
const params = new URLSearchParams(location.search);
const admin = params.has("admin");
const storageKey = "gentleman-ladder-admin";
let session;
try {
  session = admin ? JSON.parse(sessionStorage.getItem(storageKey)) : null;
} catch {
  session = null;
}
let selected = params.get("meeting");
let data = { players: [], meetings: [], matches: [] };
let busy = false;
let noticeTimeout;
let scheduleDraft;

const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);
const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format();
const nickname = id => data.players.find(player => player.id === id)?.nickname ?? "선수";
const playerName = id => escapeHtml(nickname(id));
function matchPlayerName(id) {
  const player = data.players.find(item => item.id === id);
  const guest = player?.kind === "guest" || player?.is_guest === true;
  return `${escapeHtml(player?.nickname ?? "선수")}${guest ? '<abbr class="guest-mark" title="게스트" aria-label="게스트">G</abbr>' : ""}`;
}
const byMeeting = id => data.matches.filter(match => match.meeting_id === id && !match.canceled);
const isScored = match => match.score_a !== null;
const sortMatches = (a, b) => a.round - b.round || a.court.localeCompare(b.court, "ko", { numeric: true });
const matchPositions = [["a1", "A팀 1"], ["a2", "A팀 2"], ["b1", "B팀 1"], ["b2", "B팀 2"]];
const importColumns = ["순서", "코트", "A팀1", "A팀2", "B팀1", "B팀2", "모드"];
const importHeader = importColumns.join("\t");

function fixedPairs(ids = []) {
  const pairs = [];
  for (let index = 0; index < ids.length; index += 2) {
    pairs.push(ids.slice(index, index + 2));
  }
  return pairs;
}

function nextRound(meetingId) {
  return byMeeting(meetingId).reduce((highest, match) => Math.max(highest, match.round), 0) + 1;
}

function scheduleSnapshot(meeting) {
  return JSON.stringify([
    meeting.roster, meeting.courts, meeting.fixed_pairs ?? [], meeting.shared, meeting.closed,
    byMeeting(meeting.id).map(match => [
      match.id, match.round, match.court, ...matchPositions.map(([key]) => match[key])
    ])
  ]);
}

function generateSchedule(meeting, rounds, mode) {
  const firstRound = nextRound(meeting.id);
  if (!Number.isInteger(rounds) || rounds < 1 || firstRound + rounds > 100) {
    throw new Error("등록할 수 있는 순서 수를 확인하세요.");
  }

  const pairs = fixedPairs(meeting.fixed_pairs);
  const paired = new Set(pairs.flat());
  const singles = meeting.roster.filter(id => !paired.has(id)).map(id => [id]);
  const teamCount = 2 * Math.min(meeting.courts.length, Math.floor(meeting.roster.length / 4));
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

    const teams = chosen.selectedPairs.map(unit => unit.players);
    const available = chosen.selectedSingles.flatMap(unit => unit.players);
    while (available.length) {
      const first = available.shift();
      const partner = available.reduce((best, id) =>
        count(partners, key(first, id)) < count(partners, key(first, best)) ? id : best
      );
      available.splice(available.indexOf(partner), 1);
      teams.push([first, partner]);
    }

    for (const court of meeting.courts.slice(0, teamCount / 2)) {
      const [a1, a2] = teams.shift();
      const meetingsAgainst = team => team.reduce((sum, id) =>
        sum + count(opponents, key(a1, id)) + count(opponents, key(a2, id)), 0);
      const opponent = teams.reduce((best, team) => meetingsAgainst(team) < meetingsAgainst(best) ? team : best);
      const [b1, b2] = teams.splice(teams.indexOf(opponent), 1)[0];
      const match = { meeting_id: meeting.id, round, court, mode, a1, a2, b1, b2 };
      generated.push(match);
      record(match);
    }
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

function storeSession(next) {
  session = next;
  if (next) sessionStorage.setItem(storageKey, JSON.stringify(next));
  else sessionStorage.removeItem(storageKey);
}

async function api(path, { method = "GET", body, auth = admin, prefer } = {}) {
  if (auth && session?.expires_at && session.expires_at - Date.now() / 1000 < 60) {
    try {
      const refreshed = await api("/auth/v1/token?grant_type=refresh_token", {
        method: "POST", auth: false, body: { refresh_token: session.refresh_token }
      });
      storeSession(refreshed);
    } catch {
      storeSession(null);
      throw new Error("관리자 로그인이 만료되었습니다. 새로고침 후 다시 로그인하세요.");
    }
  }
  const headers = { apikey: key, "Content-Type": "application/json" };
  if (auth && session) headers.Authorization = "Bearer " + session.access_token;
  if (prefer) headers.Prefer = prefer;
  const response = await fetch(project + path, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body)
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    if (result?.code === "23505") throw new Error("이미 등록된 닉네임 또는 코트 순서입니다.");
    if (result?.code === "PGRST202" || result?.code === "PGRST205") {
      if (path.endsWith("/ladder_submit_public_score")) {
        throw new Error("운영진이 참가자 점수 입력 SQL을 적용하면 사용할 수 있습니다.");
      }
      throw new Error("DB 초기 설정이 필요합니다. Supabase에서 setup.sql을 실행하세요.");
    }
    throw new Error(result?.message || result?.msg || result?.error_description || "요청을 처리할 수 없습니다.");
  }
  return result;
}

const rest = (table, query = "", options = {}) => api("/rest/v1/ladder_" + table + query, options);

async function adminRecords(table, order) {
  const pageSize = 500;
  const records = [];
  for (let offset = 0; ; offset += pageSize) {
    const page = await rest(table, `?order=${order},id.asc&limit=${pageSize}&offset=${offset}`);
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

async function load() {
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
  if (!data.meetings.some(meeting => meeting.id === selected)) {
    selected = data.meetings[0]?.id ?? null;
    if (!admin && params.has("meeting")) message("이 모임은 아직 공유되지 않았거나 링크가 변경되었습니다.");
  }
  render();
}

function meetingLabel(meeting) {
  return escapeHtml(meeting.meeting_date + " · " + meeting.venue);
}

function meetingSelector() {
  if (!data.meetings.length) return "";
  const options = data.meetings.map(meeting =>
    `<option value="${meeting.id}" ${meeting.id === selected ? "selected" : ""}>${meetingLabel(meeting)}</option>`
  ).join("");
  return `<label class="field">모임 선택<select id="meeting-select">${options}</select></label>`;
}

function matchCard(match, meeting, editable) {
  const scored = isScored(match);
  const score = scored ? `${match.score_a} : ${match.score_b}` : "vs";
  const status = scored ? (match.timed ? "시간 종료" : "기록 완료") : "경기 예정";
  const courtIndex = meeting.courts?.indexOf(match.court) ?? -1;
  const card = `<article class="match court-tone-${courtIndex + 1}">`;
  const heading = `<span class="row"><strong class="court-label">${escapeHtml(match.court)}</strong>
    <span class="badge">${match.mode === "ladder" ? "래더" : "일반"}</span>
    <span class="meta">${status}</span>
    ${editable && scored ? `<strong class="score match-result">${score}</strong>` : ""}</span>`;
  const teams = `<span class="match-line"><span>${matchPlayerName(match.a1)} · ${matchPlayerName(match.a2)}</span>
    <span class="score">${score}</span><span>${matchPlayerName(match.b1)} · ${matchPlayerName(match.b2)}</span></span>`;
  if (!editable && canEnterScore(match, meeting)) {
    return `${card}<details class="participant-score">
      <summary>${heading}<span class="participant-teams">${teams}</span><span class="score-link-label">점수 입력</span></summary>
      ${scoreForm(match, true)}
    </details></article>`;
  }
  return `${card}
    ${heading}
    ${editable ? scoreForm(match) : teams}
    ${editable && !meeting.closed && !scored ? `<details class="court-move">
      <summary>대진 수정</summary>
      ${matchForm(meeting, match)}
    </details>` : ""}
  </article>`;
}

function canEnterScore(match, meeting) {
  return match.meeting_id === meeting.id && meeting.shared && !meeting.closed && !match.canceled && !isScored(match);
}

function scoreForm(match, participant = false) {
  const team = (key, label, first, second, score) => `<label class="field score-team">
    <span class="score-team-name"><span class="meta">${label}</span> ${matchPlayerName(first)} · ${matchPlayerName(second)}</span>
    <input name="${key}" type="number" inputmode="numeric" min="0" max="7" required value="${score ?? ""}">
  </label>`;
  return `<form class="score-form" data-action="${participant ? "participant-score" : "score"}" data-id="${match.id}" novalidate>
    <div class="score-entry">
      ${team("a", "A팀", match.a1, match.a2, match.score_a)}
      ${team("b", "B팀", match.b1, match.b2, match.score_b)}
      <button class="score-save" type="submit">스코어 저장</button>
    </div>
    <div class="score-options">
      <label class="chip"><input name="timed" type="checkbox" ${match.timed ? "checked" : ""}>시간 종료</label>
      ${participant ? "" : isScored(match) ? `<button type="button" class="secondary" data-click="clear-score" data-id="${match.id}">스코어 삭제</button>` : `<button type="button" class="secondary" data-click="cancel-match" data-id="${match.id}">대진 취소</button>`}
    </div>
  </form>`;
}

function matchList(meeting, editable) {
  const matches = byMeeting(meeting.id).sort(sortMatches);
  const rounds = new Map();
  for (const match of matches) {
    if (!rounds.has(match.round)) rounds.set(match.round, []);
    rounds.get(match.round).push(match);
  }
  return `<section class="panel"><div class="toolbar"><h2>코트별 대진</h2><span class="meta">${matches.length}경기</span></div>
    ${[...rounds].map(([round, group]) => `<section class="round-group">
      <h3>${round}순서</h3>
      ${group.map(match => matchCard(match, meeting, editable)).join("")}
    </section>`).join("") || '<p class="muted">등록된 대진이 없습니다.</p>'}</section>`;
}

function meetingSchedule(meeting) {
  return `<strong>${escapeHtml(meeting.starts_at.slice(0, 5))}–${escapeHtml(meeting.ends_at.slice(0, 5))}</strong>
    <span class="meta">${escapeHtml(meeting.courts.join(" · "))}</span>`;
}

function publicView() {
  const meeting = data.meetings.find(item => item.id === selected);
  if (!meeting) return '<section class="panel"><h2>공유된 모임이 없습니다</h2><p class="muted">관리자가 대진을 공유하면 이곳에서 확인할 수 있습니다.</p></section>';
  return `<section class="panel stack">${meetingSelector()}
    <div class="row"><span class="badge live">${meeting.closed ? "종료" : "대진 공개"}</span>
      ${meetingSchedule(meeting)}</div>
    </section>${matchList(meeting, false)}`;
}

function playerPanel() {
  const roles = new Set(["경기이사", "회장"]);
  for (const player of data.players) {
    if (player.club_role) roles.add(player.club_role);
  }
  return `<section class="panel"><h2>선수 등록</h2>
    <datalist id="club-roles">${[...roles].map(role => `<option value="${escapeHtml(role)}"></option>`).join("")}</datalist>
    <form data-action="player" class="stack">
      <div class="grid"><label class="field">닉네임<input name="nickname" required maxlength="30"></label>
      <label class="field">구분<select name="kind"><option value="member">클럽원</option><option value="guest">게스트</option></select></label>
      <div data-club-role><label class="field">직책<input name="club_role" list="club-roles" maxlength="30" placeholder="비워두면 클럽원"></label></div>
      <label class="field">관리자 메모<input name="note" maxlength="200"></label></div>
      <button>선수 등록</button></form>
    <details id="registered-players" class="stack"><summary>등록 선수 ${data.players.length}명</summary>
      <ul class="list">${data.players.map(playerListItem).join("") || "<li>등록된 선수가 없습니다.</li>"}</ul></details>
  </section>`;
}

function playerListItem(player) {
  const isMember = player.kind === "member";
  const badge = isMember ? player.club_role || "클럽원" : "게스트";
  const badgeClass = isMember ? (player.club_role ? "badge role" : "badge") : "badge guest";
  const name = escapeHtml(player.nickname);
  return `<li>
    <div class="row"><strong>${name}</strong> <span class="${badgeClass}">${escapeHtml(badge)}</span> <span class="meta">${escapeHtml(player.note)}</span></div>
    ${isMember ? `<details><summary class="meta">${name} 직책 수정</summary>
      <form class="stack" data-action="club-role" data-id="${escapeHtml(player.id)}">
        <label class="field">직책<input name="club_role" list="club-roles" maxlength="30" value="${escapeHtml(player.club_role ?? "")}" placeholder="비워두면 클럽원"></label>
        <button class="secondary">직책 저장</button>
      </form></details>` : ""}
    </li>`;
}

function meetingPanel() {
  return `<section class="panel"><h2>새 모임</h2><form data-action="meeting" class="stack">
    <div class="grid">
      <label class="field">날짜<input type="date" name="date" value="${today()}" required></label>
      <label class="field">장소<input name="venue" value="학익배수지" maxlength="100" required></label>
      ${meetingScheduleFields({ starts_at: "20:00", ends_at: "22:00", courts: ["1코트", "2코트"] })}
    </div><button>모임 만들기</button></form></section>`;
}

function meetingScheduleFields(meeting) {
  return `<label class="field">시작<input type="time" name="start" value="${escapeHtml(meeting.starts_at.slice(0, 5))}" required></label>
    <label class="field">종료<input type="time" name="end" value="${escapeHtml(meeting.ends_at.slice(0, 5))}" required></label>
    <label class="field">코트 이름 또는 번호<input name="courts" value="${escapeHtml(meeting.courts.join(", "))}" required></label>`;
}

function meetingEditForm(meeting) {
  return `<details><summary>모임 정보 수정</summary>
    <form class="stack" data-action="edit-meeting" data-id="${meeting.id}">
      <div class="grid">${meetingScheduleFields(meeting)}</div>
      <p class="meta">코트는 쉼표로 구분하세요. 대진이 있는 코트는 미기록 대진을 먼저 옮긴 뒤 제외할 수 있습니다.</p>
      <button>모임 정보 저장</button>
    </form>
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
  const players = [...data.players].sort((a, b) => a.kind === b.kind ? a.nickname.localeCompare(b.nickname, "ko") : a.kind === "member" ? -1 : 1);
  return `<section class="panel"><h2>참가 명단 ${meeting.roster.length}명</h2>
    <form data-action="roster" data-id="${meeting.id}">
      <div class="chips">${players.map(p => `<label class="chip">
        <input type="checkbox" name="player" value="${p.id}" ${meeting.roster.includes(p.id) ? "checked" : ""} ${meeting.closed ? "disabled" : ""}>
        ${escapeHtml(p.nickname)}${p.kind === "guest" ? ' <span class="badge guest">게스트</span>' : ""}</label>`).join("") || '<span class="muted">선수를 먼저 등록하세요.</span>'}</div>
      ${meeting.closed ? "" : "<button>명단 저장</button>"}</form></section>`;
}

function fixedPairPanel(meeting) {
  if (meeting.closed || meeting.roster.length < 2) return "";
  const paired = meeting.fixed_pairs ?? [];
  const available = meeting.roster.filter(id => !paired.includes(id));
  return `<section class="panel stack"><h2>고정 페어</h2>
    <p class="muted">이 모임에서 두 선수는 함께 출전해 같은 팀으로 경기합니다.</p>
    ${paired.length ? `<ul class="list">${fixedPairs(paired).map(([first, second]) => `<li>
      <form class="row" data-action="remove-pair" data-id="${meeting.id}">
        <span>${playerName(first)} · ${playerName(second)}</span>
        <input type="hidden" name="first" value="${escapeHtml(first)}">
        <button class="secondary" aria-label="${playerName(first)} · ${playerName(second)} 고정 해제">해제</button>
      </form></li>`).join("")}</ul>` : ""}
    ${available.length >= 2 ? `<form class="stack" data-action="add-pair" data-id="${meeting.id}">
      <div class="grid">${playerField("페어 선수 1", "first", available)}${playerField("페어 선수 2", "second", available)}</div>
      <button class="secondary">고정 페어 추가</button>
    </form>` : ""}
  </section>`;
}

function matchForm(meeting, match) {
  const round = match?.round ?? (byMeeting(meeting.id).length ? "" : 1);
  const pairOptions = fixedPairs(meeting.fixed_pairs).map(([first, second]) =>
    `<option value="${escapeHtml(first)}" data-partner="${escapeHtml(second)}">${playerName(first)} · ${playerName(second)}</option>`
  ).join("");
  return `<form data-action="${match ? "edit-match" : "match"}" class="stack" data-id="${match?.id ?? meeting.id}">
    <div class="grid"><label class="field">코트<select name="court">${courtOptions(meeting.courts, match?.court)}</select></label>
    <label class="field">순서<input name="round" type="number" min="1" max="99" value="${round}" required></label>
    <label class="field">모드<select name="mode"><option value="ladder">래더</option><option value="casual"${match?.mode === "casual" ? " selected" : ""}>일반</option></select></label></div>
    ${pairOptions ? `<div class="grid">
      <label class="field">A팀 고정 페어<select data-pair-team="a"><option value="">페어 선택</option>${pairOptions}</select></label>
      <label class="field">B팀 고정 페어<select data-pair-team="b"><option value="">페어 선택</option>${pairOptions}</select></label>
    </div>` : ""}
    <div class="grid">${matchPositions.map(([key, label]) => playerField(label, key, meeting.roster, match?.[key])).join("")}</div>
    <button>${match ? "대진 저장" : "대진 추가"}</button>
  </form>`;
}

function automaticSchedulePanel(meeting) {
  if (meeting.closed || meeting.roster.length < 4) return "";
  const draft = scheduleDraft?.meetingId === meeting.id ? scheduleDraft : null;
  const firstRound = nextRound(meeting.id);
  const maxRounds = 100 - firstRound;
  return `<section id="automatic-schedule" class="panel stack">
    <h2>자동 대진</h2>
    ${maxRounds > 0 ? `<form class="stack" data-action="draft-schedule" data-id="${meeting.id}">
      <div class="grid">
        <label class="field">추가할 순서 수<input name="rounds" type="number" min="1" max="${maxRounds}" value="${Math.min(draft?.rounds ?? 4, maxRounds)}" required></label>
        <label class="field">모드<select name="mode"><option value="ladder">래더</option><option value="casual"${draft?.mode === "casual" ? " selected" : ""}>일반</option></select></label>
      </div>
      <p class="meta">${firstRound}순서부터 추가합니다.</p>
      <button class="secondary">${draft?.rounds ? "초안 다시 만들기" : "대진 초안 만들기"}</button>
    </form>` : ""}
    <details ${draft?.importText ? "open" : ""}>
      <summary>AI 대진 가져오기</summary>
      <form class="stack" data-action="import-schedule" data-id="${meeting.id}">
        <button type="button" class="secondary" data-click="copy-schedule-prompt" data-id="${meeting.id}">AI 요청문 복사</button>
        <label class="field">AI가 만든 대진
          <textarea name="schedule" rows="6" spellcheck="false" placeholder="${escapeHtml(importHeader)}" required>${escapeHtml(draft?.importText ?? "")}</textarea>
        </label>
        <button class="secondary">검사 및 미리보기</button>
      </form>
    </details>
    ${draft ? `<section class="stack">
      <h3>${draft.importText ? "가져온 대진" : "대진 초안"} · ${draft.matches.length}경기</h3>
      <ul class="list">${draft.matches.map(match => `<li>
        <strong>${match.round}순서 · ${escapeHtml(match.court)}</strong> <span class="badge">${match.mode === "ladder" ? "래더" : "일반"}</span>
        <div class="match-line"><span>${matchPlayerName(match.a1)} · ${matchPlayerName(match.a2)}</span><span class="score">vs</span><span>${matchPlayerName(match.b1)} · ${matchPlayerName(match.b2)}</span></div>
      </li>`).join("")}</ul>
      <form data-action="save-schedule" data-id="${meeting.id}">
        <button>${meeting.shared ? "대진 저장 및 공개" : "대진 일괄 저장"}</button>
      </form>
    </section>` : ""}
  </section>`;
}

function addMatchPanel(meeting) {
  if (meeting.closed) return "";
  if (meeting.roster.length < 4) return '<p class="panel muted">대진을 추가하려면 참가 명단에 4명 이상을 저장하세요.</p>';
  return `<section class="panel"><h2>대진 추가</h2>${matchForm(meeting)}</section>`;
}

function ratingPanel() {
  const ratings = calculateRatings(data).sort((a, b) =>
    Number(Boolean(b.matches)) - Number(Boolean(a.matches)) ||
    b.rating - a.rating || nickname(a.id).localeCompare(nickname(b.id), "ko")
  );
  return `<details id="ratings-panel" class="panel rating-panel">
    <summary>개인 레이팅</summary>
    <div class="row rating-toolbar">
      <p class="meta">전체 모임의 래더 복식 기록 · 첫 경기부터 잠정 점수 반영</p>
      <button type="button" class="secondary" data-click="refresh-ratings">기록 새로고침</button>
    </div>
    ${ratings.length ? `<div class="rating-table-wrap"><table class="rating-table">
      <thead><tr>
        <th scope="col">선수</th><th scope="col">레이팅</th><th scope="col">래더 전적</th><th scope="col">배치</th>
      </tr></thead>
      <tbody>${ratings.map(player => `<tr>
        <th scope="row">${matchPlayerName(player.id)}</th>
        <td>${player.matches ? Math.round(player.rating).toLocaleString("ko-KR") : "—"}</td>
        <td>${player.matches}<span class="meta">경기</span><br><span class="meta">${player.wins}승 ${player.draws}무 ${player.losses}패</span></td>
        <td>${Math.min(player.matches, placementMatches)}/${placementMatches}<br>
          <span class="meta">${player.matches >= placementMatches ? "완료" : "배치 중"}</span></td>
      </tr>`).join("")}</tbody>
    </table></div>` : '<p class="muted">등록된 선수가 없습니다.</p>'}
  </details>`;
}

function adminView() {
  if (!session) return `<section class="panel"><h2>관리자 로그인</h2><form data-action="login" class="stack">
    <label class="field">이메일<input type="email" name="email" autocomplete="username" required></label>
    <label class="field">비밀번호<input type="password" name="password" autocomplete="current-password" required></label>
    <button>로그인</button></form></section>`;
  const meeting = data.meetings.find(item => item.id === selected);
  return `<div class="toolbar"><strong>관리자</strong><button class="secondary" data-click="logout">로그아웃</button></div>
    ${ratingPanel()}
    <div class="split">${playerPanel()}${meetingPanel()}</div>
    ${meeting ? `<section class="panel stack">${meetingSelector()}
      <div class="row">${meetingSchedule(meeting)}</div>
      <div class="row"><span class="badge ${meeting.shared ? "live" : ""}">${meeting.shared ? "공개 중" : "공유 전"}</span>
      <button class="secondary" data-click="share" data-id="${meeting.id}">${meeting.shared ? "공유 중지" : "대진 공개"}</button>
      ${meeting.shared ? `<button class="secondary" data-click="copy" data-id="${meeting.id}">조회 링크 복사</button>` : ""}
      ${meeting.closed ? '<span class="badge">마감됨</span>' : `<button class="secondary" data-click="close" data-id="${meeting.id}">모임 마감</button>`}
      </div>${meeting.closed ? "" : meetingEditForm(meeting)}
    </section>${rosterPanel(meeting)}${fixedPairPanel(meeting)}${automaticSchedulePanel(meeting)}${addMatchPanel(meeting)}${matchList(meeting, true)}` : ""}`;
}

function render() {
  const playersOpen = root.querySelector("#registered-players")?.open;
  const ratingsOpen = root.querySelector("#ratings-panel")?.open;
  root.removeAttribute("aria-busy");
  root.innerHTML = admin ? adminView() : publicView();
  if (playersOpen && session) root.querySelector("#registered-players").open = true;
  if (ratingsOpen && session) root.querySelector("#ratings-panel").open = true;
}

async function run(button, action, success) {
  if (busy) return;
  busy = true;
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

function scorePayload(form, participant = false) {
  const scoreA = form.get("a");
  const scoreB = form.get("b");
  if (!scoreA || !scoreB) throw new Error("A팀과 B팀 스코어를 모두 입력하세요.");
  const a = Number(scoreA);
  const b = Number(scoreB);
  const high = Math.max(a, b);
  const low = Math.min(a, b);
  const isSet = (high === 6 && low <= 4) || (high === 7 && [5, 6].includes(low)) || (a === 5 && b === 5);
  const checked = form.has("timed");
  if (participant && checked && high > 5) throw new Error("시간 종료는 양 팀이 5게임 이하일 때 선택하세요.");
  const timed = high <= 5 && (checked || (!participant && !isSet));
  if (!Number.isInteger(a) || !Number.isInteger(b) || low < 0 || (!isSet && !timed)) {
    throw new Error("6:0~6:4, 7:5, 7:6, 5:5 또는 양 팀이 5게임 이하인 시간 종료 스코어를 입력하세요.");
  }
  return { score_a: a, score_b: b, timed };
}

function schedulePayload(form) {
  const courts = [...new Set(form.get("courts").split(",").map(court => court.trim()).filter(Boolean))];
  const starts_at = form.get("start");
  const ends_at = form.get("end");
  if (!courts.length || courts.length > 8) throw new Error("코트 이름이나 번호를 쉼표로 구분해 1~8개 입력하세요.");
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
  const playerIds = new Map(meeting.roster.map(id => [nickname(id), id]));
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
      if (!/^\d+$/.test(round)) throw new Error("순서는 숫자로 입력하세요.");
      const columns = new Map([["round", round], ["court", court], ["mode", mode[modeLabel]]]);
      for (const [position, [key]] of matchPositions.entries()) {
        const name = values[position];
        if (!playerIds.has(name)) throw new Error(`참가 명단에 없는 선수입니다 (${name}).`);
        columns.set(key, playerIds.get(name));
      }
      const match = { meeting_id: meeting.id, ...matchPayload(meeting, null, key => columns.get(key), scheduled) };
      imported.push(match);
      scheduled.push(match);
    } catch (error) {
      throw new Error(`대진 ${index + 1}번째 줄 · ${error.message}`);
    }
  }
  if (!imported.length) throw new Error("가져올 경기 대진을 한 줄 이상 붙여넣으세요.");
  return imported.sort(sortMatches);
}

function schedulePrompt(meeting, rounds = 4) {
  const existing = byMeeting(meeting.id).sort(sortMatches).map(match =>
    [match.round, match.court, ...matchPositions.map(([key]) => nickname(match[key])), match.mode === "ladder" ? "래더" : "일반"].join("\t")
  );
  const pairs = fixedPairs(meeting.fixed_pairs).map(pair => pair.map(nickname).join(" + "));
  const firstRound = nextRound(meeting.id);
  const request = firstRound <= 99
    ? `${firstRound}순서부터 ${Math.min(rounds, 100 - firstRound)}개 순서, 래더`
    : "1~99순서 중 아직 비어 있는 코트에 래더 경기 추가";
  return [
    "아래 자료로 테니스 복식 대진을 짜줘.",
    `참가자 닉네임: ${JSON.stringify(meeting.roster.map(nickname))}`,
    `사용 가능한 코트: ${JSON.stringify(meeting.courts)}`,
    `고정 페어: ${pairs.join(", ") || "없음"}`,
    `기본 요청: ${request}. 별도 요청을 추가하면 그 요청을 따라줘.`,
    "고정 페어는 함께 쉬거나 같은 팀으로 경기하게 해줘. 같은 순서에 선수나 코트를 중복 배정하지 말고, 가능한 한 출전 횟수와 대기 시간을 고르게 해줘.",
    existing.length ? `기존 대진은 유지하고 번호와 배정이 겹치지 않는 추가 경기만 출력해줘.\n${existing.join("\n")}` : "",
    "결과는 아래 헤더와 경기별 한 줄을 포함한 TSV 코드 블록 하나로 출력해줘. 열은 실제 탭으로 구분하고, 참가자 닉네임과 코트명을 그대로 사용해줘. 모드는 래더 또는 일반으로 써줘.",
    importHeader
  ].filter(Boolean).join("\n");
}

function unchangedMatch(match) {
  const fields = ["court", "round", "mode", ...matchPositions.map(([key]) => key)];
  const filter = new URLSearchParams(fields.map(key => [key, "eq." + match[key]]));
  filter.set("canceled", "eq.false");
  return "&" + filter.toString();
}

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
    return;
  }
  if (event.target.id !== "meeting-select") return;
  selected = event.target.value;
  render();
});

root.addEventListener("input", event => {
  const field = event.target;
  if (field.name !== "schedule" || !scheduleDraft?.importText || field.form?.dataset.id !== scheduleDraft.meetingId) return;
  const save = root.querySelector('[data-action="save-schedule"] button');
  if (save) save.disabled = field.value.trim() !== scheduleDraft.importText;
});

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
  run(event.submitter, async () => {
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
          p_score_a: score.score_a, p_score_b: score.score_b, p_timed: score.timed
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
      const matches = generateSchedule(meeting, rounds, mode);
      scheduleDraft = { meetingId: id, rounds, mode, matches, snapshot: scheduleSnapshot(meeting) };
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
      }));
    }
    if (action === "player") {
      const kind = text("kind");
      const player = { nickname: text("nickname"), kind, note: text("note") };
      const role = kind === "member" ? clubRole() : null;
      if (role) player.club_role = role;
      await post("players", player);
    }
    if (action === "club-role") {
      await update("players", id, { club_role: clubRole() });
    }
    if (action === "meeting") {
      const [meeting] = await post("meetings", {
        meeting_date: text("date"), venue: text("venue"), ...schedulePayload(form)
      });
      selected = meeting.id;
    }
    if (action === "edit-meeting") await update("meetings", id, schedulePayload(form));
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
      if (match) await update("matches", id, payload, unchangedMatch(match));
      else await post("matches", { meeting_id: id, ...payload });
    }
    if (action === "score") {
      const match = data.matches.find(item => item.id === id);
      await update("matches", id, scorePayload(form), unchangedMatch(match));
    }
    await load();
  }, ["login", "draft-schedule", "import-schedule"].includes(action) ? "" : "저장했습니다.");
});

root.addEventListener("click", event => {
  const button = event.target.closest("[data-click]");
  if (!button) return;
  const { click, id } = button.dataset;
  const meeting = data.meetings.find(item => item.id === id);

  if (click === "refresh-ratings") {
    run(button, load, "경기 기록을 업데이트했습니다.");
    return;
  }
  if (click === "copy-schedule-prompt") {
    run(button, async () => {
      const rounds = root.querySelector('[data-action="draft-schedule"] [name="rounds"]');
      const prompt = schedulePrompt(meeting, Number(rounds?.value) || 4);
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
  if (click === "cancel-match" && !window.confirm("이 대진을 취소할까요?")) return;
  if (click === "clear-score" && !window.confirm("이 스코어를 삭제할까요?")) return;
  run(button, async () => {
    if (click === "logout") {
      try {
        await api("/auth/v1/logout?scope=local", { method: "POST" });
      } finally {
        storeSession(null);
        scheduleDraft = null;
        render();
      }
    }
    if (click === "share") await update("meetings", id, { shared: !meeting.shared });
    if (click === "close") {
      const matches = byMeeting(id);
      if (!matches.length || matches.some(match => !isScored(match))) {
        throw new Error("경기 결과를 모두 저장하고 미진행 대진은 취소한 뒤 마감하세요.");
      }
      await update("meetings", id, { closed: true });
    }
    if (click === "cancel-match") await update("matches", id, { canceled: true });
    if (click === "clear-score") await update("matches", id, { score_a: null, score_b: null, timed: false });
    await load();
  }, "처리했습니다.");
});

load().catch(error => {
  root.removeAttribute("aria-busy");
  root.innerHTML = '<section class="panel"><p>기록을 불러오지 못했습니다.</p><button type="button" id="reload">새로고침</button></section>';
  document.querySelector("#reload").addEventListener("click", () => location.reload());
  if (admin && !session) render();
  message(error.message, true);
});
