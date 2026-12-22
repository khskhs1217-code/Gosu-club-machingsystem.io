# 고수클럽 체스 친선 매칭

고수클럽 멤버를 위한 체스 친선 대국 매칭 사이트입니다.
GitHub Pages 입구 페이지와, Muse에 의존하지 않는 독립 Cloudflare Worker 사이트 코드가 함께 들어 있습니다.

- 독립 사이트: https://gosu-club-matching.khskhs1217.workers.dev/
- GitHub 입구: https://khskhs1217-code.github.io/Gosu-club-machingsystem.io/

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
- `index.html` — GitHub Pages 입구 페이지
- `wrangler.toml` — Worker, D1, Workers AI, cron 설정

## 배포

```bash
npm install
npx wrangler login
npm run db:migrate
npm run deploy
```
