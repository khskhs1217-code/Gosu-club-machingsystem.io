import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const pages = ['index.html', 'tools.html', 'game.html', 'detective.html', 'links.html'];

test('모든 페이지에 제목·설명·공유 미리보기·대표 주소가 있다', () => {
  for (const page of pages) {
    const html = read(page);
    assert.match(html, /<title>[^<]*ChessLab[^<]*<\/title>/, page);
    assert.match(html, /<meta name="description" content="[^"]{20,}">/, page);
    assert.match(html, /<link rel="canonical" href="https:\/\/chesslab-kr\.pages\.dev\//, page);
    assert.match(html, /property="og:title"/, page);
    assert.match(html, /property="og:image"/, page);
    assert.match(html, /name="twitter:card"/, page);
    assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, `${page} h1`);
  }
  const worker = read('src/worker.js');
  assert.match(worker, /체스 친선 매칭 — ChessLab/);
  assert.match(worker, /property="og:title" content="체스 친선 매칭/);
});

test('인라인 스크립트와 주요 JS 파일 문법이 깨지지 않았다', () => {
  for (const page of pages) {
    const scripts = [...read(page).matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
    assert.ok(scripts.length > 0, page);
    scripts.forEach((script, index) => {
      assert.doesNotThrow(() => new vm.Script(script), `${page} script ${index}`);
    });
  }
  for (const file of ['i18n.js', 'ui.js', 'sw.js', '_worker.js', 'src/worker.js']) {
    assert.doesNotThrow(() => execFileSync(process.execPath, ['--check', path.join(root, file)]), file);
  }
});

test('내부 링크와 도구 탭 앵커가 실제 대상을 가리킨다', () => {
  const tools = read('tools.html');
  const tabs = new Set([...tools.matchAll(/data-tab="([^"]+)"/g)].map((m) => m[1]));
  for (const alias of ['scout', 'report', 'ratings']) assert.match(tools, new RegExp(`${alias}:`));
  for (const page of pages) {
    const html = read(page);
    const ids = new Set([...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]));
    for (const href of [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1])) {
      if (/^(https?:|mailto:)/.test(href) || href.includes('+') || href.includes('${')) continue;
      const [filePart, hash] = href.split('#');
      const file = filePart || page;
      if (file === './' || file === 'matching') continue;
      assert.ok(fs.existsSync(path.join(root, file)), `${page} -> ${href}`);
      if (!hash) continue;
      if (file === 'tools.html') assert.ok(tabs.has(hash) || ['scout', 'report', 'ratings'].includes(hash), `${page} -> ${href}`);
      else if (file === page) assert.ok(ids.has(hash), `${page} -> ${href}`);
    }
  }
});

test('프리미엄 가격과 결제 준비 중 안내가 정확하다', () => {
  const all = [read('index.html'), read('tools.html'), read('src/worker.js')].join('\n');
  for (const text of ['4,900원', '3,900원', '2,450원', '1,950원', '46,800원', '23,400원', '50% 할인', '결제 준비 중']) {
    assert.ok(all.includes(text), text);
  }
  assert.doesNotMatch(all, /고수 ?클럽 가입하면 무료|클럽 회원 무료|9,900원/);
  assert.match(read('src/worker.js'), /paymentReady:false/);
});

test('번역 사전에 할인 오역과 깨진 문구가 없다', () => {
  const i18n = read('i18n.js');
  assert.doesNotMatch(i18n, /Za darmo dla członków|Безкоштовно для членів|Bure kwa wanachama/);
  for (const page of pages) assert.doesNotMatch(read(page), /局面|유니콘 유니콘|�/, page);
});

test('체스 엔진 기본 규칙과 승격·캐슬링이 동작한다', () => {
  const context = {};
  vm.createContext(context);
  vm.runInContext(read('chess.min.js'), context);
  const game = new context.Chess();
  assert.equal(game.moves().length, 20);
  assert.ok(game.move('e4'));
  assert.ok(game.move('e5'));
  assert.ok(game.move('Nf3'));
  const promo = new context.Chess('8/P7/8/8/8/8/k6K/8 w - - 0 1');
  assert.ok(promo.move({ from: 'a7', to: 'a8', promotion: 'q' }));
  const castle = new context.Chess('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  assert.ok(castle.move('O-O'));
});

test('검색 파일과 앱 설치 정보가 준비됐다', () => {
  assert.match(read('robots.txt'), /Disallow: \/api\//);
  assert.match(read('robots.txt'), /Sitemap: https:\/\/chesslab-kr\.pages\.dev\/sitemap\.xml/);
  const sitemap = read('sitemap.xml');
  for (const url of ['/', '/tools', '/matching', '/game', '/detective', '/links']) {
    assert.ok(sitemap.includes(`https://chesslab-kr.pages.dev${url}`), url);
  }
  const manifest = JSON.parse(read('manifest.webmanifest'));
  assert.deepEqual(manifest.icons.map((icon) => icon.sizes), ['192x192', '512x512']);
});

test('모바일에서도 언어 선택이 숨겨지지 않는다', () => {
  assert.doesNotMatch(read('ui.css'), /\.gosu-lang-wrap\{display:none/);
  assert.match(read('ui.css'), /\.gosu-lang-wrap select\{width:72px/);
});


test('점검 페이지가 핵심 항목을 한 번에 검사한다', () => {
  const html = read('debug.html');
  assert.match(html, /noindex,nofollow/);
  for (const text of ['퍼즐 API와 정답 수순', '엔진', '매칭 API', '프리미엄 가격', '다크 모드', '번역 파일']) {
    assert.ok(html.includes(text), text);
  }
});

test('legal, refund, card wording, oauth structure', () => {
  const legal = read('legal.html');
  for (const t of ['운영자 정보','이용약관','개인정보처리방침','결제 개시 전 입력','의심 지표일 뿐 치팅 판정이 아니며','GPLv3']) assert.ok(legal.includes(t), t);
  for (const page of ['index.html','tools.html','game.html','detective.html','links.html']) assert.ok(read(page).includes('legal.html#terms'), page);
  const index = read('index.html');
  assert.equal((index.match(/mini-card soon/g)||[]).length, 3);
  assert.ok(!index.includes('아무 기물에나 붙여'));
  assert.ok(index.includes('같은 행마법을 가진 원래 기물만 움직입니다'));
  for (const f of ['index.html','tools.html','src/worker.js']) assert.ok(!read(f).includes('조금이라도 사용하면 환불할 수 없습니다'), f);
  assert.ok(read('tools.html').includes('의심 지표일 뿐 치팅 판정이 아니며'));
  const worker = read('src/worker.js');
  for (const id of ['google','naver','kakao','apple','facebook','x','discord','github','microsoft']) assert.ok(worker.includes(id+':{label:'), id);
  assert.ok(worker.includes('/api/auth/oauth/providers'));
  assert.ok(read('tools.html').includes('SNS 계정으로'));
});

test('analysis buttons open a popup', () => {
  const tools = read('tools.html');
  assert.ok(tools.includes('id="analysisModal"'));
  assert.ok(tools.includes('showAnalysisPopup("분석 보드 분석"'));
  assert.ok(tools.includes('showAnalysisPopup("AI 코치 분석"'));
  assert.ok(tools.includes('showAnalysisPopup("게임 리뷰 분석"'));
});
