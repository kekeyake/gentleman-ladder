# Gentleman Ladder — 작업 가이드

젠틀맨 테니스 클럽의 복식 대진, 경기 기록, 레이팅을 관리하는 모바일 웹앱이다.
이 파일은 Claude(앱/Claude Code)와 사람이 같은 기준으로 작업하기 위한 메모다.

## 서비스 개요

- 사용자
  - **회원(공개 화면):** 공유 링크로 대진과 결과를 확인하고, 리턴 자리와 점수를 입력한다.
  - **운영진(관리자 화면, `?admin=1`):** 선수 등록, 모임 생성, 참가 명단, 고정 페어, 대진 등록과 수정, 스코어 정정, 모임 마감·취소, 레이팅을 관리한다.
- 실사용 환경: 코트 옆에서 휴대폰으로 확인한다. 야외 햇빛, 한 손 조작, 짧은 확인 시간을 전제로 한다.
- 운영 흐름: 관리자 로그인 → 선수 등록 → 모임 생성 → 참가 명단 → 코트별 대진 → 공개·링크 공유 → 스코어 저장 → 모임 마감

## 기술 스택과 구조

빌드 도구와 프레임워크가 없는 정적 사이트이며 GitHub Pages로 배포한다.

| 파일 | 역할 |
|---|---|
| `index.html` | 셸(헤더, 히어로, `#app` 마운트, 토스트) |
| `app.js` | 전체 UI 렌더링(문자열 템플릿 → `innerHTML`), 이벤트, Supabase 호출 |
| `rating.js` | Glicko-2 레이팅 계산(시작 1000, 배치 경기 10) |
| `positions.js` | 리턴 자리(듀스/애드), 선수 전적·요약 |
| `style.css` | 전체 스타일(CSS 변수 기반) |

- 데이터: Supabase REST/RPC를 사용한다(`ladder_players`, `ladder_meetings`, `ladder_matches` 테이블, `ladder_public_schedule`, `ladder_submit_public_score`, `ladder_save_public_positions`, `ladder_manage_meeting` 등 RPC).
- 공개 화면은 `ladder_public_schedule` RPC 하나로 `{ players, meetings, matches }`를 받는다.
- 캐시 무효화: `index.html`의 `style.css?v=...`, `app.js?v=...` 쿼리를 변경할 때마다 새 값으로 바꾼다.

### 데이터 필드(주요)

- player: `id, nickname, kind(member|guest), archived, club_role, note`
- meeting: `id, meeting_date, venue, starts_at, ends_at, courts[], roster[], fixed_pairs[], shared, closed, cancellation_reason`
- match: `id, meeting_id, round, court, a1, a2, b1, b2, score_a, score_b, mode(ladder|casual), canceled, a_deuce, b_deuce, timed, score_entry_locked, position_entry_locked, correction`

## 작업 원칙

- **기능 로직과 화면을 분리해서 바꾼다.** UI 개선 작업에서는 데이터 처리, 레이팅 계산, Supabase 호출을 건드리지 않는다. 바꿔야 할 때는 먼저 말하고 별도 커밋으로 나눈다.
- 프레임워크나 빌드 도구를 새로 들이지 않는다. 정적 파일 그대로 Pages에 배포되어야 한다.
- 사용자 입력은 반드시 `escapeHtml`을 거쳐 템플릿에 넣는다.
- 작업은 브랜치에서 하고, 화면 변경은 모바일(390px)과 데스크톱(1280px) 스크린샷으로 전후를 비교한다.
- 로컬 확인은 `python3 -m http.server`로 띄운다. Supabase에 접속할 수 없으면 `ladder_public_schedule` 응답을 목업 JSON으로 가로채서 확인한다.

## 디자인 기준

### 브랜드

- 톤: "코트 밖에선 신사, 코트 안에선 승부사." 클래식 클럽의 품격과 경기의 긴장감을 함께 담는다.
- 자산: `gentlemen-header.webp`(워드마크), `gentlemen-logo.webp`(왕관 G 엠블럼), 공유 이미지 2종
- 기본 색: 블랙 `#000`/`#161610`, 아이보리 `#f3ead1`, 골드 `#cfaa53`, 딥그린 `#1B4D3E`
- 헤더와 히어로의 블랙·골드 톤이 본문까지 이어져야 한다. 본문만 일반 관리툴처럼 보이지 않게 한다.

### 화면 원칙

1. **가장 먼저 보이는 것:** 오늘 모임의 현재 순서 대진. 히어로나 장식이 첫 화면을 차지하지 않는다.
2. **팀 묶음이 한눈에:** 같은 팀 두 명은 시각적으로 묶고, 두 팀 사이에는 분명한 구분(vs, 점수)을 둔다.
3. **승패는 이름에서 바로 보인다:** 이긴 팀을 굵기와 색으로 강조하고, 작은 칩에만 의존하지 않는다.
4. **상태별 모양:** 기록 완료, 진행·예정, 취소 경기를 모양만 봐도 구분할 수 있게 한다.
5. **보조 동작은 접는다:** 리턴 자리, 점수 입력처럼 일부 사람만 쓰는 동작이 카드마다 반복되어 화면을 무겁게 만들지 않게 한다.
6. **야외 가독성:** 본문 대비는 WCAG AA 이상, 터치 영역은 44px 이상으로 한다. 밑줄 링크를 남발하지 않는다.
7. **데스크톱:** 카드가 화면 폭만큼 늘어나지 않게 최대 폭을 제한하거나 다단으로 배치한다.

### 작업할 때 쓰는 스킬

- 진단: `design:design-critique`, `design:accessibility-review`
- 방향과 구현: `frontend-design`(UI를 새로 만들거나 재구성할 때 기본으로 적용)
- 요구사항 정리: `superpowers:brainstorming`

## 결정 기록

- 2026-12-10: 공개 화면 1차 진단을 완료했다. 브랜드 톤 단절, 첫 화면 정보 위계, 팀 구분과 승패 표시, 예정 경기 카드 무게, 데스크톱 시선 이동을 개선 과제로 정했다. 랭킹은 현재 관리자 화면에만 있다.
- 2026-12-10: 1차 시안(전면 재구성, 녹색 보드 타일)은 기존 화면보다 못하다는 판단으로 폐기했다. 기존 구조를 유지하고 다음만 바꾸는 v2로 진행한다: 헤더와 슬로건을 하나의 검은 띠로 합침, UI 색을 로고 팔레트(블랙·아이보리·골드)로 통일, 점수만 검은 전광판 + 콘덴스드 숫자 + 골드 승리 표시로 스포티하게.
- 2026-12-10: v2(로고 팔레트 통일 + 전광판 점수)도 보류했다. 로고만으로 전체 톤을 맞추기는 어렵다고 보고 브랜드 톤은 별도 아이디어로 다시 검토한다. 우선 기존 스타일을 유지한 채 컨트롤 크기·모양 통일(입력/셀렉트 44px, 목록 안 보조 버튼 36px)과 중복 문구 정리를 먼저 진행한다.
