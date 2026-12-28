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

### GitHub Pages 배포와 자동 갱신

- `Settings → Pages`에서 GitHub Actions를 소스로 사용한다. 새 코드 공개 전 `development-evidence` 초안 릴리스에 해당 커밋의 웹 검수 JSON을 넣는다. 자료 보관소가 아직 없다면 같은 초안에 검증된 초기 자료 `market.<SHA>.json.gz`도 넣는다.
- 저장소 Actions Secret `APT_TRADE_PRICE_API_KEY`에는 서울시 API 키를 등록한다. `main`의 `GitHub Pages 공개 배포`를 수동 실행할 때 `deploy`는 기존 자료로 빌드하고, `refresh`는 자료를 수집한 뒤 배포한다. `full`은 60개월을 다시 수집한다. `scheduled`는 수동으로 실행해도 예약과 같은 공개 조건을 적용한다.
- 매일 한국시간 오후 10시 30분에 수집한다. 최근 3개월을 갱신하고 일요일에는 60개월을 다시 수집한다. 서울시는 원천 자료가 들어오면 오후 9~10시 사이에 갱신한다. 조회 또는 자료 검증에 실패하면 이전 공개본이 계속 열린다.
- 일별 관측과 내용이 달라진 스냅숏은 `apt-market-YYYY-MM` 초안 릴리스에 보관한다. 예약 작업은 공개 코드와 같은 커밋에서 자료나 집계가 달라졌을 때 검수와 배포를 실행한다. 최근 같은 커밋의 웹 검사 결과가 없다면 웹 검사를 다시 실행한다. `/market-status.json`에서 공개된 커밋과 자료 지문 및 수집 시각을 확인할 수 있다.
- 도메인 연결 시 DNS에서 `apt.seorilabs.com`을 `magicsih.github.io`로 가리키는 CNAME을 만들고, `Settings → Pages → Custom domain`에 `apt.seorilabs.com`을 지정한다. 인증서가 준비되면 HTTPS 강제를 켠다. 이어 같은 워크플로를 다시 실행해 내부 링크, 대표 URL과 사이트맵을 새 도메인에 맞춰 빌드한다.
- Search Console과 네이버 서치어드바이저의 HTML 인증 값은 `APT_GOOGLE_VERIFICATION`과 `APT_NAVER_VERIFICATION`에 넣는다. 사이트맵 주소는 `/sitemap.xml`이다.

### 서울 전월세, 청약과 공용관리비

[수집 범위와 검증 기준](docs/design/housing-data/design.md)을 참고하세요. Pages 워크플로의 수집 단계에 정의된 네 가지 추가 Secrets를 등록합니다. 최초 수집은 full, 저장 자료 재배포는 deploy를 사용합니다. 월별 apt-housing 초안에 압축 데이터와 SHA-256 지문을 기록하며, 공용관리비는 매일 최대 250개 단지·월을 순차 조회합니다. 자료가 없는 단지는 0원으로 집계하지 않습니다.

실데이터 로컬 빌드에는 매매 스냅숏 외에 주거 데이터도 필요합니다. 저장소 초안을 읽을 권한이 있는 계정으로 아래 명령을 사용하면 수집 API를 다시 호출하지 않고 공개 빌드용 데이터를 복원할 수 있습니다.

```sh
GITHUB_RUN_ID=0 GITHUB_RUN_ATTEMPT=1 GITHUB_REPOSITORY=magicsih/apt-trading-view GITHUB_SHA="$(git rev-parse HEAD)" \
  GH_TOKEN="$(gh auth token)" APT_PAGES_MODE=deploy node scripts/market-archive.ts
```

gh 로그인과 기존 월별 관측 기록이 필요합니다. 매매 관측 기록이 아직 없을 때는 GITHUB_SHA에 승인된 초기 매매 스냅숏의 커밋 SHA를 지정합니다.

### 서울 아파트 공매

[온비드 부동산 물건목록](https://www.data.go.kr/data/15157207/openapi.do)과 [입찰결과목록](https://www.data.go.kr/data/15157252/openapi.do)을 사용합니다. 저장소 Secrets에 각각 DATA_GO_KR_RLSTCLTRLIST2_AUTH와 DATA_GO_KR_CLTRBIDRSLTLIST2_AUTH를 등록합니다. 기존 주거 데이터 초안에 openBids와 bidResults를 추가합니다. 목록은 청약과 같은 하루 세 번, 결과는 야간에 갱신합니다. 최초 및 full 수집은 2002년부터 연도별로 조회하고 야간에는 작년과 올해를 다시 조회합니다.

서울 아파트 매각 중 수의계약 가능 목록은 진행·예정 물건에서 제외합니다. 물건관리번호별 가장 가까운 회차와 후속 회차를 구분하며 과거 결과는 공매조건번호까지 확인합니다. 월별 낙찰률은 낙찰과 유찰로 결론 난 회차를 분모로 계산합니다. 매매 비교는 구·법정동·지번이 일치하는 단지명이 하나이고(괄호와 공백 제외) 면적 차이가 0.001㎡ 미만인 거래가 3건 이상일 때만 표시합니다. 지분·일괄 조건이 확인되면 제외합니다. 표시되는 일정과 가격은 조회 시점 기준입니다.

## 검색과 공유

빌드 시 공개 HTML의 대표 주소를 분류해 기존 `/sitemap.xml`에 하위 사이트맵을 연결합니다. 이전 공개본의 `/search-dates.json`에서 주소별 본문 해시와 날짜를 읽고 제목 또는 본문이 달라진 날을 한국 시간 기준 변경일로 씁니다. 자료를 확인한 시각은 `Checked` 컴포넌트로 표시하며 비교에서 제외합니다. 최초 생성일이 기준이며 매매 계약일과 다릅니다. 전용면적 상세, 단지 비교와 끝난 공매 물건은 `noindex`로 두어 검색 색인과 사이트맵에서 뺍니다. 화면과 내부 링크는 그대로입니다. 공유용 JPEG는 빌드 때 Pretendard Bold로 렌더링합니다.

- 전용면적 상세는 보유 기간에 유효 계약 10건 이상일 때 생성합니다. 법정동 통계는 단지 2곳과 유효 매매 10건 이상인 동에 제공합니다.
- 월간 보고서는 신고 시차 30일을 반영한 마지막 온전한 달부터 36개월을 다룹니다. 최근 12개월 지역 순위와 단지 비교의 표본 기준은 페이지마다 표시합니다.
- 검색어와 자연 검색 방문 페이지는 GA4의 보고서 메뉴에서 Search Console을 선택해 확인합니다. 검색 실적은 공개 빌드에 포함하지 않습니다.

## AdSense와 방문 분석

공개 판매자 파일은 public/ads.txt입니다. 루트 도메인의 공식 사이트에도 같은 웹 판매자를 게시합니다. 앱용 app-ads.txt는 별도입니다. 공개 빌드에서는 판매자 정보로 소유권 확인 메타 태그를 만들며 심사 단계에는 광고를 요청하지 않습니다.

수동 광고를 켜기 전에 사이트 승인 상태, 자동 광고 꺼짐, 광고 단위와 지역별 Google 인증 동의 관리 플랫폼 설정을 확인합니다. 검토 후 공개 빌드 환경에 APT_ADS_ENABLED=1과 발급받은 10자리 슬롯 번호를 전달해야 해당 위치가 활성화됩니다. 홈은 APT_AD_SLOT_HOME, 유효 매매 10건 이상 단지는 APT_AD_SLOT_APARTMENT, 단지 순위는 APT_AD_SLOT_RANKING, 월간 보고서는 APT_AD_SLOT_REPORT입니다. 네 번호가 중복되거나 형식이 틀리면 활성화 빌드를 중단합니다.

GitHub 저장소의 Actions 변수에서 APT_ADS_ENABLED를 1로 바꾼 뒤 GitHub Pages 공개 배포 워크플로를 main에서 deploy로 실행합니다. 중지할 때는 0으로 바꾸고 같은 방식으로 재배포합니다. 예약 갱신은 데이터가 그대로면 배포를 건너뛸 수 있습니다.

광고를 켜면 방문자가 광고를 허용한 경우에만 광고 스크립트를 요청합니다. 공개 빌드에서 python tests/ads_browser.py가 광고 응답을 모의 처리해 네 위치, 제외 페이지, 차단, 미게재와 다른 탭에서의 철회를 검사합니다. 실제 노출은 승인과 배포 후 AdSense 보고서에서 확인합니다.

방문 분석은 사용자가 허용한 뒤에만 태그 관리자를 불러옵니다. 개인정보처리방침에서 분석과 외부 댓글 자동 로드를 각각 변경할 수 있습니다. 개인화 광고에 대한 동의와 구분합니다.
