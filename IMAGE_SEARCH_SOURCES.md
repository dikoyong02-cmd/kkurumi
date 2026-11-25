# 참고 이미지 검색: 공식 API 근거

연출 보드의 공개 참고 이미지 검색은 브라우저에서 Wikimedia Commons의 MediaWiki API를 호출한다. 검색어만 API 요청에 포함하며, 채팅 원문·세계관 설정·기억장·기획 요청은 Commons로 전송하지 않는다.

- [Commons: Machine-readable data](https://commons.wikimedia.org/wiki/Commons:Machine-readable_data) — 파일 검색과 이미지 URL·메타데이터를 읽기 위한 Commons API 개요.
- [Commons: API](https://commons.wikimedia.org/wiki/Commons:API) — `https://commons.wikimedia.org/w/api.php` 요청 경로 및 API 매개변수 안내.
- [MediaWiki API: Search](https://www.mediawiki.org/wiki/API:Search) — `generator=search`, `gsrnamespace=6` 파일(namespace 6) 검색 및 결과 제한 매개변수.
- [MediaWiki API: Cross-site requests](https://www.mediawiki.org/wiki/API:Cross-site_requests) — 브라우저의 교차 출처 읽기 요청과 `origin=*` 사용 방식.
- [Extension:CommonsMetadata](https://www.mediawiki.org/wiki/Extension:CommonsMetadata) — `imageinfo` `extmetadata`에서 저작자, 라이선스 명칭·URL, 사용 조건 등 공개된 파일 메타데이터를 읽는 방식.

구현 요청은 `action=query`, `format=json`, `formatversion=2`, `generator=search`, `gsrnamespace=6`, `prop=imageinfo`, `iiprop=url|mime|extmetadata`, `iiurlwidth=640`, 메타데이터 필터와 `origin=*`를 사용한다. `thumburl`과 `descriptionurl`의 호스트를 검증하고 HTTPS 이미지 미리보기 및 Commons 원본 페이지 링크를 표시한다. 저작자·라이선스 메타데이터는 제공되지 않을 수도 있으므로 빈 값은 "정보 미표시"로 표시한다. 검색 결과와 메타데이터는 재사용 허가나 법률적 라이선스 확인을 대신하지 않으며, 이용자가 출처 페이지에서 각 파일의 조건을 확인해야 한다.
