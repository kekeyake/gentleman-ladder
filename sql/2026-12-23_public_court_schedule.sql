-- 회원 공개 함수: 오늘(한국 시간) 이후 예약된 코트의 날짜·시간·코트 번호만 돌려준다.
-- 계정·예약자·금액·예약번호·메모는 내보내지 않고, 취소한 예약은 뺀다. 테이블 권한은 바꾸지 않는다(운영진 전용 그대로).
-- 여러 번 실행해도 안전하다. 되돌리기: drop function if exists public.ladder_public_court_schedule();
begin;
set local lock_timeout = '5s';

create or replace function public.ladder_public_court_schedule()
returns jsonb
language sql
stable security definer
set search_path to ''
as $function$
  select coalesce(jsonb_agg(jsonb_build_object(
      'play_date', s.play_date,
      'starts_at', to_char(s.starts_at, 'HH24:MI'),
      'ends_at', to_char(s.ends_at, 'HH24:MI'),
      'court', s.court
    ) order by s.play_date, s.starts_at, s.ends_at, s.court), '[]'::jsonb)
  from (
    select distinct b.play_date, b.starts_at, b.ends_at, b.court
    from public.ladder_court_bookings b
    where b.status = 'paid'
      and b.play_date >= (now() at time zone 'Asia/Seoul')::date
  ) s;
$function$;

revoke all on function public.ladder_public_court_schedule() from public;
grant execute on function public.ladder_public_court_schedule() to anon, authenticated;

notify pgrst, 'reload schema';
commit;
