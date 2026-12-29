// 모임 결과 카드를 canvas에 그린다. 내용은 result.js의 resultSummary()가 고르고 여기서는 배치만 한다.
// 색은 이 카드 안에서만 쓴다. 로고(gentlemen-header.webp)는 불러온 것을 받고, 못 불러왔으면(null) 빼고 그린다.
const width = 1080;
const margin = 72;
const inner = width - margin * 2;
const black = "#000000"; // 로고 배경과 같아야 이음새가 안 보인다.
const ivory = "#F3E5C8";
const gold = "#C2942F";
const dim = "#9C9484";
const rule = "#4A3C1C";
const fonts = 'system-ui, "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
const weekdays = ["일", "월", "화", "수", "목", "금", "토"];

// 이름은 자르지 않는다(닉네임 최대 30자). 80%까지 줄여 한 줄에 들어가면 줄이고, 아니면 고른 길이의 여러 줄로 나눈다.
function fit(ctx, text, maxWidth, size, weight) {
  for (let smaller = size; smaller >= size * 0.8; smaller -= 2) {
    ctx.font = `${weight} ${smaller}px ${fonts}`;
    if (ctx.measureText(text).width <= maxWidth) return { size: smaller, lines: [text] };
  }
  ctx.font = `${weight} ${size}px ${fonts}`;
  const lines = [""];
  for (const char of text) {
    const line = lines.at(-1);
    if (!line || ctx.measureText(line + char).width <= maxWidth) { lines[lines.length - 1] += char; continue; }
    const space = line.lastIndexOf(" ");
    if (space > 0) { lines[lines.length - 1] = line.slice(0, space); lines.push(line.slice(space + 1) + char); }
    else lines.push(char.trimStart());
  }
  // 마지막 줄에 한두 글자만 남지 않게 윗줄에서 내려받는다.
  const last = lines.length - 1;
  while (last && lines[last].length < 3 && lines[last - 1].length > 3) {
    lines[last] = lines[last - 1].slice(-1) + lines[last];
    lines[last - 1] = lines[last - 1].slice(0, -1);
  }
  return { size, lines };
}

const label = person => person.name + (person.guest ? " (G)" : "");

function write(ctx, text, x, y, size, { color = ivory, weight = 400, align = "left" } = {}) {
  ctx.font = `${weight} ${size}px ${fonts}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
}

// 여러 이름을 " · "로 한 줄에 넣고, 넘치면 한 사람씩 줄을 나눈다. 그린 뒤의 y를 돌려준다.
function people(ctx, players, y, maxWidth, size, style) {
  const weight = style.weight ?? 400;
  ctx.font = `${weight} ${size}px ${fonts}`;
  const joined = players.map(label).join(" · ");
  const names = ctx.measureText(joined).width <= maxWidth ? [joined] : players.map(label);
  for (const name of names) {
    const fitted = fit(ctx, name, maxWidth, size, weight);
    for (const line of fitted.lines) {
      write(ctx, line, margin, y, fitted.size, style);
      y += size * 1.28;
    }
  }
  return y;
}

// 구분선. 가운데 짧은 표시는 코트 베이스라인의 센터 마크다.
function baseline(ctx, y) {
  ctx.fillStyle = rule;
  ctx.fillRect(margin, y, inner, 3);
  ctx.fillRect(width / 2 - 1.5, y, 3, 18);
}

function heading(ctx, title, y, note = "") {
  baseline(ctx, y);
  write(ctx, title, margin, y + 64, 44, { color: gold, weight: 700 });
  if (note) write(ctx, note, width - margin, y + 64, 36, { color: dim, align: "right" });
  return y + 152;
}

// 점수판: 이긴 팀이 위, 아이보리. 진 팀은 흐리게.
function scoreboard(ctx, teams, y) {
  for (const team of teams) {
    const color = team.won ? ivory : dim;
    const points = team.points === null ? "" : `(${team.points})`;
    ctx.font = `400 40px ${fonts}`;
    const pointsWidth = points ? ctx.measureText(points).width + 12 : 0;
    write(ctx, String(team.score), width - margin - pointsWidth, y + 24, 112, { color: team.won ? gold : dim, weight: 800, align: "right" });
    if (points) write(ctx, points, width - margin, y + 24, 40, { color: dim, align: "right" });
    y = people(ctx, team.players, y, inner - 210, 56, { color, weight: team.won ? 700 : 400 }) + 28;
  }
  return y - 36;
}

function paint(ctx, card, logo) {
  ctx.fillStyle = black;
  ctx.fillRect(0, 0, width, ctx.canvas.height);
  ctx.textBaseline = "alphabetic";
  let y = 24;
  if (logo) {
    const logoWidth = 480, logoHeight = Math.round(logoWidth * logo.height / logo.width);
    ctx.drawImage(logo, margin - 24, y, logoWidth, logoHeight); // 로고 그림 안의 왼쪽 여백만큼 당긴다.
    y += logoHeight;
  }
  y += 112;
  const [year, month, day] = card.date.split("-").map(Number);
  write(ctx, `${month}월 ${day}일 (${weekdays[new Date(Date.UTC(year, month - 1, day)).getUTCDay()]})`, margin, y, 88, { weight: 800 });
  y += 68;
  write(ctx, `${card.games}경기, ${card.people}명 참가`, margin, y, 46, { color: dim });
  y += 40;

  if (card.risers) {
    y = heading(ctx, "레이팅 최대 상승", y);
    write(ctx, `+${card.risers.delta}`, width - margin, y + 20, 112, { color: gold, weight: 800, align: "right" });
    for (const person of card.risers.players) y = people(ctx, [person], y, inner - 300, 72, { weight: 800 });
    y -= 40;
  }
  if (card.upset) {
    y = heading(ctx, card.upset.tiebreak ? "타이브레이크 업셋" : "업셋", y, `이긴 팀 예상 승률 ${card.upset.percent}%`);
    y = scoreboard(ctx, card.upset.teams, y);
  }
  if (card.tiebreak) y = scoreboard(ctx, card.tiebreak.teams, heading(ctx, "타이브레이크 승부", y));

  if (card.records.length) {
    y = heading(ctx, "전적", y) - 16;
    const gap = 56;
    const column = (inner - gap) / 2;
    // 두 열. 왼쪽 열을 위에서 아래로 채운 뒤 오른쪽 열로 간다.
    const rows = Math.ceil(card.records.length / 2);
    for (let row = 0; row < rows; row++) {
      let lineCount = 1;
      for (const [side, record] of [card.records[row], card.records[row + rows]].entries()) {
        if (!record) continue;
        const x = margin + side * (column + gap);
        const score = `${record.wins}승 ${record.losses}패${record.draws ? ` ${record.draws}무` : ""}`;
        ctx.font = `400 38px ${fonts}`;
        const scoreWidth = ctx.measureText(score).width;
        write(ctx, score, x + column, y, 38, { color: gold, align: "right" });
        const { size, lines } = fit(ctx, record.name, column - scoreWidth - 20, 44, 600);
        lines.forEach((line, index) => write(ctx, line, x, y + index * 54, size, { weight: 600 }));
        lineCount = Math.max(lineCount, lines.length);
      }
      y += lineCount * 54 + 20;
    }
  }
  return Math.ceil(y);
}

export function drawResultCard(canvas, card, logo) {
  canvas.width = width;
  canvas.height = 4000;
  const height = paint(canvas.getContext("2d"), card, logo); // 한 번 그려 높이를 잰다.
  canvas.height = height;
  paint(canvas.getContext("2d"), card, logo);
  return canvas;
}
