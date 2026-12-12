# Study Shelf (서재)

> 마크다운, 워드, PDF, 한글 문서를 올려 챕터 단위로 넘겨 읽는 개인 서재 앱

공부하며 모아 둔 노트와 문서를 책처럼 꽂아 두고, 어느 기기에서든 이어 읽고 필기하기 위해 만든 앱입니다.

| 항목 | 내용 |
|------|------|
| 웹 앱 | [eunchaipark.github.io/study-shelf](https://eunchaipark.github.io/study-shelf/) |
| Android | [study-shelf.apk](./downloads/study-shelf.apk) (versionCode 3) |
| 개발 기간 | 2026.07 ~ 진행 중 |
| 개발 인원 | 1인 개발 |
| 형태 | 설치형 웹 앱(PWA) + Android 앱 |
| 주요 기술 | HTML, CSS, JavaScript, Service Worker, IndexedDB, Firebase Auth, Firestore |

---

## 주요 기능

| 영역 | 기능 |
|------|------|
| 서재 | 폴더 트리와 드래그 앤 드롭 정리, 제목 검색, 정렬, 보기 밀도 조절, 이어 읽기 줄, 책 표지 기반 서재 화면 |
| 읽기 | 챕터 단위 페이지 넘김, 목차 패널, 책갈피, 책 본문 검색, 글자 크기(10px까지)와 줄 간격 조절, 사용자 색상 테마와 야간 팔레트 |
| 하이라이트 | 단어를 선택해 하이라이트, 한곳에 모아 보기, 선택한 구절에 뜻풀이 메모 남기기 |
| 손글씨 필기 | 펜과 형광펜, 실행 취소, 손바닥 터치 무시, S Pen 버튼으로 지우개 전환, 필기를 문단에 고정 |
| 편집 | 앱 안에서 마크다운 새로 쓰기와 수정, 이미지 첨부(드래그, 붙여넣기), 데스크톱 나란히 미리보기 |
| 문서 열기 | Word, PDF, 한글 파일을 책으로 변환해 열기 |
| 동기화 | 선택형 클라우드 동기화 (Google 로그인 + Firestore), 하이라이트와 필기까지 기기 간 동기화 |
| 오프라인 | 앱 설치, 오프라인 실행, 설치된 앱이 새 버전을 확인해 재설치 없이 적용 |
| 백업 | 책별 마크다운 내보내기, 복원 가능한 백업 |

---

## 구조

```mermaid
flowchart LR
    subgraph Device["기기 (브라우저 / 설치 앱 / Android)"]
        UI["index.html<br/>서재 · 리더 · 에디터 · 필기"]
        SW["Service Worker<br/>앱 셸 · SDK · 폰트 캐시"]
        IDB[("IndexedDB<br/>책 본문 · 이미지 · 필기")]
        UI --> IDB
        SW --> UI
    end
    UI -->|"선택형 동기화"| AUTH["Firebase Auth<br/>Google 로그인"]
    UI -->|"users/{uid} 하위만 읽기·쓰기"| FS[("Cloud Firestore")]
    GH["GitHub Pages"] -->|"배포"| SW
```

| 구성 | 역할 |
|------|------|
| `index.html` | 서재, 리더, 마크다운 에디터, 필기 레이어가 들어 있는 단일 페이지 앱 |
| `sw.js` | 앱 셸, Firebase SDK, 폰트를 각각 캐시해 오프라인에서도 앱이 열리도록 함. 책 내용은 IndexedDB에 저장 |
| `firestore.rules` | 로그인한 사용자가 자기 `users/{uid}` 하위만 읽고 쓸 수 있도록 제한 |
| `manifest.json` | 설치형 앱 이름, 아이콘, 표시 방식 설정 |
| `version.json` | 웹 버전과 Android 버전 정보. 설치된 앱이 업데이트 확인에 사용 |
| `vendor/` | 문서 변환과 코드 하이라이트에 쓰는 라이브러리 (fflate, cfb, highlight.js 등) |
| `scripts/generate-icons.mjs` | 앱 아이콘 생성 스크립트 |
| `downloads/` | Android 설치 파일 |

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
| 2026.12 | 11 | 서재 화면 개편, 앱 자동 업데이트, 서재 접기, 구절 뜻풀이 메모 |

```mermaid
xychart-beta
    title "월별 커밋 수"
    x-axis ["2026.07", "2026.08", "2026.09", "2026.10", "2026.11", "2026.12"]
    y-axis "커밋" 0 --> 35
    bar [32, 6, 26, 0, 10, 11]
```

---

## 실행 방법

빌드 과정이 없는 정적 웹 앱입니다. 저장소 루트를 정적 서버로 열면 바로 실행됩니다.

```bash
git clone https://github.com/eunchaipark/study-shelf.git
cd study-shelf
python3 -m http.server 8000
# http://localhost:8000 접속
```
