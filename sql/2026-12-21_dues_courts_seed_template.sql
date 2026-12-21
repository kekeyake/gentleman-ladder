-- 초기 데이터 양식(저장소에는 이 빈 양식만 둔다). SQL Editor에 복사한 뒤 ○○ 자리를 채워 실행한다.
-- 채운 사본은 저장소에 올리지 않는다(실명·금액).
-- 2026-12-21_dues_courts.sql을 먼저 실행해야 한다. 여러 번 실행해도 같은 결과가 되도록 썼다.
begin;

-- 1. 코트 예약 계정(클럽 명칭 5개)
insert into public.ladder_court_accounts (label, sort_order)
select v.label, v.sort_order
from (values ('○○클럽', 1), ('○○클럽', 2), ('○○클럽', 3), ('○○클럽', 4), ('○○클럽', 5)) as v(label, sort_order)
where not exists (select 1 from public.ladder_court_accounts a where btrim(a.label) = btrim(v.label));

-- 확인: 계정이 5개 들어갔는지 본다.
select count(*) as court_accounts from public.ladder_court_accounts;

commit;
