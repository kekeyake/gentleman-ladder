-- 회비 납입 현황 · 코트 예약 기록: 테이블과 권한
-- 명세: docs/dues-courts-spec.md 5·6장. 여러 번 실행해도 안전하다.
-- 실명·금액 데이터는 이 파일에 넣지 않는다(계정 클럽 명칭·회비 시작월·기존 입금은 SQL Editor에서 따로 넣는다).
begin;
set local lock_timeout = '5s';

-- 1. 회비 대상: 클럽원별 회비 시작월·마지막 월(매달 1일).
--    선수 테이블 칸이 아니라 따로 둔다. 회원 공개 함수가 선수 행을 어떻게 내보내든 섞이지 않게 하기 위해서다.
create table if not exists public.ladder_dues_members (
  player_id uuid primary key references public.ladder_players (id) on delete cascade,
  dues_from date not null,
  dues_until date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ladder_dues_members_from_check check (extract(day from dues_from) = 1),
  constraint ladder_dues_members_until_check
    check (dues_until is null or (extract(day from dues_until) = 1 and dues_from <= dues_until))
);

-- 2. 회비 입금: 1건이 from_month ~ to_month를 덮는다.
create table if not exists public.ladder_dues_payments (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.ladder_players (id) on delete restrict,
  paid_on date not null,
  amount integer not null,
  from_month date not null,
  to_month date not null,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ladder_dues_payments_amount_check check (amount between 0 and 10000000),
  constraint ladder_dues_payments_month_check
    check (extract(day from from_month) = 1 and extract(day from to_month) = 1 and from_month <= to_month),
  constraint ladder_dues_payments_note_check check (char_length(note) <= 200)
);

create index if not exists ladder_dues_payments_player_idx on public.ladder_dues_payments (player_id);

-- 3. 코트 예약 계정: label은 예약 사이트에 등록된 클럽 명칭(실명 금지).
create table if not exists public.ladder_court_accounts (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  sort_order integer not null default 0,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ladder_court_accounts_label_check check (char_length(btrim(label)) between 1 and 40)
);

create unique index if not exists ladder_court_accounts_label_key on public.ladder_court_accounts (btrim(label));

-- 4. 코트 예약 1건. 예약번호가 같으면 붙여넣기에서 새로 만들지 않고 갱신한다.
create table if not exists public.ladder_court_bookings (
  id uuid primary key default gen_random_uuid(),
  booking_no text,
  account_id uuid not null references public.ladder_court_accounts (id) on delete restrict,
  play_date date not null,
  starts_at time not null,
  ends_at time not null,
  court smallint not null,
  amount integer not null,
  applied_on date,
  status text not null default 'paid',
  canceled_on date,
  cancel_reason text,
  refund_amount integer,
  reimbursed_on date,   -- 클럽이 예약자에게 대관료를 보낸 날
  returned_on date,     -- 예약자가 환불액을 클럽에 돌려준 날
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- 비어 있는 예약번호(손으로 넣은 예약)는 여러 개여도 된다. 붙여넣기는 on_conflict=booking_no로 갱신한다.
  constraint ladder_court_bookings_no_key unique (booking_no),
  constraint ladder_court_bookings_no_check
    check (booking_no is null or char_length(btrim(booking_no)) between 1 and 30),
  constraint ladder_court_bookings_time_check check (starts_at < ends_at),
  constraint ladder_court_bookings_court_check check (court between 1 and 20),
  constraint ladder_court_bookings_amount_check check (amount between 0 and 10000000),
  constraint ladder_court_bookings_status_check check (status in ('paid', 'canceled')),
  constraint ladder_court_bookings_reason_check check (cancel_reason is null or cancel_reason in ('rain', 'club')),
  constraint ladder_court_bookings_refund_check
    check (refund_amount is null or refund_amount between 0 and amount),
  -- 결제완료 상태에는 취소 칸과 반환일이 없어야 한다.
  constraint ladder_court_bookings_paid_check
    check (status = 'canceled'
      or (canceled_on is null and cancel_reason is null and refund_amount is null and returned_on is null)),
  constraint ladder_court_bookings_note_check check (char_length(note) <= 200)
);

create index if not exists ladder_court_bookings_date_idx on public.ladder_court_bookings (play_date);
create index if not exists ladder_court_bookings_account_idx on public.ladder_court_bookings (account_id);

-- 5. updated_at 갱신과 created_at 보존은 캔볼 구매의 기존 함수를 함께 쓴다.
drop trigger if exists ladder_dues_members_touch on public.ladder_dues_members;
create trigger ladder_dues_members_touch before update on public.ladder_dues_members
  for each row execute function public.ladder_ball_purchases_touch();
drop trigger if exists ladder_dues_payments_touch on public.ladder_dues_payments;
create trigger ladder_dues_payments_touch before update on public.ladder_dues_payments
  for each row execute function public.ladder_ball_purchases_touch();
drop trigger if exists ladder_court_accounts_touch on public.ladder_court_accounts;
create trigger ladder_court_accounts_touch before update on public.ladder_court_accounts
  for each row execute function public.ladder_ball_purchases_touch();
drop trigger if exists ladder_court_bookings_touch on public.ladder_court_bookings;
create trigger ladder_court_bookings_touch before update on public.ladder_court_bookings
  for each row execute function public.ladder_ball_purchases_touch();

-- 6. 권한: 운영진만 읽고 쓴다. 회원 공개 함수는 만들지 않는다.
alter table public.ladder_dues_members enable row level security;
alter table public.ladder_dues_payments enable row level security;
alter table public.ladder_court_accounts enable row level security;
alter table public.ladder_court_bookings enable row level security;

revoke all on public.ladder_dues_members, public.ladder_dues_payments,
  public.ladder_court_accounts, public.ladder_court_bookings from public, anon, authenticated;
grant select, insert, update, delete on public.ladder_dues_members, public.ladder_dues_payments,
  public.ladder_court_accounts, public.ladder_court_bookings to authenticated;

drop policy if exists ladder_admin on public.ladder_dues_members;
create policy ladder_admin on public.ladder_dues_members for all to authenticated
  using ((select ladder_private.is_admin())) with check ((select ladder_private.is_admin()));
drop policy if exists ladder_admin on public.ladder_dues_payments;
create policy ladder_admin on public.ladder_dues_payments for all to authenticated
  using ((select ladder_private.is_admin())) with check ((select ladder_private.is_admin()));
drop policy if exists ladder_admin on public.ladder_court_accounts;
create policy ladder_admin on public.ladder_court_accounts for all to authenticated
  using ((select ladder_private.is_admin())) with check ((select ladder_private.is_admin()));
drop policy if exists ladder_admin on public.ladder_court_bookings;
create policy ladder_admin on public.ladder_court_bookings for all to authenticated
  using ((select ladder_private.is_admin())) with check ((select ladder_private.is_admin()));

commit;

-- 확인(실행 뒤): 4개 테이블과 정책이 보여야 한다.
-- select tablename, policyname from pg_policies
--   where tablename in ('ladder_dues_members','ladder_dues_payments','ladder_court_accounts','ladder_court_bookings');
