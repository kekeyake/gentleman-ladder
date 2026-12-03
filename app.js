const project = "https://iffwhgnmzojaiuclnwxd.supabase.co";
const key = "sb_publishable_2w9fOOMqsizHsaVqLBSNyg_qbF88XXL";
const root = document.querySelector("#app");
const notice = document.querySelector("#notice");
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

const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);
const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format();
const playerName = id => escapeHtml(data.players.find(player => player.id === id)?.nickname ?? "선수");
const byMeeting = id => data.matches.filter(match => match.meeting_id === id && !match.canceled);
const isScored = match => match.score_a !== null;
const sortMatches = (a, b) => a.round - b.round || a.court.localeCompare(b.court, "ko", { numeric: true });

if (admin) {
  document.querySelector("#title").textContent = "모임 운영";
  const link = document.querySelector("#mode-link");
  link.textContent = "참가자 화면";
  link.href = "./";
}

function message(text, error = false) {
  notice.textContent = text;
  notice.hidden = !text;
  notice.classList.toggle("error", error);
}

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
      throw new Error("DB 초기 설정이 필요합니다. Supabase에서 setup.sql을 실행하세요.");
    }
    throw new Error(result?.message || result?.msg || result?.error_description || "요청을 처리할 수 없습니다.");
  }
  return result;
}

const rest = (table, query = "", options = {}) => api("/rest/v1/ladder_" + table + query, options);

async function update(table, id, body) {
  const result = await rest(table, "?id=eq." + encodeURIComponent(id), {
    method: "PATCH", body, prefer: "return=representation"
  });
  if (!result?.length) throw new Error("변경 권한이나 해당 기록을 확인하세요.");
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
      rest("players", "?order=nickname.asc"),
      rest("meetings", "?order=meeting_date.desc,starts_at.desc,created_at.desc"),
      rest("matches", "?order=round.asc,court.asc")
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

function matchCard(match, editable, courts) {
  const score = isScored(match) ? `${match.score_a} : ${match.score_b}` : "vs";
  const status = isScored(match) ? (match.timed ? "시간 종료" : "결과 입력") : "경기 예정";
  return `<article class="match">
    <div class="row"><strong>${match.round}순서 · ${escapeHtml(match.court)}</strong>
    <span class="badge">${match.mode === "ladder" ? "래더" : "일반"}</span>
    <span class="meta">${status}</span></div>
    <div class="match-line"><span>${playerName(match.a1)} · ${playerName(match.a2)}</span>
    <span class="score">${score}</span><span>${playerName(match.b1)} · ${playerName(match.b2)}</span></div>
    ${editable ? scoreForm(match) : ""}
    ${courts.length ? `<details class="court-move"><summary>코트 변경</summary>
      <form class="score-inputs" data-action="move-court" data-id="${match.id}">
        <label class="field">이동할 코트<select name="court" required>
          ${courtOptions(courts)}
        </select></label>
        <button class="secondary">코트 저장</button>
      </form>
    </details>` : ""}
  </article>`;
}

function scoreForm(match) {
  return `<form class="score-form" data-action="score" data-id="${match.id}">
    <div class="score-inputs">
      <label class="field">A팀<input name="a" type="number" inputmode="numeric" min="0" max="7" required value="${match.score_a ?? ""}"></label>
      <label class="field">B팀<input name="b" type="number" inputmode="numeric" min="0" max="7" required value="${match.score_b ?? ""}"></label>
      <label class="chip"><input name="timed" type="checkbox" ${match.timed ? "checked" : ""}>시간 종료</label>
      <button type="submit">스코어 저장</button>
      ${isScored(match) ? `<button type="button" class="secondary" data-click="clear-score" data-id="${match.id}">스코어 삭제</button>` : `<button type="button" class="secondary" data-click="cancel-match" data-id="${match.id}">대진 취소</button>`}
    </div>
  </form>`;
}

function matchList(meeting, editable) {
  const matches = byMeeting(meeting.id).sort(sortMatches);
  return `<section class="panel"><div class="toolbar"><h2>코트별 대진</h2><span class="meta">${matches.length}경기</span></div>
    ${matches.map(match => {
      const courts = editable && !meeting.closed && !isScored(match)
        ? meeting.courts.filter(court => !matches.some(other => other.round === match.round && other.court === court))
        : [];
      return matchCard(match, editable, courts);
    }).join("") || '<p class="muted">등록된 대진이 없습니다.</p>'}</section>`;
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
      ${meetingSchedule(meeting)}</div></section>${matchList(meeting, false)}`;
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

function courtOptions(courts) {
  return courts.map(court => `<option value="${escapeHtml(court)}">${escapeHtml(court)}</option>`).join("");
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

function addMatchPanel(meeting) {
  if (meeting.closed) return "";
  if (meeting.roster.length < 4) return '<p class="panel muted">대진을 추가하려면 참가 명단에 4명 이상을 저장하세요.</p>';
  const players = meeting.roster.map(id => `<option value="${id}">${playerName(id)}</option>`).join("");
  const positions = [["a1", "A팀 1"], ["a2", "A팀 2"], ["b1", "B팀 1"], ["b2", "B팀 2"]];
  return `<section class="panel"><h2>대진 추가</h2>
    <form data-action="match" class="stack" data-id="${meeting.id}">
      <div class="grid"><label class="field">코트<select name="court">${courtOptions(meeting.courts)}</select></label>
      <label class="field">순서<input name="round" type="number" min="1" max="99" value="1" required></label>
      <label class="field">모드<select name="mode"><option value="ladder">래더</option><option value="casual">일반</option></select></label></div>
      <div class="grid">${positions.map(([key, title]) => `<label class="field">${title}<select name="${key}" required><option value="">선수 선택</option>${players}</select></label>`).join("")}</div>
      <button>대진 추가</button>
    </form></section>`;
}

function adminView() {
  if (!session) return `<section class="panel"><h2>관리자 로그인</h2><form data-action="login" class="stack">
    <label class="field">이메일<input type="email" name="email" autocomplete="username" required></label>
    <label class="field">비밀번호<input type="password" name="password" autocomplete="current-password" required></label>
    <button>로그인</button></form></section>`;
  const meeting = data.meetings.find(item => item.id === selected);
  return `<div class="toolbar"><strong>관리자</strong><button class="secondary" data-click="logout">로그아웃</button></div>
    <div class="split">${playerPanel()}${meetingPanel()}</div>
    ${meeting ? `<section class="panel stack">${meetingSelector()}
      <div class="row">${meetingSchedule(meeting)}</div>
      <div class="row"><span class="badge ${meeting.shared ? "live" : ""}">${meeting.shared ? "공개 중" : "공유 전"}</span>
      <button class="secondary" data-click="share" data-id="${meeting.id}">${meeting.shared ? "공유 중지" : "대진 공개"}</button>
      ${meeting.shared ? `<button class="secondary" data-click="copy" data-id="${meeting.id}">조회 링크 복사</button>` : ""}
      ${meeting.closed ? '<span class="badge">마감됨</span>' : `<button class="secondary" data-click="close" data-id="${meeting.id}">모임 마감</button>`}
      </div>${meeting.closed ? "" : meetingEditForm(meeting)}</section>${rosterPanel(meeting)}${addMatchPanel(meeting)}${matchList(meeting, true)}` : ""}`;
}

function render() {
  const playersOpen = root.querySelector("#registered-players")?.open;
  root.removeAttribute("aria-busy");
  root.innerHTML = admin ? adminView() : publicView();
  if (playersOpen && session) root.querySelector("#registered-players").open = true;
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

function scorePayload(form) {
  const a = Number(form.get("a"));
  const b = Number(form.get("b"));
  const high = Math.max(a, b);
  const low = Math.min(a, b);
  const isSet = (high === 6 && low <= 4) || (high === 7 && [5, 6].includes(low)) || (a === 5 && b === 5);
  const timed = high <= 5 && (form.has("timed") || !isSet);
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

root.addEventListener("change", event => {
  if (event.target.name === "kind" && event.target.form?.dataset.action === "player") {
    event.target.form.querySelector("[data-club-role]").hidden = event.target.value === "guest";
    return;
  }
  if (event.target.id !== "meeting-select") return;
  selected = event.target.value;
  render();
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
    if (action === "move-court") await update("matches", id, { court: form.get("court") });
    if (action === "roster") {
      const roster = form.getAll("player");
      if (byMeeting(id).some(g => [g.a1, g.a2, g.b1, g.b2].some(player => !roster.includes(player)))) {
        throw new Error("이미 대진에 들어간 선수는 해당 대진을 먼저 취소해야 명단에서 뺄 수 있습니다.");
      }
      await update("meetings", id, { roster });
    }
    if (action === "match") {
      const ids = ["a1", "a2", "b1", "b2"].map(text);
      if (new Set(ids).size < 4) throw new Error("서로 다른 선수 4명을 선택하세요.");
      await post("matches", {
        meeting_id: id, court: text("court"), round: Number(text("round")), mode: text("mode"),
        a1: ids[0], a2: ids[1], b1: ids[2], b2: ids[3]
      });
    }
    if (action === "score") await update("matches", id, scorePayload(form));
    await load();
  }, action === "login" ? "" : "저장했습니다.");
});

root.addEventListener("click", event => {
  const button = event.target.closest("[data-click]");
  if (!button) return;
  const { click, id } = button.dataset;
  const meeting = data.meetings.find(item => item.id === id);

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
