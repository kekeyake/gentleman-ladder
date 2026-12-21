-- 초기 데이터 양식(저장소에는 이 빈 양식만 둔다). SQL Editor에 복사한 뒤 ○○ 자리를 채워 실행한다.
-- 채운 사본은 저장소에 올리지 않는다(실명·금액).
-- 2026-12-21_dues_courts.sql을 먼저 실행해야 한다. 여러 번 실행해도 같은 결과가 되도록 썼다.
begin;

-- 1. 코트 예약 계정(클럽 명칭 5개)
insert into public.ladder_court_accounts (label, sort_order)
select v.label, v.sort_order
from (values ('○○클럽', 1), ('○○클럽', 2), ('○○클럽', 3), ('○○클럽', 4), ('○○클럽', 5)) as v(label, sort_order)
where not exists (select 1 from public.ladder_court_accounts a where btrim(a.label) = btrim(v.label));

-- 2. 회비 시작월: 기존 회원 2026-11-01, 12월 가입자 2026-12-01, 1월 시작 2027-01-01
insert into public.ladder_dues_members (player_id, dues_from)
select p.id, v.dues_from::date
from (values ('닉네임', '2026-11-01'), ('닉네임', '2026-12-01'), ('닉네임', '2027-01-01')) as v(nickname, dues_from)
join public.ladder_players p on p.nickname = v.nickname and p.kind = 'member'
on conflict (player_id) do update set dues_from = excluded.dues_from;

-- 3. 기존 입금: 기존 회원 60,000원(11~1월분), 12월 가입자 40,000원(12~1월분). 입금일은 ○○
insert into public.ladder_dues_payments (player_id, paid_on, amount, from_month, to_month, note)
select p.id, v.paid_on::date, v.amount, v.from_month::date, '2027-01-01', '초기 입력'
from (values
  ('닉네임', '2026-11-01', 60000, '2026-11-01'),
  ('닉네임', '2026-12-01', 40000, '2026-12-01')
) as v(nickname, paid_on, amount, from_month)
join public.ladder_players p on p.nickname = v.nickname and p.kind = 'member'
where not exists (
  select 1 from public.ladder_dues_payments d
  where d.player_id = p.id and d.from_month = v.from_month::date and d.note = '초기 입력');

-- 확인: 이름이 틀려 빠진 사람이 없는지 본다(values의 줄 수와 같아야 함).
select count(*) as dues_members from public.ladder_dues_members;

commit;
