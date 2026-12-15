구석구석 여행 기록
==================

한국 여행 장소와 개인 추억을 지도, 달력, 방문 지역, 통계로 정리하는 웹 앱입니다.

기술 구성
---------
- 웹: React 18, TypeScript, Vite, React Leaflet, Recharts
- API: FastAPI, SQLite
- 지도 타일: OpenStreetMap HOT
- 행정구역 경계: public/data/korea-provinces.geojson

개발 환경 준비
-------------
필요 항목: Node.js 18 이상, Python 3.10 이상

1. 프로젝트 루트에서 프런트엔드 패키지를 설치합니다.

   npm ci

2. 프로젝트 루트에서 Python 가상 환경과 백엔드 패키지를 준비합니다.

   Windows PowerShell:
     py -m venv .venv
     .\.venv\Scripts\Activate.ps1
     python -m pip install -r requirements.txt

   macOS / Linux:
     python3 -m venv .venv
     source .venv/bin/activate
     python -m pip install -r requirements.txt

3. 백엔드와 프런트엔드를 각각 터미널에서 실행합니다.

   백엔드 (프로젝트 루트에서):
     python -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000

   프런트엔드 (프로젝트 루트의 다른 터미널에서):
     npm run dev

   Vite가 브라우저의 /api 요청을 http://127.0.0.1:8000 으로 전달합니다.
   터미널에 표시된 Vite 주소를 열어 앱을 사용합니다. API 문서는
   http://127.0.0.1:8000/docs 에서 확인할 수 있습니다.

데이터 저장
-----------
- 기본 SQLite 파일은 프로젝트 루트의 data/app.db 입니다. 백엔드가 첫 실행 때
  폴더와 테이블을 준비합니다.
- 다른 위치를 사용하려면 APP_DB_PATH 환경 변수에 데이터베이스 파일 경로를
  지정합니다. 해당 경로에 백엔드가 쓰기 권한을 가져야 합니다.
- 로그인 토큰은 브라우저 세션에 보관되며 14일 후 만료됩니다.
- 추억, 즐겨찾기, 여행 동선, 꾸미기 설정은 사용자별로 SQLite에 저장됩니다.
- 사진 파일 업로드는 지원하지 않습니다. 추억의 image_url 필드에는 외부 이미지
  주소를 직접 저장할 수 있습니다.

외부 여행 데이터
----------------
외부 API 키나 서비스별 조회 주소에 의존하던 관광지·축제 검색, 실시간 날씨,
시티투어 맛집, 교통 시간표, 배편·물때, 주변 편의시설 기능은 제거했습니다.
주소 검색과 지도 위치 역주소 조회는 OpenStreetMap Nominatim을 사용하며, 외부
계정 키를 요구하지 않습니다. 네트워크가 연결되어 있어야 주소 검색이 됩니다.

주요 기능과 화면
----------------
- 홈 / 여행 지도: 내 추억 핀, 지도 위치 선택, 위치 역주소 조회
- 주소 찾기: 주소 검색 결과를 여행 기록에 연결
- 나의 추억: 생성·수정·삭제, 감정 필터, 날짜 정렬
- 달력·도장 깨기·통계: 계정에 저장된 추억으로 계산
- 즐겨찾기·여행 동선: 계정에 저장하고 다시 불러오기
- 설정: 테마, 배경, 메뉴, 여백, 카드, 글자 크기를 저장

프로덕션 빌드와 배포
-------------------
프런트엔드 정적 파일은 다음 명령으로 dist/ 에 생성합니다.

   npm run build

배포 서버는 dist/ 파일을 제공하고, /api 경로를 FastAPI 서버로 역방향 프록시해야
합니다. SPA 경로는 index.html 로 연결하고 public/data/korea-provinces.geojson 파일도
웹 경로 /data/korea-provinces.geojson 에서 제공해야 합니다. SQLite 파일의 영속 저장과
쓰기 권한을 설정합니다. 주소 검색은 OpenStreetMap Nominatim 서비스 연결이 필요합니다.

주요 API
--------
- GET /api/health, GET /api/qa/status
- POST /api/auth/signup, POST /api/auth/login, GET /api/auth/me,
  POST /api/auth/logout
- GET/POST/PUT/DELETE /api/memories
- GET/POST/DELETE /api/favorites
- GET/POST/DELETE /api/trips
- GET/PUT /api/settings
- GET /api/places/address, /api/places/reverse
