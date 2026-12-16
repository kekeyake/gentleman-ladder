# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Claude(Claude Code, claude.ai)가 이 저장소에서 작업할 때 읽는 작업 지침입니다.
서비스 소개, 화면 기능, 레이팅 방식은 `README.md`를 먼저 읽으세요.
이 파일은 공개 저장소에 있으므로 비밀번호, 키, 개인정보, 내부 운영 메모를 적지 않습니다.

## 사용 환경

- 회원은 코트 옆에서 휴대폰으로 봅니다. 야외 햇빛, 한 손 조작, 짧은 확인 시간을 전제로 설계합니다.
- 운영진도 주로 휴대폰으로 모임을 운영합니다.

## 실행과 확인

빌드, 린트, 자동 테스트는 없습니다.

```bash
python -m http.server 8000                  # 회원: http://localhost:8000/  운영: /?admin=1
node --input-type=module --check < app.js   # 문법 검사 (rating.js, positions.js도 같은 방식)
```

- ES 모듈이라 `index.html`을 파일로 직접 열면 동작하지 않습니다. 반드시 서버로 엽니다.
- **로컬에서 열어도 운영 중인 Supabase에 연결됩니다.** 점수·리턴 자리·새 공 저장은 실제 데이터를 바꾸므로, 저장 동작은 목업 데이터로 확인합니다.
- `rating.js`와 `positions.js`는 DOM과 네트워크를 쓰지 않는 순수 모듈이라, Node에서 import해 `{ players, meetings, matches }`를 넣고 계산만 따로 확인할 수 있습니다.

## 코드 흐름

- **데이터와 화면:** `load()`가 전체 데이터를 받아 전역 `data`를 통째로 바꾸고, `render()`가 `#app`의 `innerHTML`을 전부 다시 그립니다. 저장한 뒤에는 `data`를 직접 고치지 않고 `load()`를 다시 부릅니다. 레이팅 캐시(`ratingDetails()`)가 `data` 객체가 바뀌었는지로 갱신을 판단하기 때문입니다.
- **화면 상태:** 선택한 모임, 탭, 열린 다이얼로그는 `app.js` 위쪽의 전역 변수(`selected`, `adminMenu`, `meetingTab`, `publicSheet` 등)에 둡니다. DOM에만 있는 상태는 다시 그릴 때 사라집니다.
- **이벤트:** 요소마다 붙이지 않고 `root`에 위임합니다. 폼은 `data-action`, 버튼은 `data-click` 등의 `data-*` 속성으로 구분해 파일 아래쪽의 `submit`·`click` 리스너에서 처리합니다. 저장 동작은 중복 실행 방지와 오류 알림을 맡는 `run()`으로 감쌉니다.
- **회원과 운영의 데이터 경로:** 회원은 `ladder_public_schedule` 등 RPC만 쓰고, 운영은 로그인 후 `ladder_*` 테이블을 `rest()`·`update()`로 직접 읽고 씁니다. 회원에게 새 데이터를 보여주려면 화면 코드뿐 아니라 RPC의 SQL도 바꿔야 합니다.
- **동시 수정 방지:** 운영진과 회원이 동시에 저장할 수 있어, 경기를 수정할 때는 `unchangedMatch()`·`unchangedPositions()` 조건이나 RPC의 `p_lineup`·`p_previous_*` 값으로 그 사이 바뀌지 않았는지 확인합니다. 새 저장 기능도 이 방식을 따릅니다.
- **다이얼로그 재사용:** `rosterSheet()`와 `ballSheet()`는 `meetingRoster()`와 `ballUsagePanel()`이 만든 HTML에서 `</summary>`와 마지막 `</details>` 사이를 잘라 씁니다. 두 함수의 `<details>` 구조를 바꾸면 다이얼로그도 확인합니다.
- **스코어 규칙:** `rating.js`의 `scoreKind()`, `app.js`의 `scorePayload()`, DB 제약·RPC에 나뉘어 있으므로 바꿀 때 함께 맞춥니다.

## 코드 원칙

- 빌드 도구와 프레임워크를 들이지 않습니다. 정적 파일 그대로 GitHub Pages에 배포되어야 합니다.
- 화면은 `app.js`에서 문자열 템플릿으로 그립니다. 사용자 입력은 반드시 `escapeHtml`을 거쳐 넣습니다.
- 화면 작업과 로직 작업을 섞지 않습니다. 화면을 바꿀 때는 데이터 처리, 레이팅 계산, Supabase 호출을 건드리지 않고, 바꿔야 하면 먼저 알립니다.
- `app.js`나 `style.css`를 바꾸면 `index.html`의 `?v=` 값을 새 값으로 바꿉니다. `rating.js`나 `positions.js`를 바꾸면 `app.js` 맨 위 import의 `?v=` 값과 `index.html`의 `app.js` `?v=` 값을 모두 바꿉니다.
- 데이터베이스 변경은 아래 `데이터베이스(SQL)` 절차를 따릅니다. SQL은 여러 번 실행해도 안전하게 쓰고, 화면 파일보다 먼저 적용합니다.

### 데이터 필드(주요)

- player: `id, nickname, kind(member|guest), archived, club_role, note, start_rating`
- meeting: `id, meeting_date, venue, starts_at, ends_at, courts[], roster[], fixed_pairs[], shared, closed, cancellation_reason, ball_usage`
- match: `id, meeting_id, round, court, a1, a2, b1, b2, score_a, score_b, mode(ladder|casual), canceled, a_deuce, b_deuce, timed, tiebreak_points`
- `timed`는 DB 트리거가 스코어로 정합니다(양 팀 5게임 이하, 5:5 제외). 스코어 규칙은 테이블 제약으로 막혀 있습니다.
- ball purchase: `id, purchased_on, boxes | cans, note, created_at, updated_at`

## 화면 구조

- **회원 화면:** 상단에 모임 날짜(‹ › 이동, 누르면 달력), 상태 배지, `참가 명단`·`새 공 추가` 버튼(다이얼로그). 그 아래 순서별 대진. 시간은 평소와 다를 때만, 코트 목록은 대진 카드에만 표시합니다. 캔볼 재고와 합계는 회원에게 보여주지 않습니다.
- **운영 화면:** 메뉴 4개(모임·선수·기록·클럽 운영). 데스크톱은 왼쪽 메뉴, 모바일은 하단 탭. 모임 메뉴는 상단에 모임 선택과 공개·마감을 두고 일정·참가 명단·대진 하위 탭으로 나눕니다. 처음 열면 모임 › 대진.
- 새 기능은 이 메뉴 구조 안에 넣습니다. 맞는 곳이 없으면 메뉴를 늘리기 전에 먼저 제안합니다.

## 디자인 기준

- 지금의 스타일(흰 카드, 딥그린 기본색, 블랙 헤더)을 유지합니다. 브랜드 톤 개편은 별도로 검토 중이므로 임의로 바꾸지 않습니다.
- 버튼·입력 크기: 기본 44px, 목록 안 보조 버튼 36px. 입력 글자는 16px.
- 화면 원칙
  1. 가장 먼저 보이는 것은 지금 모임의 대진입니다. 장식이 첫 화면을 차지하지 않게 합니다.
  2. 같은 팀은 묶어 보이게, 이긴 팀은 이름에서 바로 보이게 합니다.
  3. 일부 사람만 쓰는 동작(리턴 자리, 점수 입력, 새 공)은 접거나 다이얼로그로 뺍니다.
  4. 같은 정보를 한 화면에서 두 번 보여주지 않습니다(이름, 점수, 안내 문구).
  5. 본문 대비 WCAG AA 이상, 터치 영역 44px 이상.
- 화면을 바꾸면 모바일(390px)과 데스크톱(1280px)에서 확인하고, 사용자에게 전후 이미지를 보여준 뒤 확정합니다.

## 작업 방식

작업은 사용자 PC의 Claude Code로 이 저장소에서 직접 합니다.

- main에서 바로 고치지 않고 브랜치를 만들어 작업합니다(`ui-…`, `fix-…`, `feat-…`, `docs-…`).
- 화면 작업과 로직 작업(데이터 처리, 레이팅 계산, Supabase 호출, SQL)은 커밋을 나눕니다.
- 커밋 전에 바꾼 JS 파일마다 `node --input-type=module --check`로 문법을 검사하고, `?v=` 캐시 값을 규칙대로 바꿨는지 확인합니다.
- 화면을 바꾸면 로컬 서버에서 390px·1280px 전후 스크린샷을 보여주고 사용자가 확정한 뒤 커밋합니다.
- 로컬 서버도 운영 DB에 연결되므로, 화면 확인 중에는 저장 동작(점수, 리턴 자리, 새 공, 관리자 저장)을 누르지 않습니다. 저장 흐름은 목업 데이터로 확인합니다.
- push와 main 병합은 사용자가 확인한 뒤 합니다. main에 올라가면 GitHub Pages에 바로 배포됩니다.
- UI 작업에는 `frontend-design` 스킬을, 점검에는 `design:design-critique`, `design:accessibility-review`를 씁니다.

## 데이터베이스(SQL)

- SQL이 필요하면 작업 전에 사용자에게 Supabase 접속 방법을 요청합니다. Supabase CLI 로그인이나 DB 연결 문자열을 우선하고, 모든 권한을 우회하는 `service_role` 키는 꼭 필요할 때만 받습니다.
- 접속정보는 git에 올라가지 않는 `.env`(`.gitignore`에 포함)나 CLI 설정에만 둡니다. 이 저장소는 공개이므로 CLAUDE.md, 코드, 커밋 메시지, SQL 파일에 키·비밀번호·연결 문자열을 남기지 않습니다.
- 실행하기 전에 SQL 전문을 보여주고 사용자의 승인을 받습니다. 데이터를 지우거나 바꾸는 SQL은 영향받는 행을 먼저 조회해 보여줍니다.
- 실행한 SQL은 `sql/YYYY-MM-DD_변경내용.sql`로 저장소에 남깁니다.
- 회원 화면 데이터는 RPC를 거치므로, 회원에게 새 데이터를 보여주려면 RPC SQL도 함께 바꿉니다.
- 접속정보가 없거나 접속할 수 없으면 SQL을 미리보기로 주고, 사용자가 Supabase SQL Editor에서 직접 실행합니다.

## 결정 기록

최신 항목을 위에 둡니다.

### 2026-12-16

- **작업 방식 전환:** 결과물을 압축 파일로 주고받던 방식을 끝내고, Claude Code가 저장소에서 브랜치·커밋으로 작업합니다. SQL은 접속정보를 받아 승인 후 실행하고 `sql/`에 남깁니다.

### 2026-12-15

- **대진 취소:** 경기(`ladder_cancel_match`), 순서(`ladder_cancel_round`), 전체(`ladder_cancel_all`, 취소한 경기 수 반환) 단위로 RPC를 통해 취소합니다. 화면에서 `canceled`를 직접 바꾸지 않습니다. 취소 버튼은 마감 전이고 스코어가 없을 때만 보이며, 전체 취소는 스코어가 입력된 경기를 남깁니다. 취소 후에는 다시 불러오고 순서 필터를 `전체`로 돌립니다.
- **순서 정리:** 취소하면 DB가 스코어가 있는 마지막 순서 뒤의 대진을 빈틈없이 다시 번호 매깁니다(스코어가 없으면 1부터). 스코어가 있는 순서까지는 번호를 바꾸지 않습니다. 번호 정리는 DB(`ladder_compact_rounds`)가 맡고 화면에서 따로 계산하지 않습니다.
- **접전 위주 자동 대진:** 같은 날 파트너 중복 → 팀 평균 차이의 150점 초과분 → 나머지 비용 순으로 비교합니다. 파트너 중복을 피하는 것이 150점 기준보다 우선이므로, 인원이나 코트가 적으면 150점을 넘는 대진이 나올 수 있습니다.
