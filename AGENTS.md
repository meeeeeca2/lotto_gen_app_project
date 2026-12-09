# AGENTS.md

이 저장소에서 작업하는 에이전트(및 개발자)를 위한 가이드.

## 프로젝트 개요

**Lotto Keeper** — 로또 6/45 번호 생성·보관·당첨 확인용 macOS 데스크톱 앱.
- Electron 기반, 완전 오프라인 동작. 유일한 네트워크 호출은 사용자가 명시적으로
  "온라인으로 가져오기"를 클릭했을 때의 동행복권 회차 조회뿐이다.
- 런타임 의존성은 `canvas-confetti` 하나만 사용한다.

## 저장소 구조

```
package.json        Electron 32 + electron-builder (mac DMG). 스크립트: start / dist
main.js             Electron 메인 프로세스 — 창 생성, JSON 스토어 입출력, IPC 핸들러 3개
preload.js          contextBridge — window.api (loadStore / saveStore / fetchOnline)
renderer/
  index.html        마크업 전체 (4개 뷰 + 모달 2개). CSP 메타태그 포함
  styles.css        스타일 — 고정 화이트 라이트 테마
  lotto.js          순수 도메인 로직 (DOM/Electron 비의존) — window.Lotto 로 노출
  renderer.js       UI 로직 전체 (~700줄) — 상태, 렌더링, 저장, 채점, confetti
  confetti.js       canvas-confetti v1.9.4 번들 사본 (로컬 로드)
```

## 아키텍처 규칙 (중요)

### 1. 프로세스 경계
- 렌더러는 `fs`/`net`에 직접 접근하지 않는다. 모든 영속화와 온라인 조회는 IPC를 통한다.
  - `store:load` / `store:save` — `userData/lotto-keeper-data.json` 전체를 통째로 입출력
  - `lotto:fetchOnline` — 동행복권 `getLottoNumber` API. 사용자 클릭 시에만 호출
- `webPreferences`: `contextIsolation: true`, `nodeIntegration: false`를 유지할 것.
- CSP: `script-src 'self'` — 외부 스크립트/인라인 스크립트 금지. 새로 추가하는 스크립트는
  반드시 로컬 파일로 `renderer/`에 두는다. (인라인 스타일은 `unsafe-inline` 허용)

### 2. 계층 분리
- `renderer/lotto.js`는 **순수 함수만**: DOM, `window.api`, Electron을 참조하면 안 된다.
  번호 생성(Fisher-Yates), 검증(`validateSet`), 등수 계산(`computeRank`)이 여기에 있다.
  테스트 가능한 로직은 여기 두는 것을 우선으로 한다.
- `renderer/renderer.js`는 UI 오케스트레이션만: `window.api`와 `window.Lotto`를 사용한다.

### 3. 스토어 스키마 (영속화 JSON)
```js
{
  rounds: {
    [회차번호(문자열)]: {
      date: 'YYYY-MM-DD' | '',
      games: [{ id, numbers: [6개 정수, 오름차순] }],
      winning: { numbers: [6개], bonus: n } | null
    }
  },
  settings: { activeRound, activeDate }
}
```
스키마를 바꾸면 `main.js`의 `emptyStore()` / `readStore()` 폴백과
`renderer.js` 상단 주석의 스키마 문서도 함께 갱신할 것.

### 4. 등수 규칙 (`computeRank`)
- 6개 일치 → 1등, 5개+보너스 → 2등, 5개 → 3등, 4개 → 4등, 3개 → 5등, 그 외 0(미당첨)
- 당첨번호 미설정 → `null` (UI에서 "미추첨")
- 볼 색상: 1–10 / 11–20 / 21–30 / 31–40 / 41–45 구간별 고정 색상

### 5. 회차 계산
- 기준: 1회 추첨일 2002-12-07(토), 7일 간격.
- 저장된 설정이 없으면 "이번 주 토요일"(오늘이 토요일이면 오늘) 기준으로 회차를 자동 계산한다.

### 6. 스타일
- **화이트 라이트 테마 고정**. 다크모드를 만들지 않는다 (기존 코드에 명시된 의도).

### 7. 온라인 조회는 "잠자고 있는" 기능
- `lotto:fetchOnline`는 스펙상 구현되어 있으나 자동 호출되지 않는다. 자동화나
  빌드/테스트 중에는 IPC를 건드리지 않는 방향을 유지할 것.

## 실행 / 빌드

```sh
npm install          # 의존성 설치 (이미 설치된 상태일 수 있음)
npm start            # electron . 으로 개발 실행
npm run dist         # electron-builder로 macOS DMG 빌드
```

패키징에 포함되는 파일은 `package.json`의 `build.files` 목록과 일치해야 한다:
`main.js`, `preload.js`, `renderer/**/*`, `node_modules/canvas-confetti/dist/**/*`.
루트에 새 파일을 추가하고 앱에 포함해야 한다면 이 목록도 수정할 것.

## 작업 관례

- UI 문구는 한국어다. 새 화면/메시지/오류 텍스트도 한국어로 작성한다.
- 코드 주석은 영어, 커밋 메시지는 한국어 또는 영어 모두 허용.
- 번호 입력 UI 관례: 자동 포커스 이동, 붙여넣기 시 6개 분배, 중복/범위 검증 후 정렬 보관.
- 새 도메인 로직을 추가할 때는 가능한 한 `lotto.js`(순수)에 두고 `renderer.js`는 호출만 한다.
- confetti 중복 축하 방지를 위한 시그니처 로직(`renderer.js` 내)을 만질 땐 주의할 것.

## 알려진 상태 / 미완

- `git` 저장소, README, 테스트, 린터가 없다. 회귀 보호 수단이 없으므로
  `lotto.js` 수정 후에는 수동 검증 또는 테스트 추가를 권장한다.
- `node_modules/`, `package-lock.json`은 존재하는 상태.