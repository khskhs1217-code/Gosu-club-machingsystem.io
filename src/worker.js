// 고수클럽 체스 친선 매칭 — Cloudflare Worker (UI + API) + D1 + Workers AI
// 비밀 토큰은 브라우저에만 저장하고 서버에는 SHA-256 해시만 저장합니다.

const AI_MODELS = [
  "@cf/meta/llama-3.1-8b-instruct-fast",
  "@cf/meta/llama-3.2-3b-instruct",
];

const ENTITIES = [
  ["najdorf", ["najdorf", "나이도프", "나즈도르프"]],
  ["caro-kann", ["caro-kann", "caro kann", "카로칸", "카로-칸"]],
  ["sicilian", ["sicilian", "시실리안", "시칠리안"]],
  ["french", ["french defense", "프렌치", "프랑스 방어"]],
  ["london", ["london system", "런던 시스템", "런던"]],
  ["petrov", ["petrov", "페트로프", "러시아 방어"]],
  ["ruy-lopez", ["ruy lopez", "루이로페즈", "루이 로페즈", "스페니시"]],
  ["italian", ["italian game", "이탈리안", "지우코"]],
  ["queens-gambit", ["queen's gambit", "queens gambit", "퀸즈갬빗", "퀸즈 갬빗"]],
  ["kings-indian", ["king's indian", "kings indian", "킹스인디언", "킹스 인디언"]],
  ["english", ["english opening", "잉글리시 오프닝", "잉글리시"]],
  ["scandinavian", ["scandinavian", "스칸디나비안"]],
  ["alekhine", ["alekhine", "알레힌"]],
  ["pirc", ["pirc", "피르크"]],
  ["dutch", ["dutch defense", "더치"]],
  ["catalan", ["catalan", "카탈란"]],
  ["grunfeld", ["grunfeld", "그륀펠트", "그룬펠트"]],
  ["nimzo-indian", ["nimzo", "님조"]],
  ["slav", ["slav defense", "슬라브"]],
  ["vienna", ["vienna game", "비엔나"]],
  ["scotch", ["scotch game", "스코치"]],
  ["rook-endgame", ["rook endgame", "룩 엔드게임", "룩 엔딩"]],
  ["endgame", ["endgame", "엔드게임", "엔딩 연습"]],
  ["review", ["복기", "리뷰", "review", "analysis"]],
  ["tournament", ["대회 준비", "토너먼트", "tournament"]],
  ["blitz", ["블리츠 연습"]],
  ["bullet", ["불릿 연습"]],
];

function now() { return Date.now(); }
function uid() { return crypto.randomUUID(); }
function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}
function clean(v, max = 200) { return String(v ?? "").trim().slice(0, max); }
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function parseCondition(text) {
  const t = clean(text, 60).replace(/,/g, "");
  let m;
  if ((m = t.match(/^<=\s*(\d{3,4})$/))) return { min: null, max: +m[1] };
  if ((m = t.match(/^<\s*(\d{3,4})$/))) return { min: null, max: +m[1] - 1 };
  if ((m = t.match(/^>=\s*(\d{3,4})$/))) return { min: +m[1], max: null };
  if ((m = t.match(/^>\s*(\d{3,4})$/))) return { min: +m[1] + 1, max: null };
  if ((m = t.match(/^(\d{3,4})\s*[-~–]\s*(\d{3,4})$/))) return { min: Math.min(+m[1], +m[2]), max: Math.max(+m[1], +m[2]) };
  if ((m = t.match(/^(\d{3,4})\s*(이하|미만|이내)$/))) return { min: null, max: m[2] === "미만" ? +m[1] - 1 : +m[1] };
  if ((m = t.match(/^(\d{3,4})\s*(이상|초과)$/))) return { min: m[2] === "초과" ? +m[1] + 1 : +m[1], max: null };
  if ((m = t.match(/^(\d{3,4})$/))) return { min: +m[1] - 100, max: +m[1] + 100 };
  return { min: null, max: null };
}
function ratingOk(condMin, condMax, rating) {
  if (condMin != null && rating < condMin) return false;
  if (condMax != null && rating > condMax) return false;
  return true;
}
function entitiesOf(text) {
  const t = String(text || "").toLowerCase();
  const found = new Set();
  for (const [name, aliases] of ENTITIES) {
    if (aliases.some((a) => t.includes(a))) found.add(name);
  }
  // 나이도프는 시실리안의 한 종류이므로 시실리안 일반 희망과도 맞습니다.
  if (found.has("najdorf")) found.add("sicilian");
  if (found.has("rook-endgame")) found.add("endgame");
  return found;
}
function tagsOf(req) {
  try { return JSON.parse(req.special_tags || "[]"); } catch { return []; }
}
function specificTags(req) {
  return tagsOf(req).filter((t) => t && t !== "friendly");
}
function tokenSet(text) {
  let t = String(text || "").toLowerCase();
  for (const [name, aliases] of ENTITIES) {
    for (const a of aliases) t = t.split(a).join(" " + name + " ");
  }
  return new Set(t.split(/[^a-z0-9가-힣-]+/).filter((w) => w.length >= 2));
}

async function judgeSpecial(env, a, b) {
  const aTags = specificTags(a), bTags = specificTags(b);
  if (aTags.length && bTags.length && !aTags.some((t) => bTags.includes(t))) {
    return { verdict: "incompatible", reason: "특수 조건 종류가 서로 달라요.", source: "rule" };
  }
  const aText = clean(a.special_text, 300), bText = clean(b.special_text, 300);
  if (!aText && !bText) return { verdict: "compatible", reason: "둘 다 특별한 조건 없이 친선 대국을 원해요.", source: "rule" };
  if (!aText || !bText) return { verdict: "compatible", reason: "한쪽 특수 조건을 상대가 받아줄 수 있어요.", source: "rule" };

  const aEnt = entitiesOf(aText), bEnt = entitiesOf(bText);
  const overlap = [...aEnt].filter((e) => bEnt.has(e));
  // 서로 다른 구체적 오프닝을 명시한 경우는 AI보다 규칙을 우선합니다.
  const openingSet = new Set(["najdorf","caro-kann","french","london","petrov","ruy-lopez","italian","queens-gambit","kings-indian","english","scandinavian","alekhine","pirc","dutch","catalan","grunfeld","nimzo-indian","slav","vienna","scotch"]);
  const aOpen = [...aEnt].filter((e) => openingSet.has(e));
  const bOpen = [...bEnt].filter((e) => openingSet.has(e));
  if (aOpen.length && bOpen.length && !aOpen.some((e) => bOpen.includes(e))) {
    return { verdict: "incompatible", reason: "연습하고 싶은 오프닝이 서로 달라요.", source: "rule" };
  }
  if (overlap.length) {
    return { verdict: "compatible", reason: "둘 다 같은 주제(" + overlap.join(", ") + ") 연습을 원해요.", source: "rule" };
  }

  if (env.AI) {
    const prompt = [
      "You judge whether two chess players' special conditions for a friendly game are compatible.",
      "Complementary wishes are compatible (one wants to play the Najdorf as Black, the other wants practice against the Najdorf).",
      "Korean and English names of the same opening are identical (나이도프 = Najdorf).",
      "Different specific openings or conflicting must-have requirements are incompatible.",
      "Reply with ONLY JSON: {\"verdict\":\"compatible\"|\"incompatible\"|\"uncertain\",\"reason\":\"short Korean sentence\"}",
      "Player A tags: " + aTags.join(",") + " / text: " + aText,
      "Player B tags: " + bTags.join(",") + " / text: " + bText,
    ].join("\n");
    for (const model of AI_MODELS) {
      try {
        const res = await env.AI.run(model, {
          messages: [
            { role: "system", content: "You output only valid JSON." },
            { role: "user", content: prompt },
          ],
          max_tokens: 140,
          temperature: 0,
        });
        const raw = String(res?.response ?? res?.result?.response ?? "");
        const match = raw.match(/\{[\s\S]*\}/);
        if (match) {
          const parsed = JSON.parse(match[0]);
          if (["compatible", "incompatible", "uncertain"].includes(parsed.verdict)) {
            return {
              verdict: parsed.verdict === "uncertain" ? "incompatible" : parsed.verdict,
              reason: clean(parsed.reason, 160) || "AI가 특수 조건을 확인했어요.",
              source: "ai",
            };
          }
        }
      } catch (e) {
        // 다음 모델 또는 규칙 대체 판정으로 넘어갑니다.
      }
    }
  }

  const aTok = tokenSet(aText), bTok = tokenSet(bText);
  const common = [...aTok].filter((w) => bTok.has(w) && !["연습", "하고", "싶어요", "원해요", "상대"].includes(w));
  if (common.length) {
    return { verdict: "compatible", reason: "특수 조건에 공통 주제가 있어요: " + common.slice(0, 3).join(", "), source: "fallback" };
  }
  if (aTags.length && bTags.length && aTags.some((t) => bTags.includes(t))) {
    return { verdict: "incompatible", reason: "같은 종류지만 세부 조건이 맞는지 확인되지 않아 대기해요.", source: "fallback" };
  }
  return { verdict: "compatible", reason: "특수 조건이 서로 충돌하지 않아요.", source: "fallback" };
}

async function notify(env, requestId, text) {
  await env.DB.prepare("INSERT INTO notifications (id, request_id, text, is_read, created_at) VALUES (?, ?, ?, 0, ?)")
    .bind(uid(), requestId, text, now()).run();
}

async function sweep(env) {
  const t = now();
  const expired = (await env.DB.prepare("SELECT * FROM requests WHERE status='waiting' AND auto_cancel_at IS NOT NULL AND auto_cancel_at <= ?").bind(t).all()).results || [];
  for (const r of expired) {
    await env.DB.prepare("UPDATE requests SET status='cancelled' WHERE id=?").bind(r.id).run();
    await notify(env, r.id, "예약한 시간이 되어 대기 신청이 자동 취소됐어요.");
  }
  const dueMatches = (await env.DB.prepare("SELECT * FROM matches WHERE status='active' AND cancel_at IS NOT NULL AND cancel_at <= ?").bind(t).all()).results || [];
  for (const m of dueMatches) {
    await env.DB.prepare("UPDATE matches SET status='cancelled' WHERE id=?").bind(m.id).run();
    for (const rid of [m.a_id, m.b_id]) {
      await env.DB.prepare("UPDATE requests SET status='waiting', target_id=NULL WHERE id=? AND status='matched'").bind(rid).run();
      await notify(env, rid, "예약한 시간이 되어 매칭이 취소됐고 대기열로 돌아왔어요.");
    }
  }
}

function publicRequest(r) {
  return {
    id: r.id, nickname: r.nickname, chessId: r.chess_id, ratingType: r.rating_type,
    rating: r.rating, condText: r.cond_text, condMin: r.cond_min, condMax: r.cond_max,
    specialTags: tagsOf(r), specialText: r.special_text, color: r.color,
    timeControl: r.time_control, status: r.status, autoCancelAt: r.auto_cancel_at,
    createdAt: r.created_at, online: now() - r.last_seen < 45000,
  };
}

async function tryMatch(env, req) {
  const candidates = (await env.DB.prepare("SELECT * FROM requests WHERE status='waiting' AND id != ? ORDER BY created_at ASC").bind(req.id).all()).results || [];
  const blocks = (await env.DB.prepare("SELECT * FROM blocks WHERE blocker_key=? OR blocked_key=?").bind(req.identity_key, req.identity_key).all()).results || [];
  const blockedKeys = new Set();
  for (const b of blocks) {
    if (b.blocker_key === req.identity_key) blockedKeys.add(b.blocked_key);
    if (b.blocked_key === req.identity_key) blockedKeys.add(b.blocker_key);
  }
  const pool = candidates.filter((c) => {
    if (c.identity_key === req.identity_key) return false;
    if (blockedKeys.has(c.identity_key)) return false;
    if (req.target_id && c.id !== req.target_id) return false;
    if (c.target_id && c.target_id !== req.id) return false;
    if (c.rating_type !== req.rating_type) return false;
    if (!ratingOk(req.cond_min, req.cond_max, c.rating)) return false;
    if (!ratingOk(c.cond_min, c.cond_max, req.rating)) return false;
    if (req.time_control !== "any" && c.time_control !== "any" && req.time_control !== c.time_control) return false;
    if (req.color !== "any" && c.color !== "any" && req.color === c.color) return false;
    return true;
  });
  pool.sort((x, y) => Math.abs(x.rating - req.rating) - Math.abs(y.rating - req.rating));

  let lastNotice = "";
  for (const cand of pool.slice(0, 8)) {
    const judge = await judgeSpecial(env, req, cand);
    if (judge.verdict !== "compatible") {
      lastNotice = judge.reason;
      continue;
    }
    const matchId = uid();
    await env.DB.prepare("INSERT INTO matches (id, a_id, b_id, reason, status, created_at) VALUES (?, ?, ?, ?, 'active', ?)")
      .bind(matchId, req.id, cand.id, judge.reason, now()).run();
    await env.DB.prepare("UPDATE requests SET status='matched' WHERE id IN (?, ?)").bind(req.id, cand.id).run();
    await notify(env, req.id, "매칭이 성사됐어요! 상대는 " + cand.nickname + "님이에요. " + judge.reason);
    await notify(env, cand.id, "매칭이 성사됐어요! 상대는 " + req.nickname + "님이에요. " + judge.reason);
    return { matched: true, matchId, reason: judge.reason, judgeSource: judge.source };
  }
  return { matched: false, notice: lastNotice };
}

async function authRequest(env, request, id) {
  const token = request.headers.get("x-match-token") || "";
  if (!id || !token) return null;
  const row = await env.DB.prepare("SELECT * FROM requests WHERE id=?").bind(id).first();
  if (!row) return null;
  const hash = await sha256(token);
  return hash === row.token_hash ? row : null;
}

function validateForm(body) {
  const nickname = clean(body.nickname, 30);
  const chessId = clean(body.chessId, 40);
  const ratingType = ["rapid", "blitz", "bullet", "classic"].includes(body.ratingType) ? body.ratingType : "rapid";
  const rating = Math.max(100, Math.min(4000, parseInt(body.rating, 10) || 0));
  if (!nickname || !chessId || !rating) return null;
  const condText = clean(body.condText, 60);
  const cond = parseCondition(condText);
  const tags = Array.isArray(body.specialTags) ? body.specialTags.filter((t) => ["friendly","opening","endgame","tournament","review"].includes(t)).slice(0, 4) : [];
  return {
    nickname, chessId, ratingType, rating, condText, condMin: cond.min, condMax: cond.max,
    specialTags: tags, specialText: clean(body.specialText, 300),
    color: ["any", "white", "black"].includes(body.color) ? body.color : "any",
    timeControl: clean(body.timeControl || "any", 20),
    targetId: clean(body.targetId, 60) || null,
    autoCancelAt: body.autoCancelAt ? Number(body.autoCancelAt) : null,
  };
}

async function stateFor(env, me) {
  await sweep(env);
  const waiting = (await env.DB.prepare("SELECT * FROM requests WHERE status='waiting' ORDER BY created_at ASC LIMIT 200").all()).results || [];
  const statsRow = await env.DB.prepare(
    "SELECT (SELECT COUNT(*) FROM requests WHERE status='waiting') AS waiting, (SELECT COUNT(*) FROM matches WHERE status='active') AS active, (SELECT COUNT(*) FROM matches WHERE status='completed') AS completed"
  ).first();
  const out = { queue: waiting.map(publicRequest), stats: statsRow, me: null, match: null, opponent: null, notifications: [], messages: [], record: null };
  if (!me) return out;
  const fresh = await env.DB.prepare("SELECT * FROM requests WHERE id=?").bind(me.id).first();
  out.me = publicRequest(fresh);
  out.notifications = ((await env.DB.prepare("SELECT * FROM notifications WHERE request_id=? ORDER BY created_at DESC LIMIT 50").bind(me.id).all()).results || [])
    .map((n) => ({ id: n.id, text: n.text, read: !!n.is_read, createdAt: n.created_at }));
  const match = await env.DB.prepare("SELECT * FROM matches WHERE (a_id=? OR b_id=?) AND status='active' ORDER BY created_at DESC LIMIT 1").bind(me.id, me.id).first();
  if (match) {
    const oppId = match.a_id === me.id ? match.b_id : match.a_id;
    const opp = await env.DB.prepare("SELECT * FROM requests WHERE id=?").bind(oppId).first();
    out.match = { id: match.id, reason: match.reason, cancelAt: match.cancel_at, createdAt: match.created_at };
    out.opponent = opp ? publicRequest(opp) : null;
    out.messages = ((await env.DB.prepare("SELECT * FROM messages WHERE match_id=? ORDER BY created_at ASC LIMIT 200").bind(match.id).all()).results || [])
      .map((m) => ({ id: m.id, mine: m.sender_id === me.id, text: m.text, createdAt: m.created_at }));
  }
  const done = (await env.DB.prepare(
    "SELECT m.*, ra.identity_key AS a_key, rb.identity_key AS b_key FROM matches m JOIN requests ra ON ra.id=m.a_id JOIN requests rb ON rb.id=m.b_id WHERE m.status='completed' AND (ra.identity_key=? OR rb.identity_key=?)"
  ).bind(fresh.identity_key, fresh.identity_key).all()).results || [];
  let win = 0, draw = 0, loss = 0;
  for (const m of done) {
    if (m.winner === "draw") draw++;
    else if ((m.winner === "a" && m.a_key === fresh.identity_key) || (m.winner === "b" && m.b_key === fresh.identity_key)) win++;
    else loss++;
  }
  out.record = { win, draw, loss };
  return out;
}

async function handleApi(request, env, url) {
  const path = url.pathname;
  const method = request.method;
  let body = {};
  if (method !== "GET") {
    try { body = await request.json(); } catch { body = {}; }
  }

  if (path === "/api/state" && method === "GET") {
    const me = await authRequest(env, request, url.searchParams.get("requestId"));
    return json(await stateFor(env, me));
  }

  if (path.startsWith("/api/chess/") && method === "GET") {
    const username = decodeURIComponent(path.slice("/api/chess/".length)).trim();
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(username)) return json({ error: "아이디 형식이 올바르지 않아요." }, 400);
    const res = await fetch("https://api.chess.com/pub/player/" + encodeURIComponent(username.toLowerCase()) + "/stats", {
      headers: { "user-agent": "GosuClubMatching/1.0 (chess friendly matching)" },
    });
    if (!res.ok) return json({ error: "체스닷컴에서 아이디를 찾지 못했어요." }, 404);
    const s = await res.json();
    const pick = (k) => s[k]?.last?.rating ?? null;
    return json({ username, ratings: { rapid: pick("chess_rapid"), blitz: pick("chess_blitz"), bullet: pick("chess_bullet"), classic: pick("chess_daily") } });
  }

  if (path === "/api/requests" && method === "POST") {
    await sweep(env);
    const form = validateForm(body);
    if (!form) return json({ error: "닉네임, 체스닷컴 아이디, 레이팅을 입력해 주세요." }, 400);
    const id = uid();
    const token = newToken();
    const identity = (form.chessId || form.nickname).toLowerCase();
    await env.DB.prepare(
      "INSERT INTO requests (id, token_hash, identity_key, nickname, chess_id, rating_type, rating, cond_text, cond_min, cond_max, special_tags, special_text, color, time_control, status, target_id, auto_cancel_at, created_at, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'waiting', ?, ?, ?, ?)"
    ).bind(id, await sha256(token), identity, form.nickname, form.chessId, form.ratingType, form.rating, form.condText, form.condMin, form.condMax,
      JSON.stringify(form.specialTags), form.specialText, form.color, form.timeControl, form.targetId, form.autoCancelAt, now(), now()).run();
    const row = await env.DB.prepare("SELECT * FROM requests WHERE id=?").bind(id).first();
    const result = await tryMatch(env, row);
    return json({ requestId: id, token, ...result });
  }

  const reqMatch = path.match(/^\/api\/requests\/([^/]+)(?:\/(cancel|autocancel|heartbeat))?$/);
  if (reqMatch) {
    const me = await authRequest(env, request, reqMatch[1]);
    if (!me) return json({ error: "본인 확인에 실패했어요." }, 403);
    const action = reqMatch[2] || "";
    if (method === "PATCH" && !action) {
      if (me.status !== "waiting") return json({ error: "대기 중일 때만 조건을 수정할 수 있어요." }, 400);
      const form = validateForm({ ...body, nickname: body.nickname || me.nickname, chessId: body.chessId || me.chess_id });
      if (!form) return json({ error: "입력값을 확인해 주세요." }, 400);
      await env.DB.prepare(
        "UPDATE requests SET nickname=?, chess_id=?, rating_type=?, rating=?, cond_text=?, cond_min=?, cond_max=?, special_tags=?, special_text=?, color=?, time_control=?, target_id=?, auto_cancel_at=?, last_seen=? WHERE id=?"
      ).bind(form.nickname, form.chessId, form.ratingType, form.rating, form.condText, form.condMin, form.condMax, JSON.stringify(form.specialTags),
        form.specialText, form.color, form.timeControl, form.targetId, form.autoCancelAt, now(), me.id).run();
      const row = await env.DB.prepare("SELECT * FROM requests WHERE id=?").bind(me.id).first();
      return json(await tryMatch(env, row));
    }
    if (method === "POST" && action === "cancel") {
      if (me.status === "matched") return json({ error: "매칭된 상태에서는 매칭 취소를 이용해 주세요." }, 400);
      await env.DB.prepare("UPDATE requests SET status='cancelled' WHERE id=?").bind(me.id).run();
      return json({ ok: true });
    }
    if (method === "POST" && action === "autocancel") {
      const at = body.at ? Number(body.at) : null;
      await env.DB.prepare("UPDATE requests SET auto_cancel_at=? WHERE id=?").bind(at, me.id).run();
      await sweep(env);
      return json({ ok: true, autoCancelAt: at });
    }
    if (method === "POST" && action === "heartbeat") {
      await env.DB.prepare("UPDATE requests SET last_seen=? WHERE id=?").bind(now(), me.id).run();
      return json({ ok: true });
    }
  }

  const matchMatch = path.match(/^\/api\/matches\/([^/]+)\/(cancel|schedule-cancel|complete|message|block)$/);
  if (matchMatch && method === "POST") {
    const me = await authRequest(env, request, body.requestId);
    if (!me) return json({ error: "본인 확인에 실패했어요." }, 403);
    const match = await env.DB.prepare("SELECT * FROM matches WHERE id=?").bind(matchMatch[1]).first();
    if (!match || (match.a_id !== me.id && match.b_id !== me.id)) return json({ error: "매칭을 찾지 못했어요." }, 404);
    const oppId = match.a_id === me.id ? match.b_id : match.a_id;
    const action = matchMatch[2];
    if (action === "message") {
      const text = clean(body.text, 500);
      if (!text) return json({ error: "메시지를 입력해 주세요." }, 400);
      await env.DB.prepare("INSERT INTO messages (id, match_id, sender_id, text, created_at) VALUES (?, ?, ?, ?, ?)")
        .bind(uid(), match.id, me.id, text, now()).run();
      await notify(env, oppId, me.nickname + "님이 메시지를 보냈어요.");
      return json({ ok: true });
    }
    if (action === "block") {
      const opp = await env.DB.prepare("SELECT * FROM requests WHERE id=?").bind(oppId).first();
      if (opp) {
        await env.DB.prepare("INSERT OR IGNORE INTO blocks (blocker_key, blocked_key, created_at) VALUES (?, ?, ?)")
          .bind(me.identity_key, opp.identity_key, now()).run();
      }
      return json({ ok: true });
    }
    if (match.status !== "active") return json({ error: "이미 종료된 매칭이에요." }, 400);
    if (action === "schedule-cancel") {
      const at = body.at ? Number(body.at) : null;
      await env.DB.prepare("UPDATE matches SET cancel_at=? WHERE id=?").bind(at, match.id).run();
      if (at) await notify(env, oppId, "상대가 매칭 취소 예약을 걸었어요.");
      await sweep(env);
      return json({ ok: true, cancelAt: at });
    }
    if (action === "cancel") {
      await env.DB.prepare("UPDATE matches SET status='cancelled' WHERE id=?").bind(match.id).run();
      for (const rid of [match.a_id, match.b_id]) {
        await env.DB.prepare("UPDATE requests SET status='waiting', target_id=NULL WHERE id=? AND status='matched'").bind(rid).run();
      }
      await notify(env, oppId, "상대가 매칭을 취소했어요. 대기열로 돌아왔어요.");
      return json({ ok: true });
    }
    if (action === "complete") {
      const result = ["win", "draw", "loss"].includes(body.result) ? body.result : "draw";
      const mySide = match.a_id === me.id ? "a" : "b";
      const oppSide = mySide === "a" ? "b" : "a";
      const winner = result === "draw" ? "draw" : result === "win" ? mySide : oppSide;
      await env.DB.prepare("UPDATE matches SET status='completed', winner=?, completed_at=? WHERE id=?").bind(winner, now(), match.id).run();
      await env.DB.prepare("UPDATE requests SET status='completed' WHERE id IN (?, ?)").bind(match.a_id, match.b_id).run();
      await notify(env, oppId, "대국 결과가 기록됐어요.");
      return json({ ok: true });
    }
  }

  if (path === "/api/notifications/read" && method === "POST") {
    const me = await authRequest(env, request, body.requestId);
    if (!me) return json({ error: "본인 확인에 실패했어요." }, 403);
    await env.DB.prepare("UPDATE notifications SET is_read=1 WHERE request_id=?").bind(me.id).run();
    return json({ ok: true });
  }

  if (path === "/api/blocks" && method === "DELETE") {
    const me = await authRequest(env, request, body.requestId);
    if (!me) return json({ error: "본인 확인에 실패했어요." }, 403);
    await env.DB.prepare("DELETE FROM blocks WHERE blocker_key=?").bind(me.identity_key).run();
    return json({ ok: true });
  }

  return json({ error: "찾을 수 없는 주소예요." }, 404);
}

const PAGE = `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>고수클럽 체스 친선 매칭</title>
<style>
:root{color-scheme:dark;--bg:#10131a;--card:#1a1f2b;--line:#ffffff22;--text:#f4f1e8;--muted:#b9bdc9;--accent:#e8c468;--dark:#211a08}
*{box-sizing:border-box}body{margin:0;background:radial-gradient(circle at top,#26314a,#10131a 60%);color:var(--text);font-family:system-ui,-apple-system,"Segoe UI",sans-serif}
.wrap{max-width:1080px;margin:0 auto;padding:24px 16px 60px}header{text-align:center;padding:28px 0 10px}.piece{font-size:58px;color:var(--accent)}h1{margin:8px 0;font-size:clamp(30px,6vw,48px)}p{color:var(--muted);line-height:1.65}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}@media(max-width:820px){.grid{grid-template-columns:1fr}}
.card{background:#1a1f2bee;border:1px solid var(--line);border-radius:20px;padding:20px;margin-top:16px}h2{margin:0 0 14px;font-size:21px}
label{display:block;font-size:13px;color:var(--muted);margin:12px 0 5px}input,select,textarea{width:100%;padding:11px 12px;border-radius:11px;border:1px solid var(--line);background:#0d1017;color:var(--text);font:inherit}
.row{display:grid;grid-template-columns:1fr 1fr;gap:10px}.tags{display:flex;flex-wrap:wrap;gap:8px}.tag{border:1px solid var(--line);background:#ffffff0d;color:var(--text);border-radius:999px;padding:8px 13px;cursor:pointer}.tag.on{background:var(--accent);color:var(--dark);font-weight:700}
button{font:inherit;cursor:pointer}.primary{width:100%;margin-top:18px;padding:15px;border:0;border-radius:999px;background:var(--accent);color:var(--dark);font-weight:800;font-size:17px}
.ghost{background:#ffffff12;color:var(--text);border:1px solid var(--line);border-radius:999px;padding:9px 14px}.danger{background:#5a2430;color:#ffd9de;border:1px solid #ffffff2a;border-radius:999px;padding:9px 14px}
.item{border:1px solid var(--line);background:#ffffff08;border-radius:14px;padding:13px;margin:10px 0}.small{font-size:13px;color:var(--muted)}.online{color:#8ee6a0}.badge{display:inline-block;background:#ffffff14;border-radius:999px;padding:2px 9px;font-size:12px;margin-right:5px}
.msg{max-width:82%;padding:9px 12px;border-radius:14px;margin:7px 0;background:#ffffff12}.msg.mine{margin-left:auto;background:#e8c468;color:var(--dark)}
#notice{white-space:pre-wrap}.stats{display:flex;gap:10px;justify-content:center;flex-wrap:wrap}.stats span{background:#ffffff10;border:1px solid var(--line);padding:7px 13px;border-radius:999px}
</style></head><body><div class="wrap">
<header><div class="piece">♞</div><h1>고수클럽 체스 친선 매칭</h1>
<p>원하는 상대 레이팅과 특수 조건을 입력하세요. AI가 특수 조건까지 확인해서 맞는 상대와 매칭해 드립니다.</p>
<div class="stats" id="stats"></div></header>

<div class="card" id="myCard" style="display:none"></div>
<div class="card" id="noticeCard" style="display:none"><h2>알림</h2><div id="notice"></div><button class="ghost" onclick="readNotis()">모두 읽음</button></div>

<div class="grid">
<section class="card"><h2>매칭 신청</h2>
<label>닉네임</label><input id="nickname" maxlength="30" placeholder="예: 현수">
<label>체스닷컴 아이디</label><div class="row"><input id="chessId" maxlength="40" placeholder="예: ouverture-e"><button class="ghost" onclick="loadRating()">레이팅 불러오기</button></div>
<div class="row"><div><label>레이팅 종류</label><select id="ratingType"><option value="rapid">래피드</option><option value="blitz">블리츠</option><option value="bullet">불릿</option><option value="classic">클래식</option></select></div>
<div><label>내 레이팅</label><input id="rating" type="number" min="100" max="4000" placeholder="예: 1650"></div></div>
<label>원하는 상대 레이팅 조건</label><input id="condText" maxlength="60" placeholder="예: &lt;1800 또는 1400-1800">
<label>특수 조건 종류</label><div class="tags" id="tags"></div>
<label>특수 조건 자세히</label><textarea id="specialText" rows="3" maxlength="300" placeholder="예: 시실리안 나이도프 연습 하고 싶어요"></textarea>
<div class="row"><div><label>희망 색상</label><select id="color"><option value="any">상관없음</option><option value="white">백</option><option value="black">흑</option></select></div>
<div><label>시간 컨트롤</label><select id="timeControl"><option value="any">상관없음</option><option>3+2</option><option>5+3</option><option>10+5</option><option>15+10</option><option>30+30</option></select></div></div>
<label>대기 자동 취소 예약</label><select id="autoCancel"><option value="">예약 없음</option><option value="30">30분 뒤</option><option value="60">1시간 뒤</option><option value="120">2시간 뒤</option><option value="360">6시간 뒤</option></select>
<p class="small" id="targetInfo"></p>
<button class="primary" id="submitBtn" onclick="submitForm()">매칭 신청하기</button>
<button class="ghost" style="margin-top:10px" onclick="reapply()">지난 조건 불러오기</button>
<button class="ghost" style="margin-top:10px" onclick="askNotify()">브라우저 알림 켜기</button>
</section>

<section class="card"><h2>대기열</h2>
<div class="row"><input id="search" placeholder="닉네임·아이디·조건 검색" oninput="renderQueue()">
<select id="sort" onchange="renderQueue()"><option value="old">오래 기다린 순</option><option value="rating">레이팅 높은 순</option><option value="close">내 레이팅과 가까운 순</option></select></div>
<label>종류 필터</label><select id="filterType" onchange="renderQueue()"><option value="">전체</option><option value="rapid">래피드</option><option value="blitz">블리츠</option><option value="bullet">불릿</option><option value="classic">클래식</option></select>
<div id="queue"></div></section>
</div>
<p class="small" style="text-align:center">고수클럽 멤버 전용 친선 대국 매칭 · 신청 정보는 이 브라우저의 비밀 토큰으로 보호돼요.</p>
</div>
<script>
var state={queue:[],stats:{},me:null,match:null,opponent:null,notifications:[],messages:[],record:null};
var selectedTags={friendly:true};var targetId=null;var lastNotiCount=-1;
var TAGLIST=[["friendly","그냥 친선"],["opening","오프닝 연습"],["endgame","엔드게임"],["tournament","대회 준비"],["review","복기"]];
function el(id){return document.getElementById(id)}
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function cred(){try{return JSON.parse(localStorage.getItem("gosuCred")||"null")}catch(e){return null}}
function headers(){var c=cred();return c?{"content-type":"application/json","x-match-token":c.token}:{"content-type":"application/json"}}
function typeName(t){return {rapid:"래피드",blitz:"블리츠",bullet:"불릿",classic:"클래식"}[t]||t}
function tagName(t){for(var i=0;i<TAGLIST.length;i++)if(TAGLIST[i][0]===t)return TAGLIST[i][1];return t}
function renderTags(){el("tags").innerHTML=TAGLIST.map(function(t){return '<button type="button" class="tag'+(selectedTags[t[0]]?" on":"")+'" onclick="toggleTag(\\''+t[0]+'\\')">'+t[1]+"</button>"}).join("")}
function toggleTag(t){selectedTags[t]=!selectedTags[t];renderTags()}
function formData(){var mins=el("autoCancel").value;return{nickname:el("nickname").value.trim(),chessId:el("chessId").value.trim(),ratingType:el("ratingType").value,rating:Number(el("rating").value),condText:el("condText").value.trim(),specialTags:Object.keys(selectedTags).filter(function(k){return selectedTags[k]}),specialText:el("specialText").value.trim(),color:el("color").value,timeControl:el("timeControl").value,targetId:targetId,autoCancelAt:mins?Date.now()+Number(mins)*60000:null}}
function fillForm(f){if(!f)return;el("nickname").value=f.nickname||"";el("chessId").value=f.chessId||"";el("ratingType").value=f.ratingType||"rapid";el("rating").value=f.rating||"";el("condText").value=f.condText||"";el("specialText").value=f.specialText||"";el("color").value=f.color||"any";el("timeControl").value=f.timeControl||"any";selectedTags={};(f.specialTags||["friendly"]).forEach(function(t){selectedTags[t]=true});renderTags()}
function reapply(){var f=null;try{f=JSON.parse(localStorage.getItem("gosuLastForm")||"null")}catch(e){} if(f){fillForm(f);alert("지난 조건을 불러왔어요.")}else alert("저장된 지난 조건이 없어요.")}
async function loadRating(){var id=el("chessId").value.trim();if(!id)return alert("체스닷컴 아이디를 먼저 입력해 주세요.");var r=await fetch("/api/chess/"+encodeURIComponent(id));var d=await r.json();if(!r.ok)return alert(d.error||"불러오지 못했어요.");var v=d.ratings[el("ratingType").value];if(v){el("rating").value=v;alert(typeName(el("ratingType").value)+" 레이팅 "+v+"을 불러왔어요.")}else alert("그 종류의 레이팅 기록이 없어요.")}
async function submitForm(){var f=formData();localStorage.setItem("gosuLastForm",JSON.stringify(f));var c=cred();var editing=state.me&&state.me.status==="waiting";
 var url=editing?"/api/requests/"+c.requestId:"/api/requests";var r=await fetch(url,{method:editing?"PATCH":"POST",headers:headers(),body:JSON.stringify(f)});var d=await r.json();
 if(!r.ok)return alert(d.error||"신청하지 못했어요.");if(d.requestId&&d.token)localStorage.setItem("gosuCred",JSON.stringify({requestId:d.requestId,token:d.token}));
 targetId=null;el("targetInfo").textContent="";alert(d.matched?("매칭이 성사됐어요! "+(d.reason||"")):(d.notice?("대기열에 등록됐어요. "+d.notice):"대기열에 등록됐어요."));refresh()}
function pickTarget(id,nick){targetId=id;el("targetInfo").textContent=nick+"님을 골라 신청합니다. 신청 버튼을 눌러 주세요.";window.scrollTo({top:0,behavior:"smooth"})}
function renderQueue(){var q=el("search").value.toLowerCase();var ft=el("filterType").value;var myRating=Number(el("rating").value)||0;
 var list=state.queue.filter(function(r){if(ft&&r.ratingType!==ft)return false;var hay=(r.nickname+" "+r.chessId+" "+r.condText+" "+r.specialText).toLowerCase();return !q||hay.indexOf(q)>=0});
 if(el("sort").value==="rating")list.sort(function(a,b){return b.rating-a.rating});if(el("sort").value==="close")list.sort(function(a,b){return Math.abs(a.rating-myRating)-Math.abs(b.rating-myRating)});
 el("queue").innerHTML=list.length?list.map(function(r){return '<div class="item"><b>'+esc(r.nickname)+'</b> <span class="small">@'+esc(r.chessId)+'</span> '+(r.online?'<span class="online">● 접속 중</span>':'<span class="small">○ 자리 비움</span>')+'<br><span class="badge">'+typeName(r.ratingType)+" "+r.rating+'</span><span class="badge">상대 '+esc(r.condText||"상관없음")+'</span><span class="badge">'+esc(r.timeControl)+'</span><br><span class="small">'+esc(r.specialTags.map(tagName).join(", "))+" "+esc(r.specialText)+'</span><br><button class="ghost" style="margin-top:8px" onclick="pickTarget(\\''+r.id+'\\',\\''+esc(r.nickname)+'\\')">이 멤버와 매칭 신청</button></div>'}).join(""):'<p>지금 대기 중인 멤버가 없어요.</p>'}
function fmtTime(ts){return ts?new Date(ts).toLocaleString("ko-KR"):""}
function renderMine(){var card=el("myCard");if(!state.me){card.style.display="none";el("submitBtn").textContent="매칭 신청하기";return}
 card.style.display="block";var h="<h2>내 상태</h2>";
 if(state.record)h+='<p class="small">전적 '+state.record.win+"승 "+state.record.draw+"무 "+state.record.loss+"패</p>";
 if(state.match&&state.opponent){var o=state.opponent;h+='<div class="item"><b>매칭 상대: '+esc(o.nickname)+'</b> <span class="small">@'+esc(o.chessId)+"</span> "+(o.online?'<span class="online">● 접속 중</span>':"")+'<br><span class="badge">'+typeName(o.ratingType)+" "+o.rating+'</span><span class="badge">'+esc(o.timeControl)+'</span><p class="small">AI 확인: '+esc(state.match.reason)+"</p>";
  if(state.match.cancelAt)h+='<p class="small">매칭 취소 예약: '+fmtTime(state.match.cancelAt)+"</p>";
  h+='<button class="ghost" onclick="copyId()">상대 아이디 복사</button> <button class="ghost" onclick="scheduleMatchCancel()">30분 뒤 취소 예약</button> <button class="danger" onclick="cancelMatch()">매칭 취소</button> <button class="danger" onclick="blockOpp()">상대 차단</button>';
  h+='<div style="margin-top:14px">'+state.messages.map(function(m){return '<div class="msg'+(m.mine?" mine":"")+'">'+esc(m.text)+"</div>"}).join("")+'</div><div class="row"><input id="msgText" maxlength="500" placeholder="상대에게 메시지"><button class="ghost" onclick="sendMsg()">보내기</button></div>';
  h+='<p class="small">대국이 끝나면 결과를 기록해 주세요.</p><button class="ghost" onclick="completeMatch(\\'win\\')">승</button> <button class="ghost" onclick="completeMatch(\\'draw\\')">무</button> <button class="ghost" onclick="completeMatch(\\'loss\\')">패</button></div>'}
 else if(state.me.status==="waiting"){h+="<p>대기 중이에요. 조건이 맞는 멤버가 오면 알림이 가요.</p>";if(state.me.autoCancelAt)h+='<p class="small">자동 취소 예약: '+fmtTime(state.me.autoCancelAt)+"</p>";
  h+='<button class="danger" onclick="cancelRequest()">대기 취소</button> <span class="small">아래 양식을 고치고 신청 버튼을 누르면 조건이 수정돼요.</span>';el("submitBtn").textContent="조건 수정하고 다시 찾기"}
 else{h+="<p>상태: "+esc(state.me.status)+"</p>";el("submitBtn").textContent="새로 매칭 신청하기"}
 card.innerHTML=h;
 var notis=state.notifications||[];el("noticeCard").style.display=notis.length?"block":"none";
 el("notice").innerHTML=notis.map(function(n){return '<div class="item">'+(n.read?"":"<b>새 알림</b> ")+esc(n.text)+'<br><span class="small">'+fmtTime(n.createdAt)+"</span></div>"}).join("");
 var unread=notis.filter(function(n){return !n.read}).length;
 if(lastNotiCount>=0&&unread>lastNotiCount){beep();if(window.Notification&&Notification.permission==="granted")new Notification("고수클럽 매칭 알림",{body:notis[0]?notis[0].text:"새 알림이 있어요."})}
 lastNotiCount=unread}
function beep(){try{var ctx=new (window.AudioContext||window.webkitAudioContext)();var o=ctx.createOscillator();o.frequency.value=880;o.connect(ctx.destination);o.start();o.stop(ctx.currentTime+0.18)}catch(e){}}
function askNotify(){if(window.Notification)Notification.requestPermission()}
async function apiPost(path,body){var r=await fetch(path,{method:"POST",headers:headers(),body:JSON.stringify(body||{})});var d=await r.json();if(!r.ok)alert(d.error||"처리하지 못했어요.");refresh();return d}
function copyId(){if(state.opponent)navigator.clipboard.writeText(state.opponent.chessId).then(function(){alert("상대 아이디를 복사했어요.")})}
function cancelRequest(){var c=cred();apiPost("/api/requests/"+c.requestId+"/cancel",{})}
function cancelMatch(){var c=cred();apiPost("/api/matches/"+state.match.id+"/cancel",{requestId:c.requestId})}
function scheduleMatchCancel(){var c=cred();apiPost("/api/matches/"+state.match.id+"/schedule-cancel",{requestId:c.requestId,at:Date.now()+30*60000})}
function completeMatch(result){var c=cred();apiPost("/api/matches/"+state.match.id+"/complete",{requestId:c.requestId,result:result})}
function blockOpp(){var c=cred();apiPost("/api/matches/"+state.match.id+"/block",{requestId:c.requestId}).then(function(){alert("상대를 차단했어요. 앞으로 서로 매칭되지 않아요.")})}
function sendMsg(){var c=cred();var t=el("msgText").value.trim();if(t)apiPost("/api/matches/"+state.match.id+"/message",{requestId:c.requestId,text:t})}
function readNotis(){var c=cred();if(c)apiPost("/api/notifications/read",{requestId:c.requestId})}
async function refresh(){var c=cred();var url="/api/state"+(c?"?requestId="+encodeURIComponent(c.requestId):"");var r=await fetch(url,{headers:headers()});state=await r.json();
 el("stats").innerHTML="<span>대기 "+(state.stats.waiting||0)+"명</span><span>진행 중 매칭 "+(state.stats.active||0)+"</span><span>완료 "+(state.stats.completed||0)+"판</span>";
 renderQueue();renderMine()}
async function heartbeat(){var c=cred();if(c&&state.me&&(state.me.status==="waiting"||state.me.status==="matched")){try{await fetch("/api/requests/"+c.requestId+"/heartbeat",{method:"POST",headers:headers(),body:"{}"})}catch(e){}}}
renderTags();reapplySilent();refresh();setInterval(refresh,5000);setInterval(heartbeat,20000);
function reapplySilent(){try{var f=JSON.parse(localStorage.getItem("gosuLastForm")||"null");if(f)fillForm(f)}catch(e){}}
</script></body></html>`;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      try {
        return await handleApi(request, env, url);
      } catch (e) {
        return json({ error: "서버 오류가 났어요. 잠시 뒤 다시 시도해 주세요." }, 500);
      }
    }
    return new Response(PAGE, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(sweep(env));
  },
};
