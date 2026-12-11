# CLAUDE.md

Claude(Claude Code, claude.ai)가 이 저장소에서 작업할 때 읽는 작업 지침입니다.
서비스 소개, 화면 기능, 레이팅 방식은 `README.md`를 먼저 읽으세요.
이 파일은 공개 저장소에 있으므로 비밀번호, 키, 개인정보, 내부 운영 메모를 적지 않습니다.

## 사용 환경

- 회원은 코트 옆에서 휴대폰으로 봅니다. 야외 햇빛, 한 손 조작, 짧은 확인 시간을 전제로 설계합니다.
- 운영진도 주로 휴대폰으로 모임을 운영합니다.

## 코드 원칙

- 빌드 도구와 프레임워크를 들이지 않습니다. 정적 파일 그대로 GitHub Pages에 배포되어야 합니다.
- 화면은 `app.js`에서 문자열 템플릿으로 그립니다. 사용자 입력은 반드시 `escapeHtml`을 거쳐 넣습니다.
- 화면 작업과 로직 작업을 섞지 않습니다. 화면을 바꿀 때는 데이터 처리, 레이팅 계산, Supabase 호출을 건드리지 않고, 바꿔야 하면 먼저 알립니다.
- `app.js`나 `style.css`를 바꾸면 `index.html`의 `?v=` 값을 새 값으로 바꿉니다.
- 데이터베이스 변경이 필요하면 SQL을 따로 제공하고, 화면 파일보다 먼저 적용하도록 안내합니다. 여러 번 실행해도 안전하게 씁니다.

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

- 결과물은 바뀐 파일만 압축해서 전달합니다. 파일명: `gentleman-ladder_v번호_변경내용_날짜.zip`
- SQL은 답변 안에 미리보기로 보여주고, 사용자가 Supabase SQL Editor에서 직접 실행합니다.
- 작업 환경에서 Supabase에 접속할 수 없으면 목업 데이터로 화면을 확인합니다.
- UI 작업에는 `frontend-design` 스킬을, 점검에는 `design:design-critique`, `design:accessibility-review`를 씁니다.
