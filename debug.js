// 임시 진단 모드(?debug=1일 때만 app.js가 불러온다). 모바일에서 "버튼을 눌러도 동작하지 않는" 현상의 원인을 찾기 위한 기록용이다.
// 앱 동작을 바꾸지 않는다: 이벤트는 캡처 단계에서 읽기만 하고, 패널은 pointer-events: none(복사 버튼 제외)이다.
// 원인이 나오면 이 파일과 app.js의 debugLog 호출을 지운다.
const lines = [];
let panel, body, last = { down: null, up: null };
let tapCount = 0;
const t = () => (performance.now() / 1000).toFixed(2);

function describe(node) {
  if (!node || node === document) return String(node);
  if (!(node instanceof Element)) return node.nodeName;
  const data = [...node.attributes].filter(a => a.name.startsWith("data-")).slice(0, 2).map(a => `${a.name}=${a.value.slice(0, 14)}`).join(" ");
  const text = (node.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 10);
  return `${node.tagName.toLowerCase()}${node.id ? "#" + node.id : ""}${node.classList.length ? "." + [...node.classList].slice(0, 2).join(".") : ""}${data ? "[" + data + "]" : ""}${text ? ` "${text}"` : ""}`;
}

function write(text, warn = false) {
  const line = `${t()} ${text}`;
  lines.push(line);
  if (lines.length > 80) lines.shift();
  if (!body) return;
  body.textContent = lines.slice(-16).join("\n");
  body.dataset.warn = warn ? "1" : "";
  if (warn) console.warn("[debug]", line); else console.log("[debug]", line);
}

const inPanel = event => panel?.contains(event.target);

export function startDebug(queue = []) {
  panel = document.createElement("div");
  panel.id = "debug-panel";
  panel.style.cssText = "position:fixed;left:0;right:0;bottom:0;z-index:2147483647;pointer-events:none;font:10px/1.35 ui-monospace,Menlo,monospace;color:#fff;background:rgba(0,0,0,.82);padding:4px 6px 4px 6px;max-height:34vh;overflow:hidden;white-space:pre-wrap;word-break:break-all";
  body = document.createElement("div");
  const copy = document.createElement("button");
  copy.textContent = "복사";
  copy.style.cssText = "position:absolute;right:4px;top:-30px;pointer-events:auto;font:12px sans-serif;padding:4px 10px;min-height:28px";
  copy.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(lines.join("\n")); copy.textContent = "복사됨"; } catch { copy.textContent = "복사 실패"; }
    setTimeout(() => (copy.textContent = "복사"), 1500);
  });
  panel.append(body, copy);
  document.body.append(panel);

  write(`debug 시작 UA=${navigator.userAgent.replace(/\s+/g, " ").slice(0, 80)}`);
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

  // 가설 c: 스크롤 위치 변화.
  let y = scrollY;
  window.addEventListener("scroll", () => {
    const next = Math.round(scrollY);
    if (Math.abs(next - y) >= 1) { write(`scroll ${y}→${next}`); y = next; }
  }, { passive: true });

  // 가설 a: 탭 도중 DOM 교체. 같은 탭의 pointerdown·pointerup·click 대상과 연결 상태를 비교한다.
  const pointer = name => event => {
    if (inPanel(event)) return;
    const target = event.target;
    if (name === "pointerdown") { tapCount++; last = { down: target, up: null, clicked: false, n: tapCount }; }
    if (name === "pointerup") last.up = target;
    const same = last.down && target !== last.down ? ` ≠down(${last.down.isConnected ? "연결" : "분리됨"})` : "";
    write(`#${last.n ?? "?"} ${name} ${describe(target)} 연결=${target.isConnected} y=${Math.round(scrollY)} (${Math.round(event.clientX)},${Math.round(event.clientY)})${same}${event.defaultPrevented ? " 취소됨" : ""}`, !target.isConnected || Boolean(same));
    if (name === "pointerup") {
      const n = last.n, downTarget = last.down;
      setTimeout(() => {
        if (last.n === n && !last.clicked && !event.defaultPrevented) {
          write(`#${n} ⚠ pointerup 뒤 500ms 안에 click 없음 (down 대상 ${downTarget?.isConnected ? "연결" : "분리됨"}, 초점=${describe(document.activeElement)})`, true);
        }
      }, 500);
    }
  };
  for (const name of ["pointerdown", "pointerup", "pointercancel"]) document.addEventListener(name, pointer(name), true);
  document.addEventListener("click", event => {
    if (inPanel(event)) return;
    last.clicked = true;
    write(`#${last.n ?? "?"} click ${describe(event.target)} 연결=${event.target.isConnected}`);
  }, true);
  document.addEventListener("focusin", event => { if (!inPanel(event)) write(`focus ${describe(event.target)}`); }, true);
  return (...args) => write(args.join(" "));
}
