// 임시 진단 모드(?debug=1로 한 번 열면 그 기기에 켜 두고, ?debug=0으로 끈다. app.js가 불러온다).
// 모바일에서 "버튼을 눌러도 동작하지 않는" 현상의 원인을 찾기 위한 기록용이다.
// 앱 동작을 바꾸지 않는다: 이벤트는 캡처 단계에서 읽기만 한다. 평소에는 화면 오른쪽 아래의 작은 버튼 하나만 보이고,
// "click 없음" 등 경고가 생기면 그 버튼이 빨개진다(지우기 전까지 유지). 기록은 최근 100줄을 localStorage에 남긴다.
// 2026-12-28까지 재현이 없으면 이 파일과 app.js의 debugLog 호출을 지운다.
const logKey = "gentleman-ladder-debug-log", maxLines = 100;
const lines = [];
let warned = false, saveTimer = null;
let panel, body, toggle, last = { down: null, up: null };
try { const saved = JSON.parse(localStorage.getItem(logKey)); if (saved) { lines.push(...saved.lines.slice(-maxLines)); warned = saved.warned === true ? "red" : (saved.warned || false); } } catch {}
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { try { localStorage.setItem(logKey, JSON.stringify({ lines, warned })); } catch {} }, 200);
}
let tapCount = 0;
const t = () => (performance.now() / 1000).toFixed(2);

function describe(node) {
  if (!node || node === document) return String(node);
  if (!(node instanceof Element)) return node.nodeName;
  const data = [...node.attributes].filter(a => a.name.startsWith("data-")).slice(0, 2).map(a => `${a.name}=${a.value.slice(0, 14)}`).join(" ");
  const text = (node.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 10);
  return `${node.tagName.toLowerCase()}${node.id ? "#" + node.id : ""}${node.classList.length ? "." + [...node.classList].slice(0, 2).join(".") : ""}${data ? "[" + data + "]" : ""}${text ? ` "${text}"` : ""}`;
}

function paint() {
  if (!toggle) return;
  toggle.style.background = warned === "red" ? "#c0392b" : warned ? "#e67e22" : "rgba(0,0,0,.55)";
  toggle.setAttribute("aria-label", warned ? "진단 기록(경고 있음)" : "진단 기록");
  if (body && !panel.hidden) { body.textContent = lines.slice(-30).join("\n"); panel.scrollTop = panel.scrollHeight; }
}

function write(text, warn = false) {
  const line = `${t()} ${warn === "orange" ? "△ " : warn ? "⚠ " : ""}${text}`;
  lines.push(line);
  while (lines.length > maxLines) lines.shift();
  if (warn) { if (warn !== "orange" || warned !== "red") warned = warn === "orange" ? "orange" : "red"; console.warn("[debug]", line); } else console.log("[debug]", line);
  paint();
  save();
}

const inPanel = event => window.__debugBox?.contains(event.target);

export function startDebug(queue = []) {
  const box = document.createElement("div");
  box.id = "debug-panel";
  box.style.cssText = "position:fixed;right:6px;bottom:6px;z-index:2147483647;font:10px/1.35 ui-monospace,Menlo,monospace;display:flex;flex-direction:column;align-items:flex-end;gap:4px;max-width:calc(100vw - 12px)";
  panel = document.createElement("div");
  panel.hidden = true;
  panel.style.cssText = "background:rgba(0,0,0,.85);color:#fff;padding:4px 6px;border-radius:6px;width:calc(100vw - 12px);max-height:40vh;overflow:auto;white-space:pre-wrap;word-break:break-all";
  const tools = document.createElement("div");
  tools.style.cssText = "display:flex;gap:6px;margin-bottom:4px";
  const mk = (label, onClick) => { const b = document.createElement("button"); b.type = "button"; b.textContent = label; b.style.cssText = "font:12px sans-serif;padding:4px 10px;min-height:28px"; b.addEventListener("click", onClick); return b; };
  const copy = mk("복사", async () => { try { await navigator.clipboard.writeText(lines.join("\n")); copy.textContent = "복사됨"; } catch { copy.textContent = "복사 실패"; } setTimeout(() => (copy.textContent = "복사"), 1500); });
  const clear = mk("지우기", () => { lines.length = 0; warned = false; body.textContent = ""; paint(); save(); });
  tools.append(copy, clear);
  body = document.createElement("div");
  panel.append(tools, body);
  toggle = document.createElement("button");
  toggle.type = "button";
  toggle.textContent = "●";
  toggle.style.cssText = "width:32px;height:32px;min-width:32px;min-height:32px;border-radius:50%;border:1px solid rgba(255,255,255,.6);color:#fff;font:12px sans-serif;padding:0;line-height:1;opacity:.85";
  toggle.addEventListener("click", () => { panel.hidden = !panel.hidden; paint(); });
  box.append(panel, toggle);
  document.body.append(box);
  // 열린 dialog(showModal)는 top layer라 body에 둔 버튼이 가려진다. dialog가 열려 있으면 그 안으로 옮기고, 닫히거나 화면을 다시 그려
  // dialog가 사라지면 body로 되돌린다. 하단 고정 메뉴(운영 화면, 휴대폰)가 있으면 그 위에 둔다.
  const place = () => {
    const want = [...document.querySelectorAll("dialog[open]")].pop() ?? document.body;
    if (box.parentElement !== want) want.append(box);
    const nav = want === document.body ? document.querySelector(".admin-nav") : null;
    const covered = nav && getComputedStyle(nav).position === "fixed" && nav.getBoundingClientRect().top > innerHeight / 2 ? nav.getBoundingClientRect().height : 0;
    box.style.bottom = `${6 + covered}px`;
  };
  new MutationObserver(place).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["open"] });
  addEventListener("resize", place);
  place();
  window.__debugBox = box;
  paint();

  write(`── 새로 열림 debug 시작 UA=${navigator.userAgent.replace(/\s+/g, " ").slice(0, 80)}`);
  write(`viewport ${innerWidth}x${innerHeight} dpr${devicePixelRatio} fonts=${document.fonts?.status} readyState=${document.readyState}`);
  for (const [at, ...rest] of queue) write(`(앞서 기록 @${(at / 1000).toFixed(2)}) ${rest.join(" ")}`);

  // 가설 b: 늦은 글꼴·이미지 로딩.
  document.fonts?.ready.then(() => write(`fonts.ready (fonts=${document.fonts.status}, ${document.fonts.size}개) scrollY=${Math.round(scrollY)}`));
  document.fonts?.addEventListener?.("loadingdone", () => write("fonts loadingdone"));
  window.addEventListener("load", () => write(`window load scrollY=${Math.round(scrollY)}`), { once: true });
  document.addEventListener("load", event => { if (event.target instanceof HTMLImageElement) write(`img load ${event.target.currentSrc.split("/").pop().slice(0, 24)} ${event.target.naturalWidth}x${event.target.naturalHeight}`); }, true);
  try {
    new PerformanceObserver(list => { for (const entry of list.getEntries()) if (entry.value > 0.001 && !entry.hadRecentInput) write(`layout-shift ${entry.value.toFixed(3)}`); }).observe({ type: "layout-shift", buffered: true });
  } catch {} // iOS 사파리는 지원하지 않는다.
  let height = document.documentElement.scrollHeight;
  new ResizeObserver(() => {
    const next = document.documentElement.scrollHeight;
    if (next !== height) { write(`문서 높이 ${height}→${next}`); height = next; }
  }).observe(document.documentElement);

  // 가설 c: 스크롤 위치·뷰포트 변화. 버스트로 오는 scroll·resize는 150ms로 묶어 한 줄로 남기고, "직전 변화 시각"은 매 이벤트마다 갱신한다.
    let loadAt = performance.getEntriesByType?.("navigation")?.[0]?.loadEventEnd || null;
  window.addEventListener("load", () => { loadAt ??= performance.now(); }, { once: true });
  let lastScroll = null, lastViewport = null;
  const ago = at => `${((performance.now() - at) / 1000).toFixed(2)}s전`;
  // 탭 기록에 붙이는 "로드 후 경과 시간"과 직전 스크롤·뷰포트 변화로부터의 경과 시간.
  const timing = () => `[로드+${t()}s${loadAt ? ` (load이벤트+${((performance.now() - loadAt) / 1000).toFixed(2)}s)` : ""}`
    + ` · 직전 스크롤 ${lastScroll ? `${ago(lastScroll.t)} y=${lastScroll.y}` : "없음"}`
    + ` · 직전 뷰포트 ${lastViewport ? `${ago(lastViewport.t)} ${lastViewport.kind}` : "없음"}]`;
  const vvText = () => { const v = window.visualViewport; return v ? `vv h=${Math.round(v.height)} w=${Math.round(v.width)} top=${Math.round(v.offsetTop)} left=${Math.round(v.offsetLeft)} scale=${v.scale.toFixed(2)} (inner ${innerWidth}x${innerHeight})` : "vv 없음"; };
  let y = scrollY, scrollTimer = null;
  window.addEventListener("scroll", () => {
    lastScroll = { t: performance.now(), y: Math.round(scrollY) };
    if (scrollTimer) return;
    scrollTimer = setTimeout(() => {
      scrollTimer = null;
      const next = Math.round(scrollY);
      if (Math.abs(next - y) >= 1) { write(`scroll ${y}→${next}`); y = next; }
    }, 150);
  }, { passive: true });
  for (const kind of ["resize", "scroll"]) {
    let timer = null;
    window.visualViewport?.addEventListener(kind, () => {
      lastViewport = { t: performance.now(), kind: `vv ${kind}` };
      if (timer) return;
      timer = setTimeout(() => { timer = null; write(`visualViewport ${kind} ${vvText()}`); }, 150);
    }, { passive: true });
  }
  window.addEventListener("resize", () => { lastViewport = { t: performance.now(), kind: "window resize" }; write(`window resize ${innerWidth}x${innerHeight}`); }, { passive: true });
  write(`처음 ${vvText()}`);

  // 탭 위치가 컨트롤 안인지 가까운 밖인지. 버튼 가장자리를 눌러 빗나간 것인지 가르는 데 쓴다.
  const nearest = (x, yy) => {
    let best = null;
    for (const el of document.querySelectorAll("button, a[href], summary, input, select, textarea, [role=button]")) {
      if (window.__debugBox?.contains(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) continue;
      const dx = Math.max(r.left - x, 0, x - r.right), dy = Math.max(r.top - yy, 0, yy - r.bottom), d = Math.hypot(dx, dy);
      if (!best || d < best.d) best = { el, d, r };
    }
    return best ? `가까운 컨트롤 ${describe(best.el)} ${best.d === 0 ? "안" : `${Math.round(best.d)}px 밖`}` : "가까운 컨트롤 없음";
  };

  // 탭이 스크롤 직후(300ms 안)에 들어왔는지: 아이폰은 스크롤·튕김이 끝나기 전의 탭을 click으로 보내지 않는 경우가 있다.
  const scrollNote = () => {
    const ms = lastScroll ? Math.round(performance.now() - lastScroll.t) : null;
    return `${ms !== null && ms <= 300 ? "★스크롤 중 탭 " : ""}직전 scroll ${ms === null ? "없음" : `${ms}ms 전`} scrollY=${Math.round(scrollY)}`;
  };
  // 눌러서 동작하는 요소 위인지(빈 곳인 main·section 등은 click이 없어도 정상).
  const clickable = el => Boolean(el instanceof Element && el.closest("button, a[href], summary, input, select, textarea, label, [role=button], [data-click]"));

  // touch 이벤트: 모두 passive(스크롤·탭 동작에 영향 없음). pointercancel이 브라우저의 터치 취소(스크롤 시작 등)인지 가르는 용도.
  let touch = null;
  const point = e => { const c = e.changedTouches?.[0] ?? e.touches?.[0]; return c ? `(${Math.round(c.clientX)},${Math.round(c.clientY)})` : "(좌표 없음)"; };
  document.addEventListener("touchstart", e => {
    if (inPanel(e)) return;
    const c = e.touches[0];
    touch = { t: performance.now(), x: c.clientX, y: c.clientY, moved: false };
    write(`touchstart ${point(e)} ${e.touches.length}손가락 ${describe(e.target)} cancelable=${e.cancelable} ${nearest(c.clientX, c.clientY)} ${scrollNote()} ${timing()}`);
  }, { capture: true, passive: true });
  document.addEventListener("touchmove", e => {
    if (!touch || touch.moved || inPanel(e)) return;
    touch.moved = true; const c = e.touches[0];
    write(`touchmove(첫) ${point(e)} Δ(${Math.round(c.clientX - touch.x)},${Math.round(c.clientY - touch.y)}) ${Math.round(performance.now() - touch.t)}ms 뒤 cancelable=${e.cancelable} y=${Math.round(scrollY)}`);
  }, { capture: true, passive: true });
  for (const name of ["touchend", "touchcancel"]) document.addEventListener(name, e => {
    if (inPanel(e)) return;
    write(`${name}${name === "touchcancel" ? " 취소" : ""} ${point(e)} ${touch ? Math.round(performance.now() - touch.t) : "?"}ms 뒤${touch?.moved ? " (움직임 있음)" : ""} y=${Math.round(scrollY)} ${timing()}`, name === "touchcancel");
  }, { capture: true, passive: true });

  // 가설 a: 탭 도중 DOM 교체. 같은 탭의 pointerdown·pointerup·click 대상과 연결 상태를 비교한다.
  // pointerdown에서 pointerup까지 10px 넘게 움직였으면 스크롤(드래그)로 본다: click이 없는 게 정상이므로 경고하지 않고 "스크롤"로 남긴다.
  const scrollSlop = 10;
  const pointer = name => event => {
    if (inPanel(event)) return;
    const target = event.target;
    if (name === "pointerdown") { tapCount++; last = { down: target, up: null, clicked: false, n: tapCount, x: event.clientX, y: event.clientY, scroll: false, cancel: false, t: performance.now() }; }
    if (name === "pointercancel") {
      // 브라우저가 터치를 취소한 것. 좌표는 (0,0)이라 이동 거리는 계산하지 않는다. 빨간 경고 대상.
      last.cancel = true;
      write(`#${last.n ?? "?"} pointercancel 취소 ${event.pointerType} ${describe(target)} down 뒤 ${last.t ? Math.round(performance.now() - last.t) : "?"}ms touch-action=${target instanceof Element ? getComputedStyle(target).touchAction : "?"} y=${Math.round(scrollY)} ${vvText()} ${timing()}`, true);
      return;
    }
    if (name === "pointerup") last.up = target;
    const moved = Math.round(Math.hypot(event.clientX - (last.x ?? event.clientX), event.clientY - (last.y ?? event.clientY)));
    const scrolled = name !== "pointerdown" && moved > scrollSlop;
    if (scrolled) last.scroll = true;
    const same = !scrolled && last.down && target !== last.down ? ` ≠down(${last.down.isConnected ? "연결" : "분리됨"})` : "";
    write(`#${last.n ?? "?"} ${name} ${describe(target)} 연결=${target.isConnected} y=${Math.round(scrollY)} (${Math.round(event.clientX)},${Math.round(event.clientY)})${scrolled ? ` 스크롤(이동 ${moved}px)` : ""}${same}${event.defaultPrevented ? " 취소됨" : ""}${name === "pointerdown" ? ` ${nearest(event.clientX, event.clientY)} ${clickable(target) ? "" : "[빈 곳] "}${scrollNote()} ${timing()}` : ""}`, !target.isConnected && !scrolled || Boolean(same));
    if (name === "pointerup") last.upT = performance.now();
    if (name === "pointerup") {
      const n = last.n, downTarget = last.down, onControl = clickable(downTarget);
      if (scrolled) {
        // 10~20px 움직였는데 누를 수 있는 요소 위였고 click이 없으면 탭 의도였을 수 있다(스크롤로 처리됨). 20px 넘게는 확실한 스크롤.
        if (moved <= 20 && onControl) setTimeout(() => {
          if (last.n === n && !last.clicked && !event.defaultPrevented) write(`#${n} 탭 의도 가능(스크롤 처리됨): ${moved}px 움직였고 ${describe(downTarget)} 위에서 click 없음 ${scrollNote()} ${timing()}`, "orange");
        }, 500);
      } else if (!onControl) {
        write(`#${n} 빈 곳 탭(${describe(downTarget)}): click이 없어도 정상`);
      } else setTimeout(() => {
        if (last.n === n && !last.clicked && !last.scroll && !last.cancel && !event.defaultPrevented) {
          write(`#${n} pointerup 뒤 500ms 안에 click 없음 (down 대상 ${downTarget?.isConnected ? "연결" : "분리됨"}, 초점=${describe(document.activeElement)}) ${scrollNote()} ${timing()}`, true);
        }
      }, 500);
    }
  };
  for (const name of ["pointerdown", "pointerup", "pointercancel"]) document.addEventListener(name, pointer(name), true);
  document.addEventListener("click", event => {
    if (inPanel(event)) return;
    last.clicked = true;
    const delay = last.upT ? Math.round(performance.now() - last.upT) : null;
    write(`#${last.n ?? "?"} click ${describe(event.target)} 연결=${event.target.isConnected}${delay !== null && delay > 250 ? ` ⏱pointerup→click 지연 ${delay}ms` : ""}`);
  }, true);
  document.addEventListener("focusin", event => { if (!inPanel(event)) write(`focus ${describe(event.target)}`); }, true);
  return (...args) => write(args.join(" "));
}
