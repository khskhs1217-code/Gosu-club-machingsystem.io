# ChessLab

GitHub Pages 홈페이지와, Muse에 의존하지 않는 독립 Cloudflare Worker 매칭 사이트 코드가 함께 들어 있습니다.

- 클럽 홈페이지: https://khskhs1217-code.github.io/Gosu-club-machingsystem.io/
- 매칭 시스템: https://chesslab.khskhs1217.workers.dev/
- 행마법 카드 체스: https://khskhs1217-code.github.io/Gosu-club-machingsystem.io/game.html
- 치팅 탐지: https://khskhs1217-code.github.io/Gosu-club-machingsystem.io/detective.html
- 체스닷컴 클럽: https://www.chess.com/clubs/about/gosu-keulreob

## 기능

- 닉네임, 체스닷컴 아이디, 레이팅 종류와 내 레이팅, 원하는 상대 레이팅 조건으로 신청
- 특수 조건 태그와 자유 입력, AI(Workers AI)가 의미를 판단해 맞는 상대만 매칭하고 이유 표시
- 대기열에서 특정 멤버를 골라 신청, 상대 체스닷컴 아이디 복사
- 대기 자동 취소 예약, 확정 매칭 취소 예약, 5분 주기 자동 정리(cron)
- 체스닷컴 공개 API로 실제 레이팅 불러오기
- 사이트 내 메시지, 승·무·패 전적, 조건 수정, 지난 조건으로 다시 신청, 상대 차단
- 대기열 검색·필터·정렬, 접속 중 표시, 알림 소리와 브라우저 알림
- 본인 확인은 신청 시 발급되는 비밀 토큰으로 하며 서버에는 해시만 저장

## 구조

- `src/worker.js` — Cloudflare Worker 하나로 UI와 API 제공
- `migrations/0001_init.sql` — D1 데이터베이스 구조
- `index.html` — GitHub Pages 클럽 홈페이지 (매칭 시스템 버튼 포함)
- `game.html` — 행마법 카드 체스 (손패 5장, 2장 쓰고 2장 뽑기, 시너지 보너스, 유니콘 순간이동, AI/2인 대전)
- `detective.html` — 치팅 탐지 (가상 사건 단서 판정, 확신도, 탐정 등급)
- `wrangler.toml` — Worker, D1, Workers AI, cron 설정

## 배포

```bash
npm install
npx wrangler login
npm run db:migrate
npm run deploy
```

## 매칭 규칙과 본인 확인

- 레이팅은 고른 시간 컨트롤 기준(불릿/블리츠/래피드)으로 서버가 체스닷컴 공개 API에서 직접 가져옵니다. 해당 종류 레이팅이 없으면 미레이팅으로 표시되고, 레이팅 범위를 건 상대와는 매칭되지 않습니다.
- 대국 종류(일반, 체스960, 킹 오브 더 힐, 쓰리체크, 크레이지하우스, 버그하우스, 아토믹, 호드, 레이싱 킹즈, 안티체스, 증강체스, 직접 입력)는 같은 종류끼리만 매칭되고, 상관없음을 고른 경우에만 다른 종류와도 매칭됩니다. 버그하우스는 파트너 찾기 신청으로 표시됩니다.
- 신청하면 확인 코드가 발급됩니다. 체스닷컴 설정 > 프로필 > 위치(Location) 칸에 코드를 넣고 저장하면 서버가 공개 API로 확인합니다. 코드는 만료(2시간) 전까지 새로고침이나 조건 수정으로 바뀌지 않으며, 확인 후 위치 칸의 코드는 지워도 됩니다. 인증된 기기나 IP에서는 같은 아이디로 다시 신청할 때 확인을 건너뜁니다(90일).
- 시간 컨트롤은 필수 조건이라 정확히 같은 시간 컨트롤끼리만 매칭됩니다(예: 10+0과 10+5는 매칭되지 않음). 레이팅 종류는 3분 미만 불릿, 3분 이상 10분 미만 블리츠, 10분 이상 래피드입니다. 희망 색상은 선호로 취급합니다.
- 매칭 대기 중에는 Lichess 퍼즐을 계속 불러와 풀 수 있습니다.

## 도구와 디자인

- `tools.html` — 분석 보드(Stockfish 19 lite 실시간 엔진, GPLv3), 봇 대국, 학습, 훈련, 상대 준비(기보 분석·FIDE 약점 분석·치팅 감지·대국 보고서 통합), 도구, 회원, 설정(다크/라이트, 보드 색상, 기물 스타일)
- 보드는 체스닷컴식 초록/크림 칸, cburnett 기물(GPLv2+, Colin M.L. Burnett), 드래그/클릭 이동, 마지막 수·합법 칸 표시를 모든 보드에 적용
- 치팅 감지는 오프닝 8수를 제외하고 레이팅·시간 컨트롤 기대치와 비교한 통계적 이상 신호이며 증거가 아님
- PWA 설치 안내는 한 번 닫으면 다시 뜨지 않고, 설치된 상태에서는 숨김
