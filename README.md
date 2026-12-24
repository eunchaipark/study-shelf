# Study Shelf (서재)

> 마크다운, 워드, PDF, 한글 문서를 올려 휴대폰, 태블릿, PC에서 이어 읽는 개인 서재 앱

공부하며 모아 둔 노트와 문서를 책처럼 꽂아 두고, 어느 기기에서든 이어 읽고 필기하기 위해 만든 앱입니다.

| 항목 | 내용 |
|------|------|
| 웹 앱 | [eunchaipark.github.io/study-shelf](https://eunchaipark.github.io/study-shelf/) |
| Android | [study-shelf.apk](./public/downloads/study-shelf.apk) (versionCode 3) |
| 개발 기간 | 2026.07 ~ 진행 중 |
| 개발 인원 | 1인 개발 |
| 형태 | 설치형 웹 앱(PWA) + Android 앱 |
| 주요 기술 | React, Radix UI, CodeMirror, Vite, JavaScript, CSS, Service Worker, IndexedDB, Firebase Auth, Firestore |

---

## 주요 기능

| 영역 | 기능 |
|------|------|
| 서재 | 화면 어디에 놓아도 담기는 파일 올리기, 폴더와 드래그 앤 드롭 정리, 제목과 본문 검색, 정렬, 표지와 목록 보기, 읽는 중 / 다 읽음 모아 보기, 여러 권 한 번에 정리 |
| 읽기 | 읽는 방식 세 가지(장별, 이어서, 쪽 넘김), 열어 둔 책 사이를 오가는 탭, 목차, 책갈피, 책 안에서 찾기, 읽던 문장에서 다시 열기, 글자 크기(10px까지, 두 손가락으로도)와 줄 간격 조절, 사용자 색상 테마와 야간 팔레트 |
| 화면 | 휴대폰(엄지가 닿는 아래쪽 막대), 태블릿, PC 배치를 따로 구성, 화면 움직임 끄기 / 보통 / 느리게, 읽는 동안 화면 켜 두기 |
| 하이라이트 | 문장을 골라 형광펜, 서재 전체와 책마다 모아 보고 그 문장으로 바로 이동, 고른 구절에 뜻풀이 남기기 |
| 손글씨 필기 | 펜을 대면 바로 쓰기, 펜과 형광펜, 실행 취소, 손바닥 터치 무시, S Pen 버튼으로 지우개 전환, 필기를 문단에 고정 |
| 편집 | 앱 안에서 마크다운 새로 쓰기와 수정, 이미지 첨부(드래그, 붙여넣기), 읽던 줄에서 열기, 저장하지 않은 글 되살리기, 데스크톱 나란히 미리보기, 쓰는 자리에서 바로 읽을 모습으로 보이는 새 편집기(설정에서 켜기) |
| 문서 열기 | Word, PDF, 한글, 텍스트 파일을 책으로 변환해 열기, 다른 앱의 공유와 연결 프로그램으로 받기 |
| 동기화 | 선택형 클라우드 동기화 (Google 로그인 + Firestore), 읽던 자리까지 이어 읽기, 여러 기기에서 따로 한 하이라이트와 필기를 하나로 합치기 |
| 언어 | 한국어, 영어, 일본어, 중국어(간체). 기기 언어를 따르고 설정에서 바꿀 수 있음 |
| 오프라인 | 앱 설치, 오프라인 실행, 설치된 앱이 새 버전을 확인해 재설치 없이 적용 |
| 내보내기와 백업 | 하이라이트와 필기까지 담은 PDF로 저장, 책별 마크다운 내보내기, 복원 가능한 백업 |

---

## 구조

```mermaid
flowchart LR
    subgraph Device["기기 (브라우저 / 설치 앱 / Android)"]
        UI["React 화면<br/>서재 · 리더 · 에디터 · 필기"]
        SW["Service Worker<br/>앱 셸 · SDK · 폰트 캐시"]
        IDB[("IndexedDB<br/>책 본문 · 이미지 · 필기")]
        UI --> IDB
        SW --> UI
    end
    UI -->|"선택형 동기화"| AUTH["Firebase Auth<br/>Google 로그인"]
    UI -->|"users/{uid} 하위만 읽기·쓰기"| FS[("Cloud Firestore")]
    GH["GitHub Actions<br/>빌드 후 GitHub Pages"] -->|"배포"| SW
```

| 구성 | 역할 |
|------|------|
| `src/components/` | 화면 부품 (React). 서재, 리더, 에디터, 설정과 창, 그리고 버튼·메뉴 같은 공통 부품 `ui/` |
| `src/hooks/` | 화면 크기, 길게 누르기, 뒤로 가기 등 부품들이 함께 쓰는 동작 |
| `src/styles/` | CSS. 색·간격·둥글기 토큰은 `tokens.css` 한곳에서 관리 |
| `src/core/`, `src/sync/` | 기기 저장소(IndexedDB)와 클라우드 동기화 |
| `src/library/`, `src/reader/`, `src/ink/`, `src/editor/` | 책과 폴더, 읽기, 필기, 편집의 동작 |
| `src/import/` | Word, PDF, 한글 파일을 책으로 바꾸는 변환 |
| `src/lang/` | 화면의 말. 언어마다 파일 하나이고, 언어를 더하는 방법은 [여기](./src/lang/README.md)에 있음 |
| `src/app/`, `src/ui/` | 앱 시작, 공유로 받은 파일, 업데이트, 설치, 뒤로 가기와 화면 상태 |
| `public/sw.js` | 앱 셸, Firebase SDK, 폰트를 각각 캐시해 오프라인에서도 앱이 열리도록 함. 책 내용은 IndexedDB에 저장. 캐시할 파일 목록은 빌드가 채움 |
| `public/version.json` | 웹 버전과 Android 버전 정보. 배포할 때 `web`만 올리면 앱과 서비스 워커에 함께 반영됨 |
| `public/manifest.json` | 설치형 앱 이름, 아이콘, 표시 방식 설정 |
| `public/vendor/` | 문서 변환과 코드 하이라이트에 쓰는 라이브러리 (fflate, cfb, highlight.js 등) |
| `public/downloads/` | Android 설치 파일 |
| `firestore.rules` | 로그인한 사용자가 자기 `users/{uid}` 하위만 읽고 쓸 수 있도록 제한 |
| `scripts/generate-icons.mjs` | 앱 아이콘 생성 스크립트 |
| `scripts/check-words.mjs` | 언어 파일에 빠진 말이 없는지 확인 (`npm run check`) |

### 동기화 데이터 범위

```mermaid
flowchart TB
    U["users/{uid}"] --> L["서재 목록과 삭제 기록"]
    U --> B["책 본문"]
    U --> I["이미지"]
    U --> K["필기"]
    U --> P["읽기 설정"]
```

계정 사이에 공유되는 데이터는 없고, 규칙은 "자기 하위 경로만 접근 가능" 하나로 이후에 추가되는 컬렉션까지 함께 보호합니다.

---

## 개발 기록

| 월 | 커밋 수 | 주요 작업 |
|------|------|------|
| 2026.07 | 32 | 첫 버전, 설치형 앱, 폴더 트리, 필기 레이어, 클라우드 동기화, 마크다운 에디터 |
| 2026.08 | 6 | S Pen 버튼 지우개, 폴더 이름 변경과 삭제, 에디터 이미지 첨부 |
| 2026.09 | 26 | 하이라이트, 책 본문 검색, 백업, 필기 문단 고정, 야간 팔레트, 동기화 안정화 |
| 2026.11 | 10 | Word / PDF / 한글 열기, 책갈피, 태블릿 화면 대응, 하이라이트 동기화 |
| 2026.12 | 19 | React로 화면 재구성, 읽는 방식 세 가지와 열린 책 탭, 책 안에서 찾기, PDF로 저장, 여러 기기의 하이라이트와 필기 합치기, 네 가지 언어, 새 편집기, 휴대폰·태블릿 배치, 공유로 받기, 앱 자동 업데이트 |

```mermaid
xychart-beta
    title "월별 커밋 수"
    x-axis ["2026.07", "2026.08", "2026.09", "2026.10", "2026.11", "2026.12"]
    y-axis "커밋" 0 --> 35
    bar [32, 6, 26, 0, 10, 19]
```

---

## 실행 방법

Node.js 24가 필요합니다.

```bash
git clone https://github.com/eunchaipark/study-shelf.git
cd study-shelf
npm install
npm run dev      # 고치면서 바로 보기
npm run build    # dist/ 에 배포용으로 빌드
```

`main`에 올리면 GitHub Actions가 빌드해서 GitHub Pages에 배포합니다. 저장소 파일이 아니라 `dist/`가 사이트가 됩니다.
