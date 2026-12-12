# 서울 아파트 차트

서울 25개 구 아파트 매매 실거래가를 단지·전용면적별로 보여준다. 월 중위가와 최저·최고가, 거래 건수는 계약일을 기준으로 계산한다. 상세한 데이터 판단과 파일 다운로드 검토 결과는 [설계 문서](docs/design/seoul-apt-chart/design.md)에 있다.

`/insights/`에서 서울 거래 흐름과 25개 구의 가격·거래량 순위를 비교하고, `/insights/budget/`에서 예산에 맞는 과거 계약을 찾을 수 있다. 표본 기준과 관측 이력은 [통계 설계](docs/design/seoul-market-insights/design.md)에 적었다.

### 단지 댓글과 방문 측정

- [HTML Comment Box 설치 화면](https://www.htmlcommentbox.com/)에 운영자 Google 계정으로 로그인한 뒤 운영자용 공개 삽입 코드에 들어 있는 `mod` 값을 저장소 Actions 변수 `APT_HCB_MOD`에 등록한다. 공개 웹을 다시 빌드하면 단지 상세에서 댓글 영역이 화면에 가까워질 때 양식을 불러온다. 사용자는 가입과 이메일 입력 없이 글을 남기며, 운영자는 해당 서비스의 화면에서 댓글을 승인하거나 삭제할 수 있다. 이 값은 방문자에게 공개되는 위젯 값이다.
- 공개 빌드에는 Google Tag Manager 컨테이너 `GTM-NRT3QJ8Z`가 로드된다. Analytics에서 사용할 Google 태그와 수집 설정은 해당 컨테이너에서 관리한다.

## 로컬 실행

Node.js 24에서 시작한다. 실데이터 스냅숏을 아직 받지 않았다면 예시 자료를 사용하고 페이지에 표시한다.

```sh
npm ci
npm run dev
```

`APT_TRADE_PRICE_API_KEY`가 설정된 로컬 환경 파일로 전체 자료를 수집한다. `.data/market.json.gz`는 Git에 포함하지 않는다. 일반 로컬 빌드는 색인 금지 상태다.

```sh
node --env-file=/path/to/seoul.env scripts/refresh.ts --full
npm run build
npm run preview
```

## 검증

```sh
npm run check
npm test
APT_FIXTURE=1 npm run build
python tests/browser.py
```

브라우저 검증은 Python Playwright와 Chromium, WebKit을 사용한다. 운영과 같은 HTML을 로컬에서 검증하려면 실데이터를 받은 뒤 `APT_LIVE=1 npm run build`와 `python tests/browser.py --live`를 실행한다. `APT_LIVE=1`은 서울 25개 구의 전체 수집 범위를 검사하고 예시 자료를 거부한다.

## 웹 운영

### GitHub Pages 첫 공개

- `Settings → Pages`에서 GitHub Actions를 소스로 사용한다. `development-evidence` 초안 릴리스에 커밋과 일치하는 웹 검수 JSON 및 검증된 `market.<SHA>.json.gz`를 넣은 뒤, 해당 `main`의 `GitHub Pages 공개 배포`를 수동 실행한다. 사이트는 인증키 없이 이 스냅숏을 빌드한다.
- 도메인 연결 시 DNS에서 `apt.seorilabs.com`을 `magicsih.github.io`로 가리키는 CNAME을 만들고, `Settings → Pages → Custom domain`에 `apt.seorilabs.com`을 지정한다. 인증서가 준비되면 HTTPS 강제를 켠다. 이어 같은 워크플로를 다시 실행해 내부 링크, 대표 URL과 사이트맵을 새 도메인에 맞춰 빌드한다.

### R2 수집과 Cloudflare 배포

- 계정 ID, Pages 프로젝트명, 비공개 R2 Standard 버킷을 각각 저장소 변수 `CLOUDFLARE_ACCOUNT_ID`, `APT_PAGES_PROJECT`, `APT_R2_BUCKET`으로 등록한다. `market-data` 환경에는 서울시 키 `APT_TRADE_PRICE_API_KEY`와 해당 버킷 읽기·쓰기용 `CLOUDFLARE_R2_API_TOKEN`을 공급한다. `production` 환경에는 Pages 배포용 `CLOUDFLARE_API_TOKEN`과 자료 읽기·공개본 기록용 `CLOUDFLARE_R2_API_TOKEN`을 공급한다.
- `main`에서 `서울 실거래 수집과 보관`을 먼저 실행한다. 최초 실행은 최근 60개월을 조회해 서울시 API가 반환한 거래를 저장한다. 서울시는 원천에 신규 자료가 있으면 한국시간 오후 9~10시에 갱신하며 예약 수집은 매일 오후 10시 30분에 실행한다. 일요일과 `full`을 선택한 수동 실행에서는 최근 60개월을 다시 조회한다. 수집 실패는 이전 정상본을 유지한다.
- R2의 `market/v1/days/`에는 일별 관측 기록을, `versions/`에는 관측월로 구분한 전체 60개월 스냅숏을, `months/`에는 월마다 마지막으로 검증한 전체 스냅숏을 저장한다. 같은 달에 내용이 같으면 파일을 다시 쓰지 않는다. 보관 기간은 각각 90일, 122일, 5년을 기준으로 운영한다. `versions/`의 유예 기간은 월초 저장본을 월말 관측 기록이 참조할 수 있어서 필요하다. 만료 정책은 이 접두사에만 적용한다. 월별 보관본과 최신 참조를 사용자 승인 없이 삭제하거나 복원하지 않는다.
- 첫 운영 공개는 승인된 후보에서 `공개 웹 배포`를 수동 실행한다. 공개가 확인되면 그 SHA를 `APT_PUBLISHED_SHA`에 등록한다. 이후 수집은 공개 자료, 통계 비교 기간 또는 일주일 비교 결과가 바뀌었을 때 해당 SHA의 웹 배포를 넘겨준다. 배포 성공 뒤 공개본을 기록하므로, 직전 배포가 실패했다면 데이터가 그대로여도 다음 날 다시 배포한다. `development-evidence`의 동일 후보 SHA 근거가 중앙 `web before-deploy` 검증을 통과해야 한다. 실패 시 이전 Pages 배포가 계속 서비스된다.
- Pages에서 `apt.seorilabs.com`을 연결하고 DNS에 `apt` CNAME을 추가한다. 공개 주소가 HTTPS로 열리면 Search Console과 네이버 서치어드바이저에서 소유권을 확인한다. HTML 방식이면 `APT_GOOGLE_VERIFICATION`과 `APT_NAVER_VERIFICATION`에 공급자가 발급한 검증 값을 넣는다. `/sitemap.xml`을 두 도구에 제출한다.
