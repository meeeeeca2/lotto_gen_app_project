# Lotto Keeper

로또 6/45 번호 생성·보관용 데스크톱 앱 (Electron, 완전 오프라인 동작).

## 기능

- **번호 생성** — 랜덤 생성 / 다시 뽑기 / 보관, 직접 입력 모드 지원
- **내 번호** — 회차별 번호 목록, 수정·삭제
- **당첨 확인** — 수동 입력 또는 동행복권 온라인 조회, 1~5등 채점 및 축하 이펙트
- **설정** — 기본 회차 자동 계산 (1회차 2002-12-07 기준)

## 실행

```bash
npm install
npm start
```

## 패키징 (macOS DMG)

```bash
npm run dist
```

## 구조

| 파일 | 역할 |
|---|---|
| `main.js` | 창 생성, JSON 스토어 입출력, IPC 핸들러 |
| `preload.js` | `window.api` 노출 (contextIsolation) |
| `renderer/lotto.js` | 순수 도메인 로직 (생성·검증·등수 계산) |
| `renderer/renderer.js` | UI 로직 |
| `renderer/index.html` | 뷰 4개 + 모달 |
| `renderer/styles.css` | 화이트 라이트 테마 (고정) |
| `renderer/confetti.js` | canvas-confetti 빌드본 |

저장 데이터는 `{userData}/lotto-keeper-data.json`에 보관됩니다.
상세 규칙은 [`AGENTS.md`](./AGENTS.md) 참고.