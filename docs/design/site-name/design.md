# 검색 결과 사이트 이름
2026-12-14 Google 검색 결과에서 이 사이트의 이름이 `seorilabs.com`으로 표시됐다. `apt.seorilabs.com` 홈에 WebSite 구조화 데이터가 없어 Google이 상위 도메인의 이름으로 대체했다. [Google 사이트 이름 문서](https://developers.google.com/search/docs/appearance/site-names)는 하위 도메인 홈의 WebSite 정보를 가장 중요한 신호로 본다.

- 홈에 WebSite JSON-LD를 넣는다. `name`은 헤더와 제목에 쓰는 브랜드 `서울 아파트 차트`, `url`은 홈의 대표 주소다. 마지막 `alternateName`은 문서가 권하는 대로 하위 도메인으로 둔다.
- 모든 페이지에 `og:site_name`을 넣는다. 다른 페이지의 BreadcrumbList와 대표 주소는 바꾸지 않는다.
- Google이 이름을 너무 일반적이라고 판단하면 하위 도메인이나 다른 이름을 표시할 수 있다. 반영은 홈을 다시 수집한 뒤 며칠에서 몇 주가 걸리며 Search Console URL 검사로 앞당긴다.
- 되돌릴 때는 두 값을 지우고 다시 배포한다.

직전 공개 커밋 ca134ed를 기준으로 L1 개발 환경에서 기본 주소와 저장소 하위 경로 빌드를 Chromium과 WebKit으로 검사한다. 공개 전에는 같은 후보의 CI 웹 전체 회귀를 통과해야 한다. 사용자가 대화에서 이 문제를 제기해 구현(#16)을 진행했고, 병합 보고를 받은 사용자가 공개를 승인했다. 이 설계 기록은 구현 뒤에 작성했다.
