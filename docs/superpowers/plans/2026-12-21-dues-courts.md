# 회비 납입 현황 · 코트 예약 기록 Implementation Plan

> **2026-12-21 회비 제거:** 회비(Task 2, Task 4와 회비 관련 부분)는 만든 뒤 쓰지 않기로 해 지웠다. 이 계획의 코트 예약 부분(Task 3, 5)만 남아 있다. 기록용으로 그대로 둔다.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 운영진 화면 `클럽 운영`에 회비(분기별 미납 계산)와 코트 예약(AI 붙여넣기 등록, 환불 계산, 예약자와 주고받은 돈) 장부를 더한다.

**Architecture:** 운영진 전용 Supabase 테이블 4개 + 계산 전용 순수 모듈 `dues.js`·`courts.js`(DOM·네트워크 없음, Node 테스트) + `app.js` 문자열 템플릿 화면. 기존 공 구입 기록과 "AI 대진 가져오기" 흐름을 그대로 따른다.

**Tech Stack:** 빌드 없는 ES 모듈, Supabase REST(`rest()`, `update()`, `remove()`, `adminRecords()`), `node --test`.

**Spec:** `docs/dues-courts-spec.md`

## Global Constraints

- 브랜치 `feat-dues-courts`. SQL·계산 모듈·화면 커밋을 나눈다. main 병합·push는 사용자 확인 후.
- 실명·금액 데이터는 저장소(코드, SQL 파일, 테스트, 커밋 메시지)에 넣지 않는다. 테스트의 계정 이름은 `클럽A`처럼 가짜로.
- 월 회비 20000원, 장부 시작 `2026-11`, 분기 1~3·4~6·7~9·10~12월.
- 환불: 우천 전액 / 클럽 사정 5일 전까지 전액, 4일 전~1일 전 10% 공제(원 단위 버림), 당일 신청·당일 취소 전액, 미리 예약 후 당일 취소 10% 공제.
- 배지는 상태·예외에만, 한 줄에 하나: 회비 `미납`, 예약 `사유 선택` > `반환 대기` > `미지급`(앞선 것만).
- 버튼·입력 44px, 목록 보조 버튼 36px, 입력 글자 16px. 날짜 칸은 CLAUDE.md 날짜·시간 칸 규칙. 월·분기 이동은 `‹ ›` 버튼(`input type="month"` 금지).
- 사용자 입력은 `escapeHtml`. 저장은 `run()`으로 감싸고, 저장 뒤 `data`를 고치지 않고 다시 불러온다.
- `app.js`·`style.css`를 바꾸면 `index.html`의 `?v=`를, 새 모듈을 import하면 `app.js` import의 `?v=`도 바꾼다.
- 화면은 목업 데이터로 390px·1280px 스크린샷을 사용자에게 보이고 확정 후 커밋. 로컬에서도 운영 DB에 붙으므로 저장 버튼은 목업으로만 누른다.

## Review Focus

1. AI가 TSV 대신 마크다운 표(`| a | b |`, 구분줄 `|---|`)로 답한 붙여넣기 → 같은 결과로 읽혀야 한다. (Task 3 테스트)
2. 이미 취소된 채로 처음 들어온 예약(사이트 목록에 예약취소로만 보임) → 새 행이 `canceled`, 취소일 오늘, 사유 비움 → `사유 선택` 배지. (Task 3)
3. 지급일·반환일·사유가 들어간 예약을 같은 캡처로 다시 붙여넣기 → 그 칸들이 지워지지 않고 "변화 없음". (Task 3)
4. 분기를 걸친 입금(2026-11 ~ 2027-01)이 2027년 1분기에서 1월분 납부로 잡힌다. (Task 2)
5. 회비 시작월이 분기 뒤인 사람(2027-04 시작)은 1분기 목록에 나오지 않고, 보관한 클럽원은 미납이 있을 때만 나온다. (Task 2, Task 4)

---

### Task 1: SQL — 테이블 4개와 권한 (완료)

**Files:** `sql/2026-12-21_dues_courts.sql`(구조·제약·트리거·RLS, 두 번 실행 안전), `sql/2026-12-21_dues_courts_seed_template.sql`(빈 양식. 채운 사본은 저장소에 올리지 않음)

**Interfaces — Produces (REST 테이블 이름은 `rest()`가 `ladder_`를 붙임):**
- `dues_members`: `player_id, dues_from, dues_until, created_at, updated_at`
- `dues_payments`: `id, player_id, paid_on, amount, from_month, to_month, note, created_at, updated_at`
- `court_accounts`: `id, label, sort_order, archived, created_at, updated_at`
- `court_bookings`: `id, booking_no, account_id, play_date, starts_at, ends_at, court, amount, applied_on, status('paid'|'canceled'), canceled_on, cancel_reason('rain'|'club'), refund_amount, reimbursed_on, returned_on, note, created_at, updated_at`. `booking_no` 유일(일반 unique, null 여러 개 가능)

- [x] 로컬 Postgres 16에서 두 번 실행 → 테이블 4·정책 4, 시드 두 번 → 중복 없음
- [x] 막힘 확인: 시작≥끝, 결제완료에 환불액, 환불액>금액, 모르는 사유, 같은 예약번호, 앞뒤 공백만 다른 계정 이름, from>to, 1일이 아닌 월, 입금 있는 선수 삭제
- [x] 운영 DB 실행 완료(2026-12-21, `ladder_admin` 정책 4개 확인)
- [ ] **사용자:** 시드 양식을 채워 실행(계정 클럽 명칭 5개, 회비 시작월, 기존 입금). 화면 확인은 목업으로 하므로 Task 2~5를 막지 않는다.

### Task 2: `dues.js` — 분기별 낼 달·미납 계산

**Files:** Create `dues.js`, Test `tests/dues.test.mjs`

**Interfaces — Produces** (월은 언제나 `"YYYY-MM"` 문자열, 분기는 `"YYYY-Qn"`):
- `export const DUES_START = "2026-11"`
- `export const DUES_RATES = [{ from: "2026-11", monthly: 20000 }]`
- `export function monthOf(date: string) -> "YYYY-MM"` (`"2027-01-01"` → `"2027-01"`)
- `export function quarterMonths(quarter: string) -> string[]` (`"2027-Q1"` → `["2027-01","2027-02","2027-03"]`)
- `export function quarterOf(month: string) -> string`, `export function shiftQuarter(quarter, delta) -> string`
- `export function rateFor(month, rates = DUES_RATES) -> number`
- `export function duesRows({ members, payments, players, quarter, rates = DUES_RATES }) -> Row[]`
  - `members`: `{player_id, dues_from, dues_until}`(DB 날짜 그대로), `payments`: DB 행, `players`: `{id, nickname, kind, archived}`
  - `Row = { player_id, nickname, dueMonths, paidMonths, unpaidMonths, carriedMonths, unpaidAmount, lastPaidOn }` — `dueMonths`는 이 분기의 낼 달, `carriedMonths`는 이 분기 이전의 미납 달(장부 시작 이후), `unpaidAmount`는 (미납 + 이월) 달의 `rateFor` 합. 낼 달 = `max(dues_from, DUES_START)` ~ `min(dues_until, 분기 끝)`.
  - 게스트 제외. 보관 선수는 `unpaidAmount > 0`일 때만. `dueMonths`·`carriedMonths`가 모두 비면 제외. 정렬: 미납 금액 큰 순 → 닉네임.
- `export function quarterSummary(rows) -> { paidCount, total, received, remaining }`
- `export function suggestPayment(row) -> { from_month: "YYYY-MM-01", to_month, amount }` (이월+미납 달 전체, 연속이 아니면 가장 이른 연속 구간)
- `export function paymentMismatch(payment, rates = DUES_RATES) -> boolean` (금액 ≠ 덮는 달들의 회비 합)

- [ ] **Step 1: 실패하는 테스트** — `tests/dues.test.mjs` (가짜 이름 A~F)
  - `quarterMonths("2027-Q1")` = `["2027-01","2027-02","2027-03"]`, `shiftQuarter("2027-Q1", -1)` = `"2026-Q4"`
  - 기존 회원 A(시작 2026-11-01, 입금 2026-11~2027-01 60000) 2027-Q1 → `unpaidMonths ["2027-02","2027-03"]`, `unpaidAmount 40000`, `paidMonths ["2027-01"]`
  - 12월 가입 B(2026-12-01, 입금 2026-12~2027-01 40000) → 40000
  - 1월 시작 C(2027-01-01, 입금 없음) → 60000
  - 2월 가입 D(시작 2027-03-01) → `dueMonths ["2027-03"]`, 20000
  - 3월 가입 E(시작 2027-04-01) → 2027-Q1 결과에 없음
  - 이월: A가 1분기에 안 내고 2027-Q2 → `carriedMonths ["2027-02","2027-03"]`, `unpaidAmount 100000`
  - 종료: F(2026-11-01 ~ 2027-02-01) 2027-Q1 → `dueMonths ["2027-01","2027-02"]`
  - 보관: 완납한 보관 선수는 없음, 미납 있는 보관 선수는 있음
  - 2026-Q4에서 A는 11·12월이 납부(분기 걸친 입금)
  - 인상: `rates [{from:"2026-11",monthly:20000},{from:"2027-04",monthly:25000}]`로 C의 2027-Q2 미납(1~3월 미납 이월 포함) = 60000 + 75000
  - `paymentMismatch({from_month:"2027-02-01",to_month:"2027-03-01",amount:40000})` false, amount 30000이면 true
  - `suggestPayment`(A의 2027-Q1 줄) = `{from_month:"2027-02-01", to_month:"2027-03-01", amount:40000}`
- [ ] **Step 2:** `node --test tests/dues.test.mjs` → FAIL(모듈 없음)
- [ ] **Step 3:** `dues.js` 구현(위 시그니처). 날짜는 문자열 연산만(`Date` 시간대 함정 피함)
- [ ] **Step 4:** `node --test tests/dues.test.mjs` PASS, `node --input-type=module --check < dues.js`
- [ ] **Step 5:** Commit `회비 계산 모듈 dues.js와 테스트`

### Task 3: `courts.js` — 환불, 붙여넣기 해석, 비교, 배지, 월 합계

**Files:** Create `courts.js`, Test `tests/courts.test.mjs`

**Interfaces — Produces:**
- `export function refundFor({ amount, play_date, canceled_on, applied_on, reason }) -> { refund, deduction }` (날짜 `"YYYY-MM-DD"`; `reason` 없으면 `null` 반환)
- `export const BOOKING_HEADER = ["계정","예약번호","이용일","시작","끝","코트","금액","상태","신청일"]`
- `export function bookingPrompt(accounts) -> string` (AI 요청문. 클럽 명칭 목록, 머리줄, 규칙: 캡처마다 위에 클럽 명칭 한 줄·시간대 합치기·이어지지 않으면 줄 나누기·금액 숫자만·상태 두 값·학익배수지 외 제외·날짜 YYYY-MM-DD·표만 답하기)
- `export function parseBookingTable(text, accounts) -> { rows, errors }`
  - `rows[i] = { line, booking_no, account_id, play_date, starts_at: "HH:00", ends_at, court, amount, status: "paid"|"canceled", applied_on }`
  - 구분자 탭 → 없으면 `|`(마크다운 표, 구분줄 무시) → 쉼표. 머리줄·빈 줄 무시. 금액 `"2,500"`·`"2500원"` 허용(탭·`|` 구분일 때). 시각 `"20"`, `"20시"`, `"20:00"` 허용. 계정은 앞뒤 공백 무시하고 보관 안 된 계정 label과 일치.
  - `errors[i] = { line, text, reason }` — 모르는 계정, 모르는 상태, 날짜 형식, 시작≥끝, 코트 1~20 밖, 칸 수 부족, 붙여넣기 안 예약번호 중복
- `export function diffBookings(rows, existing) -> { added, changed: [{ row, before, fields }], same }` — 예약번호로 맞춤(예약번호 없는 줄은 언제나 `added`). 비교 칸: `account_id, play_date, starts_at, ends_at, court, amount, status, applied_on`만. 지급일·반환일·사유·환불액·메모는 비교·덮어쓰기 대상이 아님. DB의 `time`은 `"20:00:00"`으로 오므로 앞 5자로 비교.
- `export function importPayload(diff, { today, reimburseNew }) -> { inserts, updates: [{ id, body, updated_at }] }` — 새 `canceled` 줄은 `canceled_on: today`; 새 `paid` 줄은 `reimburseNew`면 `reimbursed_on: today`; `paid→canceled` 변경은 `canceled_on: today` 추가; `canceled→paid` 변경은 취소 칸 4개와 `returned_on`을 `null`로.
- `export function bookingFlag(b) -> "reason" | "return" | "unpaid" | null`
- `export function monthSummary(bookings, month, accounts) -> { sent, refunds, returned, toReturn, clubCost, byAccount: [{ account_id, label, ...같은 다섯 값 }] }` — 이용일 기준 월. `sent`=지급일 있는 예약 금액 합, `refunds`=취소 예약 환불액 합, `returned`=반환일 있는 환불액 합, `toReturn`=refunds−returned, `clubCost`=sent−refunds.

- [ ] **Step 1: 실패하는 테스트** — `tests/courts.test.mjs` (계정 `클럽A`, `클럽B`)
  - `refundFor` 이용일 `2026-12-24`, 금액 2500: 우천·`12-23` → 2500/0; 클럽·`12-19`(5일 전) → 2500/0; 클럽·`12-20`(4일 전) → 2250/250; 클럽·`12-23` → 2250/250; 클럽·당일·신청 `12-24` → 2500/0; 클럽·당일·신청 `11-25` → 2250/250; 금액 1250·4일 전 → 1125/125; 사유 없음 → `null`
  - `parseBookingTable`: 캡처 예시 `클럽A\t342296\t2026-12-31\t20\t22\t3\t2,500\t결제완료\t2026-11-25` → `{booking_no:"342296", starts_at:"20:00", ends_at:"22:00", court:3, amount:2500, status:"paid"}`; 같은 내용의 마크다운 표(머리줄+`|---|`) → 같은 rows; 쉼표 구분 `클럽A,342148,2026-12-03,20,22,4,2500,결제완료,2026-11-25` → 1행; `20시`/`20:00` → `"20:00"`; `클럽C` → error "계정"; `22`/`20` → error; 같은 예약번호 두 줄 → 둘째 줄 error; 계정 `" 클럽A "` → 일치
  - `diffBookings`: 새 번호 → added; 상태만 바뀜 → changed `fields ["status"]`; 기존 행(`starts_at "20:00:00"`)에 `reimbursed_on`, `returned_on`, `cancel_reason` 있음 + 같은 줄 → same (Review Focus 3)
  - `importPayload`(today `2026-12-28`): 처음 보는 예약취소 줄 → insert `status canceled, canceled_on 2026-12-28`, `cancel_reason` 없음 → `bookingFlag` = `"reason"` (Review Focus 2); `reimburseNew:true`인 새 결제완료 → `reimbursed_on 2026-12-28`; paid→canceled → update body에 `status, canceled_on`만(지급일 없음)
  - `bookingFlag`: 취소·사유 없음 → reason; 취소·사유·환불 2250·반환일 없음 → return; 결제완료·지급일 없음 → unpaid; 우천·환불 2500·반환일 있음 → null; 취소·환불 0 → null
  - `monthSummary`(2027-01): 지급 3건 7500, 그중 1건 클럽 사정 취소 환불 2250 미반환 → `{sent:7500, refunds:2250, returned:0, toReturn:2250, clubCost:5250}`, 계정별 합이 전체와 같음
- [ ] **Step 2:** `node --test tests/courts.test.mjs` → FAIL
- [ ] **Step 3:** `courts.js` 구현. 날짜 차이는 `Date.UTC`로 일 수 계산
- [ ] **Step 4:** `node --test tests/*.test.mjs` 전체 PASS, `--check`
- [ ] **Step 5:** Commit `코트 예약 계산 모듈 courts.js와 테스트`

### Task 4: 화면 — 클럽 운영 하위 탭 + 회비

**Files:** Modify `app.js`, `style.css`, `index.html`(`?v=`)

**Interfaces — Consumes:** Task 2 전부. **Produces:** 전역 `clubTab = "dues"|"courts"|"ball"`, `duesQuarter`(기본 오늘의 분기), `ledger = { duesMembers, duesPayments, courtAccounts, courtBookings } | null`

- [ ] **Step 1:** `load()`의 운영 분기에서 `loadLedger()`(4개 `adminRecords`, 실패 시 `null` — `loadBalls()`와 같은 방식)를 `balls`와 함께 부른다. 회원 모드에서는 부르지 않는다.
- [ ] **Step 2:** `adminView()`의 `club: ballStockPanel`을 `club: clubPanel`로. `clubPanel()`은 모임 메뉴와 같은 하위 탭 마크업(`회비 · 코트 예약 · 공`) + 해당 패널. `공` 탭은 기존 `ballStockPanel()` 그대로.
- [ ] **Step 3:** `duesPanel()` — 스펙 5.4: `‹ 2027년 1분기 ›`(장부 시작 분기 이전 버튼 비활성), 요약 줄(`quarterSummary`), 줄(`미납`은 배지, 완납은 메타 `완납 · 2/3 입금`), 줄 누르면 그 사람 입금 기록 + `입금 추가` 폼(`suggestPayment`로 채움, 입금일 오늘, 시작월·끝월 두 선택 상자), 아래 `입금 기록` 목록(최근 순, 수정·삭제, `paymentMismatch`면 메타에 "금액 확인"). 저장 `data-action="dues-payment"` → `post`/`update("dues_payments")`, 삭제는 확인 후 `remove`.
- [ ] **Step 4:** 선수 메뉴 클럽원 [관리] 패널에 `회비 시작월`·`마지막 월` 선택 상자(장부 시작~내년 12월, 비우면 대상 아님)와 안내 "가입한 달은 면제라 다음 달을 고르세요." 저장은 `dues_members` upsert(`on_conflict=player_id`)·비우면 삭제.
- [ ] **Step 5:** 목업 데이터(Task 2 테스트의 A~F)로 390px·1280px 스크린샷 → 사용자 확인. `frontend-design` 적용, `design:accessibility-review`로 대비·터치 영역 확인.
- [ ] **Step 6:** `--check`, `?v=` 갱신, Commit `클럽 운영 하위 탭과 회비 화면` (화면 커밋)

### Task 5: 화면 — 코트 예약

**Files:** Modify `app.js`, `style.css`, `index.html`

**Interfaces — Consumes:** Task 3 전부, Task 4의 `clubTab`·`ledger`. **Produces:** 전역 `courtMonth`(기본 이번 달 `"YYYY-MM"`), `courtImport = { text, preview, reimburseNew: true } | null`

- [ ] **Step 1:** `courtsPanel()` — 스펙 6.4: `‹ 2027년 1월 ›`, 요약 줄(`monthSummary`), 접힌 클럽 명칭별 합계, 날짜순 예약 줄(취소 흐리게, `bookingFlag` 배지 하나, `반환 대기`엔 `반환 받음`, `미지급`엔 `보냄` 36px 버튼 → 오늘 날짜로 `update`).
- [ ] **Step 2:** `예약 추가`/줄 누르기 → 폼: 계정(선택), 예약번호, 이용일, 시작·끝(시 단위 선택 상자 6~23), 코트, 금액, 신청일, 지급일(기본 오늘), 메모. 상태가 취소면 취소일·사유(우천/클럽 사정)·환불액(`refundFor`로 채우고 사유·취소일 바꾸면 다시 채움, 직접 고치면 유지)·반환일. 삭제는 확인 후.
- [ ] **Step 3:** `AI로 한꺼번에 등록` → `AI 요청문 복사`(`bookingPrompt`, 복사 실패 시 기존 `window.prompt` 방식) + 붙여넣기 칸 + `미리보기` → `새 N · 바뀜 N(바뀐 칸 이름) · 변화 없음 N · 오류 N(줄 번호와 이유)` + 체크 "새 예약은 오늘 예약자에게 보낸 것으로"(기본 켬) + `저장`(오류가 있어도 나머지는 저장 가능, 안내). 저장은 `importPayload` → inserts 한 번에 `post`, updates는 `update(…, "&updated_at=eq.…")`로 충돌 확인.
- [ ] **Step 4:** 접힌 `예약 계정` 칸: 클럽 명칭 바꾸기·추가·보관.
- [ ] **Step 5:** 목업으로 390px·1280px 스크린샷(평소, 배지 셋, 붙여넣기 미리보기, 취소 폼) → 사용자 확인.
- [ ] **Step 6:** `--check`, `?v=`, Commit `코트 예약 화면과 AI 붙여넣기 등록`

### Task 6: 문서

**Files:** Modify `docs/dues-courts-spec.md`(구현하며 바뀐 점), `CLAUDE.md`

- [ ] 데이터 필드에 4개 테이블, 화면 구조의 `클럽 운영` 하위 탭, 코드 흐름에 "회비·예약 계산은 `dues.js`·`courts.js`만, 화면은 결과만 보임", 실행과 확인에 `node --test tests/*.test.mjs`, 결정 기록 2026-12-21(카카오뱅크 연동 안 함 이유, 회비 대상 테이블 분리 이유, 예약번호 기준 갱신, 계정은 클럽 명칭).
- [ ] Commit `docs: 회비·코트 예약 명세와 CLAUDE.md`
- [ ] 사용자 폰 확인(카카오톡 인앱 포함) 후 main 병합·push
