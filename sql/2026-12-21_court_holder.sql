-- 코트 예약 계정에 예약자 본명 칸 추가(운영 DB에는 이미 적용·값 입력 완료, 기록용).
-- 이 칸은 운영진 전용 테이블 ladder_court_accounts에만 있고 회원 공개 함수·예약 기록(ladder_court_bookings)에는 없다.
-- 실명은 이 파일에 쓰지 않는다. 여러 번 실행해도 안전하다.
alter table public.ladder_court_accounts
  add column if not exists holder_name text
  check (holder_name is null or char_length(btrim(holder_name)) between 1 and 40);
