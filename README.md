# 서울 아파트 차트

서울 25개 구 아파트 매매 실거래가를 단지·전용면적별로 보여준다. 월 중위가와 최저·최고가, 거래 건수는 계약일을 기준으로 계산한다. 상세한 데이터 판단과 파일 다운로드 검토 결과는 [설계 문서](docs/design/seoul-apt-chart/design.md)에 있다.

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

- GitHub의 `production` 환경에 `APT_TRADE_PRICE_API_KEY`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_R2_API_TOKEN`을 공급한다. 계정 ID, Pages 프로젝트명과 비공개 R2 버킷은 각각 `CLOUDFLARE_ACCOUNT_ID`, `APT_PAGES_PROJECT`, `APT_R2_BUCKET` 변수로 등록한다. Pages 배포 토큰과 R2 토큰은 각 작업의 권한만 갖는다.
- 처음 공개하는 코드는 승인된 후보에서 `공개 웹 배포`를 수동 실행한다. 첫 적재만 `bootstrap`으로 선택한다. `development-evidence` 초안 릴리스의 동일 후보 SHA 실행 근거가 중앙 `web before-deploy` 검증을 통과해야 한다.
- 서울시는 원천시스템에 신규 자료가 있으면 한국시간 오후 9시부터 10시 사이에 실거래 자료를 갱신한다. 예약 수집은 매일 오후 10시 30분에 시작한다. 일요일에는 전체 60개월을 다시 수집한다.
- 공개가 확인되면 그 SHA를 저장소 변수 `APT_PUBLISHED_SHA`에 등록한다. 일일 작업은 이 SHA를 고정해 데이터만 갱신한다. 중앙 검증기는 일일 작업에서도 해당 SHA의 최신 근거를 확인하므로, 근거가 만료되기 전에 동일 후보의 실행 결과를 갱신한다. 수집·빌드·브라우저 검증이 끝난 뒤 Cloudflare Pages에 올리고 비공개 R2의 `market.json.gz`를 교체한다. 검증기, 다운로드, 수집, 빌드 또는 검수 단계가 실패하면 기존 Pages 배포가 계속 서비스된다. 공개 후 이상이 확인되면 Pages에서 직전 정상 배포로 복구한다.
- Pages에서 `apt.seorilabs.com`을 연결하고 DNS에 `apt` CNAME을 추가한다. 공개 주소가 HTTPS로 열리면 Search Console과 네이버 서치어드바이저에서 소유권을 확인한다. HTML 방식이면 `APT_GOOGLE_VERIFICATION`과 `APT_NAVER_VERIFICATION`에 공급자가 발급한 검증 값을 넣는다. `/sitemap.xml`을 두 도구에 제출한다.
