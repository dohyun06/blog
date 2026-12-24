# blog 설계

Obsidian vault에서 `#blog` 태그가 붙은 노트만 골라 `https://blog.dohyun06.com/`에 정적 사이트로 게시한다.

## 1. 전체 흐름

```
Mac (Obsidian)                       GitHub                      OCI 서버
obsidian-git 자동 commit ──push──▶  dohyun06/Obsidian  ◀──pull── builder 컨테이너 (5분마다)
                                                                   │
                                                                   ├─ collect.mjs : #blog 노트 + 참조 이미지만 content/로 복사
                                                                   ├─ quartz build : content/ → public/
                                                                   └─ public/ 복사 → ~/blog/site 심볼릭 링크 교체
                                                                                         │
                                     Caddy (infra) blog.dohyun06.com ─▶ blog 컨테이너 (nginx)
```

- `deploy/docker-compose.yml`의 두 컨테이너로 돈다. `blog`(nginx)가 정적 파일을 서빙하고, `builder`(node)가 5분마다 확인해 바뀐 게 있을 때만 빌드한다. 둘 다 Beszel·Dozzle에 따로 보여서 접속 로그와 빌드 성공·실패를 볼 수 있다.
- Obsidian 플러그인은 만들지 않는다. 게시 신호는 obsidian-git의 commit이다.
- 글을 내리려면 태그를 지우면 된다. 다음 빌드에서 사라진다.

## 2. 저장소 구성

이 폴더(`OCI/blog`)를 Quartz v4 저장소의 clone으로 만들고, 아래 파일만 추가한다.

```
blog/
├─ quartz/ , quartz.config.ts, quartz.layout.ts, package.json   ← Quartz 그대로 (태그 버전 고정)
├─ content/                    ← 빌드 때마다 collect.mjs가 다시 만든다. git에 넣지 않는다.
├─ scripts/collect.mjs         ← #blog 필터 (이 프로젝트에서 짜는 코드의 거의 전부)
├─ scripts/collect.test.mjs    ← 필터 규칙 테스트
└─ deploy/
   ├─ build.sh                 ← pull → collect → build → 심볼릭 링크 교체
   ├─ builder.sh               ← builder 컨테이너의 5분 루프
   ├─ docker-compose.yml       ← blog(nginx) + builder(node)
   └─ nginx.conf
```

`quartz.config.ts`에서 바꿀 것:

| 항목 | 값 |
| --- | --- |
| `baseUrl` | `blog.dohyun06.com` |
| `locale` | `ko-KR` |
| `pageTitle` | 블로그 이름 |
| `ignorePatterns` | 기본값 유지 (content/에 이미 걸러진 것만 들어온다) |

## 3. collect.mjs

**입력**: vault 경로. **출력**: `content/` (매번 비우고 새로 만든다).

### 3.1. 게시 대상 판정

다음 중 하나라도 맞으면 게시한다.

- frontmatter `tags`에 `blog` 또는 `blog/...`가 있다.
- 본문에 inline `#blog` 또는 `#blog/...`가 있다. 단, code block과 inline code 안의 것은 무시한다.

제외 폴더: `.`으로 시작하는 폴더, `Templates/`, `Excalidraw/`. 태그가 붙어 있어도 제외한다.
템플릿에 `#blog` 예시가 들어가 실수로 게시되는 일을 막기 위해서다.

### 3.2. 노트 변환

게시 대상 노트를 vault 내 경로 그대로 `content/`에 복사하면서 아래만 고친다.

| 원문 | 대상이 게시됨 | 대상이 게시 안 됨 |
| --- | --- | --- |
| `[[노트]]`, `[[노트#H\|표시]]` | 그대로 둔다 | 일반 텍스트(`표시` 또는 `노트`)로 바꾼다 |
| `![[노트]]` (노트 embed) | 그대로 둔다 | 지운다 |
| `![[img.png]]`, `![](Assets/img.png)` | 이미지를 `content/`의 같은 경로로 복사 | (이미지는 항상 복사) |
| ` ```dataview ` / ` ```dataviewjs ` 블록 | 지운다 | 지운다 |
| `.excalidraw` embed | 지운다 (자동 export가 꺼져 있어 쓸 이미지가 없다) | 지운다 |

- 링크 해석은 Obsidian과 같은 규칙을 쓴다: 경로가 있으면 경로로, 없으면 basename으로 찾는다.
  첨부 파일은 `Assets/`(app.json의 `attachmentFolderPath`)를 먼저 본다.
- `#blog` 태그 자체는 본문에서 지운다. 사이트의 태그 페이지에 "blog"가 의미 없이 생기는 것을 막는다.
- 이미지는 **게시 노트가 참조하는 것만** 복사한다. vault 전체를 content로 넘기면 Quartz가 `Assets/`의 모든 파일(58MB, 비공개 노트 이미지 포함)을 그대로 공개한다. 이것이 Quartz 필터 플러그인 대신 복사 스크립트를 쓰는 이유다.

노트의 분류 속성은 역할이 나뉜다.

| 속성 | 역할 |
| --- | --- |
| `tags` | vault 안에서만 쓰는 태그. `blog`가 있으면 게시한다. `blog` 속성이 있는 글에서는 사이트에 나오지 않는다 |
| `category` | 사이트의 카테고리. `Develop/Backend` 같은 문자열이나 목록이고, 상위 카테고리까지 `/categories/<경로>` 페이지와 목록 탭이 생긴다. collect.mjs는 그대로 넘긴다 |
| `blog` | 사이트에 보일 태그(`/tags/<태그>`). collect.mjs가 이 값으로 `tags`를 바꾼다 |
| `series` | 시리즈 이름(문자열 하나). 같은 값을 가진 글이 2편 이상이면 글 상단에 작성일 순 목록이 나온다. collect.mjs는 그대로 넘긴다 |

### 3.3. 안전장치

- `--dry-run`: 게시될 노트와 이미지 목록만 출력한다. 처음 태그를 붙일 때 이걸로 확인한다.
- 게시 노트가 0개면 빌드를 중단한다 (vault clone이 깨졌을 때 사이트가 통째로 비는 것을 막는다).

### 3.4. 테스트

`node --test`로 판정·변환 규칙만 확인한다: code block 안 `#blog` 무시, 비게시 링크의 텍스트 변환, `|` 표시 텍스트 유지, 비게시 노트 embed 삭제, 이미지 수집.

## 4. 서버 (OCI)

### 4.1. 1회 설정

서버의 `~/infra`와 같은 사용자 홈에 `~/blog`를 둔다. 사용자는 `docker` 그룹에 속해 있어야 하고, compose의 `user: "1001:1001"`은 그 사용자의 uid·gid다.

```bash
git clone <deploy key로 접근하는 Obsidian 저장소 주소> ~/blog/vault   # core.sshCommand로 ~/.ssh/obsidian_deploy 사용
git clone <이 저장소 주소> ~/blog/app
docker compose -f ~/blog/app/deploy/docker-compose.yml up -d
```

1. GitHub `dohyun06/Obsidian`에 **read-only deploy key**를 등록하고 `~/.ssh/obsidian_deploy`에 둔다. `~/.ssh/known_hosts`에 github.com이 있어야 한다. builder는 이 두 파일만 읽기 전용으로 받는다.
2. infra 저장소의 `blog.dohyun06.com`은 `reverse_proxy blog:80`이다(`proxy` 네트워크).
3. builder는 `proxy` 네트워크에 붙이지 않는다. npm 패키지가 도는 컨테이너라 관리 서비스(Pocket ID, Infisical 등)에 닿지 않게 한다. 빌드가 멈춘 걸 알고 싶으면 Uptime Kuma push 모니터를 만들고 `~/blog/app/deploy/builder.env`에 `KUMA_PUSH_URL`을 넣는다. 이때 push 경로(`/api/push/*`)는 infra의 Uptime Kuma 사이트에서 Tinyauth 예외로 열어야 한다.

### 4.2. build.sh

`deploy/build.sh`가 vault를 pull하고, vault와 이 저장소의 HEAD가 지난 빌드와 같으면 끝낸다. 다르면 `collect.mjs`와 Quartz 빌드를 돌리고, `public/`을 새 `~/blog/site-<시각>` 폴더로 복사한 뒤 `~/blog/site` 심볼릭 링크를 한 번에 바꾼다. 예전 `site-*` 폴더는 지운다. `flock`으로 겹치는 실행을 막는다.

- builder 컨테이너 안에서 돈다. Node를 서버에 설치하지 않는다.
- 빌드가 실패하면 링크를 바꾸지 않으므로 이전 사이트가 그대로 남는다. 실패는 Dozzle의 builder 로그에 `build failed`로 남는다.
- 링크를 바꾸는 방식이라 읽는 쪽이 반쯤 복사된 사이트를 볼 일이 없다. 그래서 nginx는 `~/blog/site`가 아니라 `~/blog` 전체를 읽기 전용으로 받는다(바인드 마운트는 심볼릭 링크를 마운트 시점에 고정하기 때문).
- obsidian-git이 몇 분마다 commit하므로, vault와 이 저장소의 HEAD가 같으면 빌드를 건너뛴다.
  (shortcut: 비게시 노트만 바뀐 commit에도 빌드가 돈다. 서버 부하가 문제가 되면 collect 결과의 hash를 비교한다.)
- 릴리스 배포(GitHub Actions)는 테스트한 커밋으로 builder 안에서 `build.sh <커밋>`을 실행한다. compose 파일 자체가 바뀐 릴리스는 서버에서 `docker compose up -d`를 한 번 실행해야 반영된다.

## 5. 작업 순서

1. Quartz clone, `quartz.config.ts` 수정, 로컬에서 샘플 노트 몇 개로 `npx quartz build --serve` 확인
2. `collect.mjs` + 테스트 작성, 실제 vault에 `--dry-run`
3. 실제 노트 2~3개에 `#blog`를 붙이고 로컬에서 렌더링 확인 (수식, 섹션 링크, 이미지)
4. 서버 설정 (4.1), 컨테이너 가동
5. 태그 하나 붙여 commit → 5분 안에 게시되는지 확인

## 6. 결정할 것 (기본값으로 진행 가능)

| 질문 | 기본값 | 대안 |
| --- | --- | --- |
| 주소 | `dohyun06.is-a.dev/blog` (DNS·인증서 추가 없음) | `blog.dohyun06.is-a.dev` (is-a.dev 저장소에 PR 필요) |
| URL 경로 | vault 경로 그대로 (`/blog/3.-Resource/GIST/...`) | 게시 글을 `content/` 최상위로 평탄화 (basename 중복 시 충돌) |
| 비게시 노트 링크 | 일반 텍스트 | 링크 유지(404) |

## 7. 현재 상태와 위험

- 태그는 Obsidian처럼 대소문자를 구분하지 않는다. 그래서 `4. Archive/Club/Infoteam/Blog/`의 `#Blog` 글 3개가 게시 대상이 된다.
- vault 노트 453개 중 243개에 dataview 블록, 185개에 수식이 있다. 블로그 글에도 들어갈 가능성이 높다. 수식은 Quartz가 KaTeX로 렌더링하고, dataview는 위 규칙대로 지워진다.
- `#blog` 노트가 비게시 노트를 `![[...]]`로 embed하면 그 부분이 사라진다. 글이 비어 보이면 dry-run 출력에서 확인한다.
- deploy key는 vault 전체를 읽을 수 있다. 서버가 뚫리면 vault 전체가 노출된다 (지금도 sync-server가 같은 서버에 vault 내용을 갖고 있으므로 위험 수준은 비슷하다).
