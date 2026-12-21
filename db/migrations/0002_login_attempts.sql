-- 로그인 무차별 대입 보호 상태 (backend/main.py 의 메모리 내 _login_attempts 를 D1 로 옮긴 것)
-- Cloudflare Pages Functions 는 요청마다 다른 isolate 로 분산될 수 있어, 5회 실패 시 60초 잠금이
-- 실제로 동작하도록 데이터베이스에 보관한다.
CREATE TABLE IF NOT EXISTS login_attempts (
  email TEXT PRIMARY KEY,
  failures INTEGER NOT NULL DEFAULT 0,
  first_attempt REAL NOT NULL,
  last_attempt REAL NOT NULL,
  locked_until REAL NOT NULL DEFAULT 0
);
