# QRgawi

서버 전송 없이 브라우저에서 바로 QR 코드를 생성하고 PNG / SVG로 저장할 수 있는 정적 웹 앱입니다. (`https://qr.uosdesk.org`)

## 주요 기능

- **다양한 입력 유형**: URL / 텍스트, Wi-Fi 접속 정보, 이메일(`mailto:`), 전화/문자(`tel:`, `SMSTO:`)
- **디자인 커스터마이징**: 전경/배경 색상, 프리셋 팔레트, 투명 배경, 모듈 스타일(사각형 / 둥근 사각형 / 원형 도트), 여백(Quiet Zone), 오류 복원율(L/M/Q/H)
- **고해상도 내보내기**: SVG 벡터 다운로드, PNG 다운로드(256px ~ 2048px), 클립보드 이미지 복사
- **제로 의존성(Zero-dependency)**: 순수 HTML/CSS/JavaScript로 구현되어 별도의 빌드 없이 Cloudflare Pages / Workers Static Assets 등에 즉시 배포할 수 있습니다.
