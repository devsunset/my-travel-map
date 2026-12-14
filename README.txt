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
  폴더와 테이블, 시티투어 예시 데이터를 준비합니다.
- 다른 위치를 사용하려면 APP_DB_PATH 환경 변수에 데이터베이스 파일 경로를
  지정합니다. 해당 경로에 백엔드가 쓰기 권한을 가져야 합니다.
- 로그인 토큰은 브라우저 세션에 보관되며 14일 후 만료됩니다.
- 추억, 즐겨찾기, 여행 동선, 꾸미기 설정은 사용자별로 SQLite에 저장됩니다.
- 사진 파일 업로드는 지원하지 않습니다. 추억의 image_url 필드에는 외부 이미지
  주소를 직접 저장할 수 있습니다.

외부 여행 데이터
----------------
앱의 핵심 개인 기능은 별도 외부 API 키 없이 사용할 수 있습니다. 관광지·축제,
날씨, 시티투어 실시간 자료, 기차·버스, 배편·물때, 편의시설 자료는 제공 기관의
서비스 신청 및 승인과 실행 환경의 키 설정이 필요할 수 있습니다. 키를 프런트엔드에
넣지 말고 백엔드 환경 변수로 전달합니다. 설정 화면의 “연결이 필요한 여행 정보”에서
필요한 키와 연결 상태를 볼 수 있습니다.

지원하는 백엔드 환경 변수:
- 관광 정보: TOUR_API_KEY (대체 이름: TOURAPI_API_KEY, TOUR_SERVICE_KEY,
  KOREA_CONNECT_TOUR_API_KEY)
- 날씨: KMA_API_KEY (대체 이름: WEATHER_API_KEY, KMA_SERVICE_KEY,
  KOREA_CONNECT_WEATHER_API_KEY)
- 시티투어 맛집: CITY_TOUR_API_KEY, CITY_TOUR_API_URL
- 기차: KORAIL_API_KEY, KORAIL_API_URL
- 고속·시외버스: BUS_API_KEY, BUS_API_URL
- 여객선: FERRY_API_KEY, FERRY_API_URL
- 물때: TIDE_API_KEY, TIDE_API_URL
- 편의시설: FACILITY_API_KEY, FACILITY_API_URL

시티투어 실시간 API가 연결되지 않은 경우 백엔드는 준비된 예시 데이터를 보여줍니다.
다른 외부 API가 연결되지 않은 경우 해당 조회 화면에 연결 필요 안내가 나타납니다.
외부 제공처의 응답 형식은 계약한 서비스에 따라 다를 수 있습니다.

주요 기능과 화면
----------------
- 홈 / 여행 지도: 내 추억 핀, 지도 위치 선택, 위치 역주소 조회
- 여행지 찾기: TourAPI 검색 결과와 상세 정보, 즐겨찾기 및 기록 연결
- 시티투어 맛집: 데이터 검색, 페이지 이동, 기록 연결
- 지역 정보: 지역별 둘레길·맛집 및 날씨 조회, 배편·물때, 교통 시간표
- 주변 편의시설: 장소와 시설 종류로 연결 데이터 조회
- 나의 추억: 생성·수정·삭제, 감정 필터, 날짜 정렬
- 달력·도장 깨기·통계: 계정에 저장된 추억으로 계산
- 즐겨찾기·여행 동선: 계정에 저장하고 다시 불러오기
- 설정: 테마, 배경, 메뉴, 여백, 카드, 글자 크기를 저장
- 설정의 데이터 연결 안내: 필요한 외부 API와 서버 연결 상태 표시

프로덕션 빌드와 배포
-------------------
프런트엔드 정적 파일은 다음 명령으로 dist/ 에 생성합니다.

   npm run build

배포 서버는 dist/ 파일을 제공하고, /api 경로를 FastAPI 서버로 역방향 프록시해야
합니다. SPA 경로는 index.html 로 연결하고 public/data/korea-provinces.geojson 파일도
웹 경로 /data/korea-provinces.geojson 에서 제공해야 합니다. SQLite 파일의 영속 저장과
쓰기 권한을 설정하고, 실제 외부 데이터 서비스를 사용할 경우 필요한 환경 변수도
백엔드 실행 환경에 등록합니다.

주요 API
--------
- GET /api/health, GET /api/qa/status
- POST /api/auth/signup, POST /api/auth/login, GET /api/auth/me,
  POST /api/auth/logout
- GET/POST/PUT/DELETE /api/memories
- GET/POST/DELETE /api/favorites
- GET/POST/DELETE /api/trips
- GET/PUT /api/settings
- GET /api/tour/search, /api/tour/details, /api/tour/regional, /api/tour/festivals
- GET /api/weather, /api/places/address, /api/places/reverse
- GET /api/city-tour-restaurants, /api/facilities/search,
  /api/transport/search, /api/marine/ferry, /api/marine/tide
