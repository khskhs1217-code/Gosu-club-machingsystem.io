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
function newVerifyCode() {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return "GOSU-" + [...bytes].map((b) => chars[b % chars.length]).join("");
}
async function deviceTokenHash(request) {
  const t = request.headers.get("x-device-token") || "";
  return t ? sha256("device:" + t) : "";
}
async function ipHash(env, request) {
  const ip = request.headers.get("cf-connecting-ip") || (request.headers.get("x-forwarded-for") || "").split(",")[0].trim();
  if (!ip) return "";
  let row = await env.DB.prepare("SELECT value FROM server_secrets WHERE key='ip_salt'").first();
  if (!row) {
    const salt = newToken() + newToken();
    await env.DB.prepare("INSERT OR IGNORE INTO server_secrets (key, value) VALUES ('ip_salt', ?)").bind(salt).run();
    row = await env.DB.prepare("SELECT value FROM server_secrets WHERE key='ip_salt'").first();
  }
  return sha256(row.value + ":" + ip);
}
async function isRemembered(env, request, identity) {
  const [dt, ih] = [await deviceTokenHash(request), await ipHash(env, request)];
  if (!dt && !ih) return false;
  const row = await env.DB.prepare(
    "SELECT 1 AS ok FROM verified_devices WHERE identity_key=? AND expires_at>? AND ((?<>'' AND token_hash=?) OR (?<>'' AND ip_hash=?)) LIMIT 1"
  ).bind(identity, now(), dt, dt, ih, ih).first();
  return !!row;
}
async function rememberVerified(env, request, identity) {
  const [dt, ih] = [await deviceTokenHash(request), await ipHash(env, request)];
  await env.DB.prepare(
    "INSERT OR REPLACE INTO verified_devices (identity_key, token_hash, ip_hash, verified_at, expires_at) VALUES (?, ?, ?, ?, ?)"
  ).bind(identity, dt, ih, now(), now() + 90 * 24 * 3600 * 1000).run();
}
async function issueVerifyCode(env, requestId) {
  const code = newVerifyCode();
  const expires = now() + 2 * 60 * 60 * 1000;
  await env.DB.prepare("UPDATE requests SET verify_code=?, verify_expires_at=? WHERE id=?").bind(code, expires, requestId).run();
  return { code, expires };
}
// Keep the same code until it expires. Reissuing on every state refresh or
// condition edit would invalidate the code the user already put in Location.
async function ensureVerifyCode(env, row) {
  if (row.verify_code && row.verify_expires_at && row.verify_expires_at > now()) {
    return { code: row.verify_code, expires: row.verify_expires_at };
  }
  return issueVerifyCode(env, row.id);
}
function parseCondition(text) {
  const t = clean(text, 60).replace(/,/g, "").replace(/\s+/g, " ");
  if (!t || /^(상관없음|아무나|무관|any)$/i.test(t)) return { min: null, max: null, parsed: true };
  let m;
  if ((m = t.match(/^<=\s*(\d{3,4})$/))) return { min: null, max: +m[1], parsed: true };
  if ((m = t.match(/^<\s*(\d{3,4})$/))) return { min: null, max: +m[1] - 1, parsed: true };
  if ((m = t.match(/^>=\s*(\d{3,4})$/))) return { min: +m[1], max: null, parsed: true };
  if ((m = t.match(/^>\s*(\d{3,4})$/))) return { min: +m[1] + 1, max: null, parsed: true };
  if ((m = t.match(/^(\d{3,4})\s*(?:부터)?\s*[-~–]\s*(\d{3,4})\s*(?:까지|사이)?$/))) return { min: Math.min(+m[1], +m[2]), max: Math.max(+m[1], +m[2]), parsed: true };
  if ((m = t.match(/^(\d{3,4})\s*부터\s*(\d{3,4})\s*까지$/))) return { min: Math.min(+m[1], +m[2]), max: Math.max(+m[1], +m[2]), parsed: true };
  if ((m = t.match(/^(\d{3,4})\s*(?:±|\+\/-)\s*(\d{1,4})$/))) return { min: +m[1] - +m[2], max: +m[1] + +m[2], parsed: true };
  if ((m = t.match(/^(\d{3,4})\s*(이하|미만|이내|까지)(?:로|인|인 사람)?$/))) return { min: null, max: m[2] === "미만" ? +m[1] - 1 : +m[1], parsed: true };
  if ((m = t.match(/^(\d{3,4})\s*(이상|초과|부터)(?:로|인|인 사람)?$/))) return { min: m[2] === "초과" ? +m[1] + 1 : +m[1], max: null, parsed: true };
  if ((m = t.match(/^(\d{3})0\s*대$/))) return { min: +m[1] * 10, max: +m[1] * 10 + 99, parsed: true };
  if ((m = t.match(/^(\d{3,4})\s*(?:정도|쯤|근처)?$/))) return { min: +m[1] - 100, max: +m[1] + 100, parsed: true };
  return { min: null, max: null, parsed: false };
}
function ratingOk(condMin, condMax, rating) {
  if (!rating) return condMin == null && condMax == null;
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
          prompt: "You output only valid JSON.\n" + prompt,
          max_tokens: 140,
          temperature: 0,
        });
        const raw = String(res?.response ?? res?.result?.response ?? res?.choices?.[0]?.message?.content ?? res?.result?.choices?.[0]?.message?.content ?? "");
        const verdictMatch = raw.match(/"verdict"\s*:\s*"(compatible|incompatible|uncertain)"/);
        if (verdictMatch) {
          const reasonMatch = raw.match(/"reason"\s*:\s*"([^"]*)"/);
          return {
            verdict: verdictMatch[1] === "uncertain" ? "compatible" : verdictMatch[1],
            reason: clean(reasonMatch ? reasonMatch[1] : "", 160) || "AI가 특수 조건을 확인했어요.",
            source: "ai",
          };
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
    return { verdict: "compatible", reason: "같은 종류의 특수 조건을 원해요. 세부 내용은 상대와 정해 주세요.", source: "fallback" };
  }
  return { verdict: "compatible", reason: "특수 조건이 서로 충돌하지 않아요.", source: "fallback" };
}

async function notify(env, requestId, text) {
  await env.DB.prepare("INSERT INTO notifications (id, request_id, text, is_read, created_at) VALUES (?, ?, ?, 0, ?)")
    .bind(uid(), requestId, text, now()).run();
}

let lastRematchAt = 0;
const judgeCache = new Map();
async function rematchWaiting(env) {
  const waiting = (await env.DB.prepare("SELECT * FROM requests WHERE status='waiting' ORDER BY created_at ASC LIMIT 100").all()).results || [];
  try { await refreshRatings(env, waiting); } catch (e) { /* 기존 레이팅으로 계속합니다. */ }
  let made = 0;
  for (const r of waiting) {
    const fresh = await env.DB.prepare("SELECT * FROM requests WHERE id=? AND status='waiting'").bind(r.id).first();
    if (!fresh) continue;
    const res = await tryMatch(env, fresh);
    if (res.matched) made++;
  }
  return made;
}
async function sweep(env, forceRematch = false) {
  const t = now();
  const expired = (await env.DB.prepare("SELECT * FROM requests WHERE status='waiting' AND auto_cancel_at IS NOT NULL AND auto_cancel_at <= ?").bind(t).all()).results || [];
  for (const r of expired) {
    await env.DB.prepare("UPDATE requests SET status='cancelled' WHERE id=?").bind(r.id).run();
    await notify(env, r.id, "예약한 시간이 되어 대기 신청이 자동 취소됐어요.");
  }
  const dueMatches = (await env.DB.prepare("SELECT * FROM matches WHERE status='active' AND cancel_at IS NOT NULL AND cancel_at <= ?").bind(t).all()).results || [];
  for (const m of dueMatches) {
    await env.DB.prepare("UPDATE matches SET status='cancelled', cancelled_at=? WHERE id=?").bind(t, m.id).run();
    for (const rid of [m.a_id, m.b_id]) {
      await env.DB.prepare("UPDATE requests SET status='waiting', target_id=NULL WHERE id=? AND status='matched'").bind(rid).run();
      await notify(env, rid, "예약한 시간이 되어 매칭이 취소됐고 대기열로 돌아왔어요.");
    }
  }
  await env.DB.prepare("UPDATE requests SET target_id=NULL WHERE status='waiting' AND target_id IS NOT NULL AND target_id NOT IN (SELECT id FROM requests WHERE status='waiting')").run();
  // 상태 조회마다 재검사하면 느려지므로, 기존 대기자 재검사는 5분 cron과 취소·차단 해제 때만 합니다.
  if (forceRematch) {
    lastRematchAt = t;
    try { await rematchWaiting(env); } catch (e) { /* 다음 스윕에서 다시 시도합니다. */ }
  }
}

function publicRequest(r) {
  return {
    id: r.id, nickname: r.nickname, chessId: r.chess_id, ratingType: r.rating_type,
    rating: r.rating || null, condText: r.cond_text, condMin: r.cond_min, condMax: r.cond_max,
    specialTags: tagsOf(r), specialText: r.special_text, color: r.color,
    timeControl: r.time_control, status: r.status, autoCancelAt: r.auto_cancel_at,
    createdAt: r.created_at, online: now() - r.last_seen < 45000, verified: !!r.verified, variant: r.variant || "standard", variantLabel: variantLabel(r.variant || "standard", r.variant_label), ratingSource: r.rating_source || "",
  };
}

function publicMatchPlayer(r) {
  return {
    nickname: r.nickname, ratingType: r.rating_type, rating: r.rating || null,
    timeControl: r.time_control, variant: r.variant || "standard",
    variantLabel: variantLabel(r.variant || "standard", r.variant_label),
    specialTags: tagsOf(r), specialText: r.special_text,
  };
}

async function tryMatch(env, req) {
  if (!req.verified) return { matched: false, notice: "체스닷컴 아이디 본인 확인이 끝나면 매칭이 시작돼요." };
  if (!/^\d+\+\d+$/.test(req.time_control || "")) return { matched: false, notice: "시간 컨트롤을 골라 주세요. 같은 시간 컨트롤끼리만 매칭돼요." };
  const candidates = (await env.DB.prepare("SELECT * FROM requests WHERE status='waiting' AND id != ? ORDER BY created_at ASC").bind(req.id).all()).results || [];
  const blocks = (await env.DB.prepare("SELECT * FROM blocks WHERE blocker_key=? OR blocked_key=?").bind(req.identity_key, req.identity_key).all()).results || [];
  const blockedKeys = new Set();
  for (const b of blocks) {
    if (b.blocker_key === req.identity_key) blockedKeys.add(b.blocked_key);
    if (b.blocked_key === req.identity_key) blockedKeys.add(b.blocker_key);
  }
  const cancelled = (await env.DB.prepare("SELECT a_id, b_id, cancelled_at FROM matches WHERE status='cancelled' AND (a_id=? OR b_id=?)").bind(req.id, req.id).all()).results || [];
  // 취소 직후 같은 쌍이 바로 다시 붙는 것만 막고, 시간이 지나면 다시 매칭될 수 있게 합니다.
  const cancelledWith = new Set(cancelled.filter((m) => m.cancelled_at && now() - m.cancelled_at < 600000).map((m) => (m.a_id === req.id ? m.b_id : m.a_id)));
  let sameIdentityWaiting = false;
  const pool = candidates.filter((c) => {
    if (!c.verified) return false;
    if (c.identity_key === req.identity_key) { sameIdentityWaiting = true; return false; }
    if (blockedKeys.has(c.identity_key)) return false;
    if (cancelledWith.has(c.id) && req.target_id !== c.id) return false;
    if (req.target_id && c.id !== req.target_id) return false;
    if (c.target_id && c.target_id !== req.id) return false;
    if (c.time_control !== req.time_control) return false; // 시간 컨트롤은 선호가 아니라 필수 조건입니다.
    if (c.rating_type !== req.rating_type) return false;
    const myVariant = req.variant || "standard", candVariant = c.variant || "standard";
    if (myVariant !== "any" && candVariant !== "any" && myVariant !== candVariant) return false;
    // 저장된 조건 대신 원문을 다시 해석해 파서 개선이 기존 대기자에게도 적용되게 합니다.
    const myCond = parseCondition(req.cond_text), candCond = parseCondition(c.cond_text);
    if (!ratingOk(myCond.min, myCond.max, c.rating)) return false;
    if (!ratingOk(candCond.min, candCond.max, req.rating)) return false;
    return true;
  });
  const prefPenalty = (c) =>
    (req.color !== "any" && c.color !== "any" && req.color === c.color ? 100 : 0);
  pool.sort((x, y) => (Math.abs(x.rating - req.rating) + prefPenalty(x)) - (Math.abs(y.rating - req.rating) + prefPenalty(y)));

  let lastNotice = "";
  for (const cand of pool.slice(0, 30)) {
    const cacheKey = [req.id, cand.id].sort().join("|") + "|" + (req.special_tags || "") + "|" + (req.special_text || "") + "|" + (cand.special_tags || "") + "|" + (cand.special_text || "");
    let judge = judgeCache.get(cacheKey);
    if (!judge || now() - judge.at > 600000) {
      judge = { ...(await judgeSpecial(env, req, cand)), at: now() };
      if (judgeCache.size > 500) judgeCache.clear(); judgeCache.set(cacheKey, judge);
    }
    if (judge.verdict !== "compatible") {
      lastNotice = judge.reason;
      continue;
    }
    const notes = [];
    if (req.color !== "any" && cand.color !== "any" && req.color === cand.color) {
      notes.push("희망 색상이 같아서 한쪽이 양보해야 해요.");
    }
    const reason = judge.reason + (notes.length ? " " + notes.join(" ") : "");
    const matchId = uid();
    await env.DB.prepare("INSERT INTO matches (id, a_id, b_id, reason, status, created_at) VALUES (?, ?, ?, ?, 'active', ?)")
      .bind(matchId, req.id, cand.id, reason, now()).run();
    const claim = await env.DB.prepare("UPDATE requests SET status='matched' WHERE id IN (?, ?) AND status='waiting'").bind(req.id, cand.id).run();
    if ((claim.meta?.changes ?? 0) !== 2) {
      await env.DB.prepare("DELETE FROM matches WHERE id=?").bind(matchId).run();
      continue;
    }
    await notify(env, req.id, "매칭이 성사됐어요! 상대는 " + cand.nickname + "님이에요. " + reason);
    await notify(env, cand.id, "매칭이 성사됐어요! 상대는 " + req.nickname + "님이에요. " + reason);
    return { matched: true, matchId, reason, judgeSource: judge.source };
  }
  if (!lastNotice && sameIdentityWaiting && !pool.length) {
    lastNotice = "같은 체스닷컴 아이디로 낸 신청끼리는 매칭되지 않아요.";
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

const VARIANT_ALIASES = {
  standard: ["standard","일반","일반체스","표준","클래식체스"],
  chess960: ["chess960","960","피셔랜덤","체스960","fischerrandom"],
  kingofthehill: ["kingofthehill","koth","킹오브더힐","킹오브힐"],
  threecheck: ["threecheck","3check","쓰리체크","삼체크"],
  crazyhouse: ["crazyhouse","크레이지하우스"],
  bughouse: ["bughouse","버그하우스"],
  atomic: ["atomic","아토믹"],
  horde: ["horde","호드"],
  racingkings: ["racingkings","레이싱킹즈","레이싱킹"],
  antichess: ["antichess","안티체스","자살체스","giveaway"],
  augmented: ["augmented","증강체스","증강"],
  any: ["any","상관없음","무관"],
};
const VARIANT_LABELS = { standard:"일반 체스", chess960:"체스960", kingofthehill:"킹 오브 더 힐", threecheck:"쓰리체크", crazyhouse:"크레이지하우스", bughouse:"버그하우스 (파트너 찾기)", atomic:"아토믹", horde:"호드", racingkings:"레이싱 킹즈", antichess:"안티체스", augmented:"증강체스", any:"변형 상관없음" };
function normalizeVariant(raw) {
  const key = clean(raw, 60).toLowerCase().replace(/[\s\-_]+/g, "");
  if (!key) return "standard";
  for (const [name, aliases] of Object.entries(VARIANT_ALIASES)) {
    if (aliases.some((a) => a.replace(/[\s\-_]+/g, "") === key)) return name;
  }
  return key;
}
function variantLabel(variant, label) {
  return VARIANT_LABELS[variant] || clean(label, 60) || variant;
}
function ratingTypeForTimeControl(tc, fallback = "rapid") {
  const m = String(tc || "").match(/^(\d+)\+(\d+)$/);
  if (!m) return fallback;
  const baseMinutes = Number(m[1]);
  if (baseMinutes < 3) return "bullet";
  if (baseMinutes < 10) return "blitz";
  return "rapid";
}
async function fetchChessRating(chessId, ratingType, variant = "standard") {
  try {
    const res = await fetch("https://api.chess.com/pub/player/" + encodeURIComponent(String(chessId).toLowerCase()) + "/stats", {
      headers: { "user-agent": "GosuClubMatching/1.0 (chess friendly matching)" }, signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return { value: null, source: "" };
    const st = await res.json();
    if (variant === "chess960" && st.chess960_daily?.last?.rating) {
      return { value: st.chess960_daily.last.rating, source: "체스960 레이팅" };
    }
    const key = { rapid: "chess_rapid", blitz: "chess_blitz", bullet: "chess_bullet", classic: "chess_daily" }[ratingType];
    const value = st[key]?.last?.rating ?? null;
    return { value, source: variant !== "standard" && variant !== "any" ? "변형 전용 레이팅이 없어 시간 컨트롤 레이팅을 참고값으로 써요" : "" };
  } catch (e) { return { value: null, source: "" }; }
}
const ratingCache = new Map();
async function refreshRatings(env, rows) {
  for (const r of rows) {
    const type = ratingTypeForTimeControl(r.time_control, r.rating_type);
    if (type === r.rating_type && r.rating) continue; // 신청 때 서버가 가져온 값을 재사용해 API 반복 호출을 막습니다.
    const cacheKey = r.identity_key + "|" + type + "|" + (r.variant || "standard");
    let rating = ratingCache.get(cacheKey);
    if (!rating || now() - rating.at > 600000) {
      const fetched = await fetchChessRating(r.chess_id, type, r.variant || "standard");
      rating = { value: fetched.value, source: fetched.source, at: now() };
      ratingCache.set(cacheKey, rating);
    }
    if (rating.value != null && (rating.value !== r.rating || type !== r.rating_type || rating.source !== (r.rating_source || ""))) {
      await env.DB.prepare("UPDATE requests SET rating=?, rating_type=?, rating_source=? WHERE id=?").bind(rating.value, type, rating.source, r.id).run();
      r.rating = rating.value; r.rating_type = type; r.rating_source = rating.source;
    } else if (type !== r.rating_type) {
      await env.DB.prepare("UPDATE requests SET rating=0, rating_type=?, rating_source=? WHERE id=?").bind(type, rating.source, r.id).run();
      r.rating = 0; r.rating_type = type; r.rating_source = rating.source;
    }
  }
}
function validateForm(body) {
  const nickname = clean(body.nickname, 30);
  const chessId = clean(body.chessId, 40);
  const rawTimeControl = clean(body.timeControl || "10+5", 20);
  const timeControl = /^\d+\+\d+$/.test(rawTimeControl) ? rawTimeControl : "10+5";
  const ratingType = ratingTypeForTimeControl(timeControl, ["rapid", "blitz", "bullet", "classic"].includes(body.ratingType) ? body.ratingType : "rapid");
  const rating = 0; // 서버가 체스닷컴 공개 API에서 직접 가져옵니다. 0은 미레이팅.
  if (!nickname || !chessId) return null;
  const condText = clean(body.condText, 60);
  const cond = parseCondition(condText);
  const tags = Array.isArray(body.specialTags) ? body.specialTags.filter((t) => ["friendly","opening","endgame","tournament","review"].includes(t)).slice(0, 4) : [];
  return {
    nickname, chessId, ratingType, rating, condText, condMin: cond.min, condMax: cond.max, condParsed: cond.parsed,
    specialTags: tags, specialText: clean(body.specialText, 300),
    color: ["any", "white", "black"].includes(body.color) ? body.color : "any",
    timeControl,
    variant: normalizeVariant(body.variant === "custom" ? body.variantCustom : body.variant),
    variantLabel: clean(body.variant === "custom" ? body.variantCustom : (VARIANT_LABELS[normalizeVariant(body.variant)] || body.variant), 60),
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
  const activeRows = (await env.DB.prepare(
    "SELECT m.created_at AS match_created_at, ra.nickname AS a_nickname, ra.rating_type AS a_rating_type, ra.rating AS a_rating, ra.time_control AS a_time_control, ra.variant AS a_variant, ra.variant_label AS a_variant_label, ra.special_tags AS a_special_tags, ra.special_text AS a_special_text, rb.nickname AS b_nickname, rb.rating_type AS b_rating_type, rb.rating AS b_rating, rb.time_control AS b_time_control, rb.variant AS b_variant, rb.variant_label AS b_variant_label, rb.special_tags AS b_special_tags, rb.special_text AS b_special_text FROM matches m JOIN requests ra ON ra.id=m.a_id JOIN requests rb ON rb.id=m.b_id WHERE m.status='active' ORDER BY m.created_at DESC LIMIT 50"
  ).all()).results || [];
  const side = (row, prefix) => publicMatchPlayer({
    nickname: row[prefix + "_nickname"], rating_type: row[prefix + "_rating_type"], rating: row[prefix + "_rating"],
    time_control: row[prefix + "_time_control"], variant: row[prefix + "_variant"], variant_label: row[prefix + "_variant_label"],
    special_tags: row[prefix + "_special_tags"], special_text: row[prefix + "_special_text"],
  });
  const activeMatches = activeRows.map((row) => ({ a: side(row, "a"), b: side(row, "b"), createdAt: row.match_created_at }));
  const out = { queue: waiting.map(publicRequest), activeMatches, stats: statsRow, me: null, match: null, opponent: null, notifications: [], messages: [], record: null };
  if (!me) return out;
  let fresh = await env.DB.prepare("SELECT * FROM requests WHERE id=?").bind(me.id).first();
  if (!fresh.verified && fresh.status === "waiting") {
    await ensureVerifyCode(env, fresh);
    fresh = await env.DB.prepare("SELECT * FROM requests WHERE id=?").bind(me.id).first();
  }
  out.me = publicRequest(fresh);
  if (!fresh.verified) { out.me.verifyCode = fresh.verify_code; out.me.verifyExpiresAt = fresh.verify_expires_at; }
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

  if ((path === "/api/puzzles" || path === "/api/puzzle") && method === "GET") {
    // Batch endpoint: one Lichess request yields up to 50 puzzles, so the
    // client can queue them instead of hitting /api/puzzle/next (which is
    // rate-limited per IP and quickly returns 429 from shared egress IPs).
    try {
      const res = await fetch("https://lichess.org/api/puzzle/batch/mix?nb=50", {
        headers: { "user-agent": "GosuClubMatching/1.0 (https://gosu-club-matching.khskhs1217.workers.dev/; lichess puzzle)", "accept": "application/json" },
      });
      if (res.status === 429) return json({ error: "리체스 퍼즐 요청이 잠시 제한됐어요. 조금 뒤 다시 눌러 주세요." }, 429);
      if (!res.ok) return json({ error: "리체스에서 퍼즐을 가져오지 못했어요. 다시 시도해 주세요." }, 502);
      const d = await res.json();
      const list = (Array.isArray(d && d.puzzles) ? d.puzzles : [])
        .map((item) => (item && item.puzzle) || item)
        .filter((pz) => pz && pz.id && pz.fen && Array.isArray(pz.solution) && pz.solution.length)
        .map((pz) => ({
          id: pz.id, rating: pz.rating || null, themes: Array.isArray(pz.themes) ? pz.themes : [],
          fen: pz.fen, solution: pz.solution, lastMove: pz.lastMove || null,
          url: "https://lichess.org/training/" + encodeURIComponent(pz.id),
        }));
      if (!list.length) return json({ error: "리체스 퍼즐 형식을 읽지 못했어요. 다시 시도해 주세요." }, 502);
      if (path === "/api/puzzle") return json(list[Math.floor(Math.random() * list.length)]);
      return json({ puzzles: list });
    } catch (e) {
      return json({ error: "리체스에 연결하지 못했어요. 다시 시도해 주세요." }, 502);
    }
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
    const fetchedRating = await fetchChessRating(form.chessId, form.ratingType, form.variant); form.rating = fetchedRating.value || 0; form.ratingSource = fetchedRating.source;
    const remembered = await isRemembered(env, request, identity);
    await env.DB.prepare(
      "INSERT INTO requests (id, token_hash, identity_key, nickname, chess_id, rating_type, rating, cond_text, cond_min, cond_max, special_tags, special_text, color, time_control, status, target_id, auto_cancel_at, created_at, last_seen, verified, variant, variant_label, rating_source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'waiting', ?, ?, ?, ?, ?, ?, ?, ?)"
    ).bind(id, await sha256(token), identity, form.nickname, form.chessId, form.ratingType, form.rating, form.condText, form.condMin, form.condMax,
      JSON.stringify(form.specialTags), form.specialText, form.color, form.timeControl, form.targetId, form.autoCancelAt, now(), now(), remembered ? 1 : 0, form.variant, form.variantLabel, form.ratingSource || "").run();
    let verify = null;
    if (!remembered) verify = await issueVerifyCode(env, id);
    const row = await env.DB.prepare("SELECT * FROM requests WHERE id=?").bind(id).first();
    const result = remembered ? await tryMatch(env, row) : { matched: false, notice: "체스닷컴 아이디 본인 확인이 끝나면 매칭이 시작돼요." };
    return json({ requestId: id, token, verified: remembered, verifyCode: verify?.code || null, verifyExpiresAt: verify?.expires || null, ...result, warning: form.condText && !form.condParsed ? "레이팅 조건을 이해하지 못해 상관없음으로 등록됐어요. 예: <1800, 1400-1800, 1800 이하" : "" });
  }

  const reqMatch = path.match(/^\/api\/requests\/([^/]+)(?:\/(cancel|autocancel|heartbeat|verify|verify-reissue))?$/);
  if (reqMatch) {
    const me = await authRequest(env, request, reqMatch[1]);
    if (!me) return json({ error: "본인 확인에 실패했어요." }, 403);
    const action = reqMatch[2] || "";
    if (method === "PATCH" && !action) {
      if (me.status !== "waiting") return json({ error: "대기 중일 때만 조건을 수정할 수 있어요." }, 400);
      const form = validateForm({ ...body, nickname: body.nickname || me.nickname, chessId: body.chessId || me.chess_id });
      if (!form) return json({ error: "입력값을 확인해 주세요." }, 400);
      const fetchedRating = await fetchChessRating(form.chessId, form.ratingType, form.variant); form.rating = fetchedRating.value || 0; form.ratingSource = fetchedRating.source;
      const newIdentity = (form.chessId || form.nickname).toLowerCase();
      let verified = me.verified;
      if (newIdentity !== me.identity_key) verified = (await isRemembered(env, request, newIdentity)) ? 1 : 0;
      await env.DB.prepare(
        "UPDATE requests SET nickname=?, chess_id=?, identity_key=?, verified=?, rating_type=?, rating=?, rating_source=?, variant=?, variant_label=?, cond_text=?, cond_min=?, cond_max=?, special_tags=?, special_text=?, color=?, time_control=?, target_id=?, auto_cancel_at=?, last_seen=? WHERE id=?"
      ).bind(form.nickname, form.chessId, newIdentity, verified, form.ratingType, form.rating, form.ratingSource || "", form.variant, form.variantLabel, form.condText, form.condMin, form.condMax, JSON.stringify(form.specialTags),
        form.specialText, form.color, form.timeControl, form.targetId, form.autoCancelAt, now(), me.id).run();
      let verify = null;
      if (!verified) {
        // Same Chess.com ID: keep the existing code. New ID: the old code
        // proves nothing about the new account, so issue a fresh one.
        verify = newIdentity !== me.identity_key ? await issueVerifyCode(env, me.id) : await ensureVerifyCode(env, me);
      }
      const row = await env.DB.prepare("SELECT * FROM requests WHERE id=?").bind(me.id).first();
      const result = await tryMatch(env, row);
      return json({ verifyCode: verify?.code || null, verifyExpiresAt: verify?.expires || null, ...result, warning: form.condText && !form.condParsed ? "레이팅 조건을 이해하지 못해 상관없음으로 등록됐어요. 예: <1800, 1400-1800, 1800 이하" : "" });
    }
    if (method === "POST" && action === "verify-reissue") {
      if (me.verified) return json({ verified: true });
      const v = await issueVerifyCode(env, me.id);
      return json({ verified: false, verifyCode: v.code, verifyExpiresAt: v.expires });
    }
    if (method === "POST" && action === "verify") {
      if (me.verified) return json({ verified: true, ...(await tryMatch(env, me)) });
      if (!me.verify_code || !me.verify_expires_at || me.verify_expires_at <= now()) {
        const v = await issueVerifyCode(env, me.id);
        return json({ verified: false, verifyCode: v.code, verifyExpiresAt: v.expires, error: "확인 코드가 만료돼서 새 코드를 발급했어요. 체스닷컴 프로필 '위치(Location)' 칸에 새 코드를 넣고 저장한 뒤 다시 확인해 주세요." }, 400);
      }
      // Normalize so case, spaces, hyphens and surrounding characters do
      // not matter: "gosu abc123", "GOSU-ABC123" and "서울 GOSU-ABC123!"
      // all match the issued code.
      const norm = (s) => String(s || "").normalize("NFKC").toUpperCase().replace(/[^A-Z0-9]/g, "");
      const wanted = norm(me.verify_code);
      const username = String(me.chess_id || "").trim().replace(/^@/, "").toLowerCase();
      let profile = null, lastStatus = 0, found = false, sawDifferentCode = false;
      // Chess.com's public API is served through caches that can return a
      // stale profile (without the just-added Location code) on some
      // requests and a fresh one on others, so try several URL forms and
      // accept the code if any response contains it.
      const bust = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
      const urls = [
        () => "https://api.chess.com/pub/player/" + encodeURIComponent(username) + "?_=" + bust(),
        () => "https://api.chess.com/pub/player/" + encodeURIComponent(username),
        () => "https://api.chess.com/pub/player/" + encodeURIComponent(username.toUpperCase()) + "?x=" + bust(),
        () => "https://api.chess.com/pub/player/" + encodeURIComponent(username) + "/?v=" + bust(),
      ];
      for (let attempt = 0; attempt < 12 && !found; attempt++) {
        if (attempt) await new Promise((r) => setTimeout(r, 250));
        try {
          const res = await fetch(urls[attempt % urls.length](), {
            headers: {
              "user-agent": "GosuClubMatching/1.0 (https://gosu-club-matching.khskhs1217.workers.dev/; chess friendly matching)",
              "accept": "application/json",
              "cache-control": "no-cache",
              "pragma": "no-cache",
            },
            cf: { cacheTtl: 0, cacheEverything: false },
          });
          lastStatus = res.status;
          if (res.status === 404) break;
          if (!res.ok) continue;
          const candidate = await res.json();
          if (String(candidate.username || "").toLowerCase() !== username) continue;
          profile = candidate;
          // Check location first, then name/title and any other public
          // string field, so a code placed in Location always passes.
          const fields = [profile.location, profile.name, profile.title,
            ...Object.values(profile).filter((v) => typeof v === "string")];
          found = fields.some((v) => norm(v).includes(wanted));
          if (!found) {
            const other = fields.join(" ").toUpperCase().match(/GOSU[-\s]?[A-Z0-9]{6}/g) || [];
            if (other.some((c) => norm(c) !== wanted)) sawDifferentCode = true;
          }
        } catch (e) {
          lastStatus = 0;
        }
      }
      if (lastStatus === 404 && !profile) {
        return json({ verified: false, error: "체스닷컴에서 그 아이디를 찾지 못했어요. 신청한 아이디가 맞는지 확인해 주세요." }, 400);
      }
      if (!profile) {
        return json({ verified: false, error: "체스닷컴 API가 프로필 요청을 막거나 오류를 냈어요. 코드는 그대로 유효하니 조금 뒤 확인 버튼을 다시 눌러 주세요." }, 502);
      }
      if (!found && sawDifferentCode) {
        return json({ verified: false, error: "프로필 '위치(Location)' 칸에 다른 확인 코드가 들어 있어요. 화면에 표시된 현재 코드로 바꿔 저장한 뒤 다시 눌러 주세요." }, 400);
      }
      if (!found) {
        return json({ verified: false, error: "프로필 '위치(Location)' 칸에서 확인 코드를 찾지 못했어요. 체스닷컴 설정 > 프로필 > 위치(Location) 칸에 화면의 코드를 넣고 저장했는지 확인해 주세요. 저장 직후에는 체스닷컴 반영이 늦어 몇 분 뒤 다시 누르면 통과할 수 있어요." }, 400);
      }
      await env.DB.prepare("UPDATE requests SET verified=1, verify_code=NULL, verify_expires_at=NULL WHERE id=?").bind(me.id).run();
      await rememberVerified(env, request, me.identity_key);
      await notify(env, me.id, "체스닷컴 아이디 본인 확인이 끝났어요. 위치(Location) 칸에 넣은 코드는 지워도 돼요.");
      const row = await env.DB.prepare("SELECT * FROM requests WHERE id=?").bind(me.id).first();
      return json({ verified: true, ...(await tryMatch(env, row)) });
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
      await env.DB.prepare("UPDATE matches SET status='cancelled', cancelled_at=? WHERE id=?").bind(now(), match.id).run();
      for (const rid of [match.a_id, match.b_id]) {
        await env.DB.prepare("UPDATE requests SET status='waiting', target_id=NULL WHERE id=? AND status='matched'").bind(rid).run();
      }
      await notify(env, oppId, "상대가 매칭을 취소했어요. 대기열로 돌아왔어요.");
      await rematchWaiting(env);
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
    await rematchWaiting(env);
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
.pzWrap{display:grid;grid-template-columns:minmax(0,440px) minmax(0,1fr);gap:18px;align-items:start}@media(max-width:760px){.pzWrap{grid-template-columns:minmax(0,1fr)}}
.pzBoardCol{min-width:0}.pzSide{min-width:0}.pzButtons{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:12px 0}.pzButtons button{flex:0 1 auto}
.pzBoard{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));grid-template-rows:repeat(8,minmax(0,1fr));width:min(100%,440px);aspect-ratio:1/1;height:auto;margin:0 auto;border-radius:10px;overflow:hidden;border:3px solid #6f5138;box-shadow:0 10px 28px #00000055;touch-action:manipulation;background:#b58863}
.pzSq{display:flex;align-items:center;justify-content:center;min-width:0;min-height:0;overflow:hidden;line-height:1;cursor:pointer;user-select:none;-webkit-user-select:none;position:relative;padding:0;border:0}
.pzSq.light{background:#f0d9b5}.pzSq.dark{background:#b58863}
.pzSq.last{background:#cdd26a}.pzSq.sel{background:#829769}.pzSq.hint{background:#7fa8c9}.pzSq.wrong{background:#e07a6a}
.pzSq .coord{position:absolute;font-size:clamp(9px,2.6vw,12px);font-weight:700;line-height:1;pointer-events:none;z-index:2}
.pzSq .coordRank{left:3px;top:3px}.pzSq .coordFile{right:3px;bottom:3px}
.pzSq.light .coord{color:#b58863}.pzSq.dark .coord{color:#f0d9b5}
.pzSq.last .coord,.pzSq.sel .coord,.pzSq.hint .coord,.pzSq.wrong .coord{color:#3d3a24}
.pzPiece{position:relative;width:94%;height:94%;display:flex;align-items:center;justify-content:center;pointer-events:none}
.pzPiece img{position:relative;z-index:1;width:100%;height:100%;display:block;pointer-events:none}
.pzGlyph{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:clamp(24px,8vw,44px);line-height:1}
.pzWhite{color:#fff;text-shadow:0 1px 2px #000,0 0 3px #000}.pzBlack{color:#111;text-shadow:0 1px 1px #ffffff66}
#pzTurn{margin:10px 0 0;font-size:15px;color:var(--text);font-weight:700;display:flex;align-items:center;gap:8px}
.pzDot{width:16px;height:16px;border-radius:50%;border:2px solid #888;flex:0 0 auto}.pzDot.white{background:#fff}.pzDot.black{background:#111}
#pzInfo{margin-top:0;line-height:1.7;word-break:keep-all}#pzMsg{min-height:26px;margin:8px 0;font-weight:700;line-height:1.5}
.pzPromoBtn{width:58px;height:58px;padding:4px}.pzPromoBtn img{width:100%;height:100%;display:block}
@media(max-width:760px){.pzButtons button{flex:1 1 30%}.pzButtons .primary{flex:1 1 100%}}
#notice{white-space:pre-wrap}.stats{display:flex;gap:10px;justify-content:center;flex-wrap:wrap}.stats span{background:#ffffff10;border:1px solid var(--line);padding:7px 13px;border-radius:999px}
</style></head><body><div class="wrap">
<header><div class="piece">♞</div><h1>고수클럽 체스 친선 매칭</h1>
<p>원하는 상대 레이팅과 특수 조건을 입력하세요. AI가 특수 조건까지 확인해서 맞는 상대와 매칭해 드립니다.</p>
<div class="stats" id="stats"></div></header>

<div class="card" id="myCard" style="display:none"></div>
<div class="card" id="noticeCard" style="display:none"><h2>알림</h2><div id="notice"></div><button class="ghost" onclick="readNotis()">모두 읽음</button></div>

<section class="card"><h2>진행 중 매칭</h2><div id="activeMatches"><p>진행 중 매칭을 불러오는 중이에요…</p></div></section>

<section class="card"><h2>대기 중 퍼즐</h2>
<div class="pzWrap">
<div class="pzBoardCol"><div class="pzBoard" id="pzBoard" aria-label="체스 퍼즐 보드"></div><p class="small" id="pzTurn">퍼즐을 불러오는 중이에요…</p></div>
<div class="pzSide">
<p id="pzInfo" class="small">퍼즐을 불러오는 중이에요…</p>
<p id="pzMsg"></p>
<button class="primary" id="pzRetry" style="display:none;width:auto;padding:10px 22px;margin-top:0" onclick="loadPuzzle()">퍼즐 다시 불러오기</button>
<div id="pzPromo" style="display:none;margin:8px 0"></div>
<div class="pzButtons">
<button class="ghost" onclick="pzHint()">힌트</button>
<button class="ghost" onclick="pzShowSolution()">정답 보기</button>
<button class="ghost" onclick="pzReset()">처음부터</button>
<button class="primary" style="width:auto;padding:10px 22px;margin-top:0" onclick="loadPuzzle()">다음 퍼즐</button>
</div>
<p class="small" id="pzStats"></p>
<p class="small">퍼즐 출처: <a href="https://lichess.org/training" target="_blank" rel="noopener noreferrer" style="color:var(--accent)">Lichess 퍼즐</a> · 기물을 눌러서(또는 끌어서) 움직이세요.</p>
</div>
</div>
</section>

<div class="grid">
<section class="card"><h2>매칭 신청</h2>
<label>닉네임</label><input id="nickname" maxlength="30" placeholder="예: 현수">
<label>체스닷컴 아이디</label><div class="row"><input id="chessId" maxlength="40" placeholder="예: ouverture-e"><button class="ghost" onclick="loadRating()">레이팅 불러오기</button></div>
<div class="row"><div><label>레이팅 종류</label><select id="ratingType"><option value="rapid">래피드</option><option value="blitz">블리츠</option><option value="bullet">불릿</option><option value="classic">클래식</option></select></div>
<div><label>내 레이팅 (시간 컨트롤 기준으로 자동)</label><input id="rating" type="number" readonly placeholder="신청하면 서버가 체스닷컴에서 가져와요"></div></div>
<label>원하는 상대 레이팅 조건</label><input id="condText" maxlength="60" placeholder="예: &lt;1800 또는 1400-1800">
<label>특수 조건 종류</label><div class="tags" id="tags"></div>
<label>특수 조건 자세히</label><textarea id="specialText" rows="3" maxlength="300" placeholder="예: 시실리안 나이도프 연습 하고 싶어요"></textarea>
<div class="row"><div><label>희망 색상 (선호)</label><select id="color"><option value="any">상관없음</option><option value="white">백</option><option value="black">흑</option></select></div>
<div><label>시간 컨트롤 (같은 시간 컨트롤끼리만 매칭돼요)</label><select id="timeControl" onchange="syncRatingType()"><option>1+0</option><option>1+1</option><option>2+1</option><option>3+0</option><option>3+2</option><option>5+0</option><option>5+3</option><option>10+0</option><option selected>10+5</option><option>15+10</option><option>30+30</option></select></div></div>
<p class="small">레이팅 기준: 3분 미만 불릿 · 3분 이상 10분 미만 블리츠 · 10분 이상 래피드</p>
<label>대국 종류</label><select id="variant" onchange="toggleVariantCustom()"><option value="standard">일반 체스</option><option value="any">상관없음</option><option value="chess960">체스960</option><option value="kingofthehill">킹 오브 더 힐</option><option value="threecheck">쓰리체크</option><option value="crazyhouse">크레이지하우스</option><option value="bughouse">버그하우스 (파트너 찾기)</option><option value="atomic">아토믹</option><option value="horde">호드</option><option value="racingkings">레이싱 킹즈</option><option value="antichess">안티체스</option><option value="augmented">증강체스</option><option value="custom">직접 입력</option></select>
<input id="variantCustom" maxlength="60" placeholder="변형 이름 직접 입력" style="display:none;margin-top:8px">
<p class="small">버그하우스는 2대2라 파트너를 찾는 신청으로 표시돼요. 플랫폼마다 가능한 변형이 다를 수 있으니 매칭 후 메시지로 정해 주세요.</p>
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
<label>변형 필터</label><select id="filterVariant" onchange="renderQueue()"><option value="">전체</option><option value="standard">일반 체스</option><option value="chess960">체스960</option><option value="kingofthehill">킹 오브 더 힐</option><option value="threecheck">쓰리체크</option><option value="crazyhouse">크레이지하우스</option><option value="bughouse">버그하우스</option><option value="atomic">아토믹</option><option value="horde">호드</option><option value="racingkings">레이싱 킹즈</option><option value="antichess">안티체스</option><option value="augmented">증강체스</option></select>
<div id="queue"></div></section>
</div>
<p class="small" style="text-align:center">고수클럽 멤버 전용 친선 대국 매칭 · 신청 정보는 이 브라우저의 비밀 토큰으로 보호돼요.</p>
</div>
<script>
var state={queue:[],activeMatches:[],stats:{},me:null,match:null,opponent:null,notifications:[],messages:[],record:null};
var selectedTags={friendly:true};var targetId=null;var lastNotiCount=-1;
var TAGLIST=[["friendly","그냥 친선"],["opening","오프닝 연습"],["endgame","엔드게임"],["tournament","대회 준비"],["review","복기"]];
function el(id){return document.getElementById(id)}
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function cred(){try{return JSON.parse(localStorage.getItem("gosuCred")||"null")}catch(e){return null}}
function deviceToken(){var t=localStorage.getItem("gosuDeviceToken");if(!t){var a=new Uint8Array(24);crypto.getRandomValues(a);t=Array.from(a).map(function(b){return b.toString(16).padStart(2,"0")}).join("");localStorage.setItem("gosuDeviceToken",t)}return t}
function headers(){var c=cred();var h={"content-type":"application/json","x-device-token":deviceToken()};if(c)h["x-match-token"]=c.token;return h}
function ratingLabel(r){return typeName(r.ratingType)+" "+(r.rating?r.rating:"미레이팅")}
function syncRatingType(){var base=Number(String(el("timeControl").value).split("+")[0]);var t=base<3?"bullet":base<10?"blitz":"rapid";el("ratingType").value=t;el("rating").value="";if(el("chessId").value.trim())loadRating()}
function typeName(t){return {rapid:"래피드",blitz:"블리츠",bullet:"불릿",classic:"클래식"}[t]||t}
function tagName(t){for(var i=0;i<TAGLIST.length;i++)if(TAGLIST[i][0]===t)return TAGLIST[i][1];return t}
function renderTags(){el("tags").innerHTML=TAGLIST.map(function(t){return '<button type="button" class="tag'+(selectedTags[t[0]]?" on":"")+'" onclick="toggleTag(\\''+t[0]+'\\')">'+t[1]+"</button>"}).join("")}
function toggleVariantCustom(){el("variantCustom").style.display=el("variant").value==="custom"?"block":"none"}
function toggleTag(t){selectedTags[t]=!selectedTags[t];renderTags()}
function formData(){var mins=el("autoCancel").value;return{nickname:el("nickname").value.trim(),chessId:el("chessId").value.trim(),ratingType:el("ratingType").value,rating:Number(el("rating").value),condText:el("condText").value.trim(),specialTags:Object.keys(selectedTags).filter(function(k){return selectedTags[k]}),specialText:el("specialText").value.trim(),color:el("color").value,timeControl:el("timeControl").value,variant:el("variant").value,variantCustom:el("variantCustom").value.trim(),targetId:targetId,autoCancelAt:mins?Date.now()+Number(mins)*60000:null}}
function fillForm(f){if(!f)return;el("nickname").value=f.nickname||"";el("chessId").value=f.chessId||"";el("ratingType").value=f.ratingType||"rapid";el("rating").value=f.rating||"";el("condText").value=f.condText||"";el("specialText").value=f.specialText||"";el("color").value=f.color||"any";el("timeControl").value=/^\\d+\\+\\d+$/.test(f.timeControl||"")?f.timeControl:"10+5";var known=["standard","any","chess960","kingofthehill","threecheck","crazyhouse","bughouse","atomic","horde","racingkings","antichess","augmented"];if(f.variant&&known.indexOf(f.variant)>=0){el("variant").value=f.variant;el("variantCustom").value=""}else if(f.variant){el("variant").value="custom";el("variantCustom").value=f.variantLabel||f.variant}toggleVariantCustom();selectedTags={};(f.specialTags||["friendly"]).forEach(function(t){selectedTags[t]=true});renderTags()}
function reapply(){var f=null;try{f=JSON.parse(localStorage.getItem("gosuLastForm")||"null")}catch(e){} if(f){fillForm(f);alert("지난 조건을 불러왔어요.")}else alert("저장된 지난 조건이 없어요.")}
async function loadRating(){var id=el("chessId").value.trim();if(!id)return alert("체스닷컴 아이디를 먼저 입력해 주세요.");var r=await fetch("/api/chess/"+encodeURIComponent(id));var d=await r.json();if(!r.ok)return alert(d.error||"불러오지 못했어요.");var v=d.ratings[el("ratingType").value];if(v){el("rating").value=v;alert(typeName(el("ratingType").value)+" 레이팅 "+v+"을 불러왔어요.")}else alert("그 종류의 레이팅 기록이 없어요.")}
async function submitForm(){var f=formData();localStorage.setItem("gosuLastForm",JSON.stringify(f));var c=cred();var editing=state.me&&state.me.status==="waiting";
 var url=editing?"/api/requests/"+c.requestId:"/api/requests";var r=await fetch(url,{method:editing?"PATCH":"POST",headers:headers(),body:JSON.stringify(f)});var d=await r.json();
 if(!r.ok)return alert(d.error||"신청하지 못했어요.");if(d.requestId&&d.token)localStorage.setItem("gosuCred",JSON.stringify({requestId:d.requestId,token:d.token}));
 targetId=null;el("targetInfo").textContent="";alert((d.matched?("매칭이 성사됐어요! "+(d.reason||"")):(d.notice?("대기열에 등록됐어요. "+d.notice):"대기열에 등록됐어요."))+(d.verifyCode?"\\n확인 코드: "+d.verifyCode+" — 체스닷컴 설정 > 프로필 > 위치(Location) 칸에 이 코드를 넣고 저장해 주세요. 확인 후 지워도 돼요.":"")+(d.warning?"\\n"+d.warning:""));refresh()}
function pickTarget(id,nick){targetId=id;el("targetInfo").textContent=nick+"님을 골라 신청합니다. 신청 버튼을 눌러 주세요.";window.scrollTo({top:0,behavior:"smooth"})}
function renderQueue(){var q=el("search").value.toLowerCase();var ft=el("filterType").value;var myRating=Number(el("rating").value)||0;
 var fv=el("filterVariant").value;var list=state.queue.filter(function(r){if(ft&&r.ratingType!==ft)return false;if(fv&&r.variant!==fv&&r.variant!=="any")return false;var hay=(r.nickname+" "+r.chessId+" "+r.condText+" "+r.specialText).toLowerCase();return !q||hay.indexOf(q)>=0});
 if(el("sort").value==="rating")list.sort(function(a,b){return b.rating-a.rating});if(el("sort").value==="close")list.sort(function(a,b){return Math.abs(a.rating-myRating)-Math.abs(b.rating-myRating)});
 el("queue").innerHTML=list.length?list.map(function(r){return '<div class="item"><b>'+esc(r.nickname)+'</b> <span class="small">@'+esc(r.chessId)+'</span> '+(r.online?'<span class="online">● 접속 중</span>':'<span class="small">○ 자리 비움</span>')+'<br><span class="badge">'+ratingLabel(r)+'</span><span class="badge">상대 '+esc(r.condText||"상관없음")+'</span><span class="badge">'+esc(r.timeControl)+'</span><br><span class="small">'+esc(r.specialTags.map(tagName).join(", "))+" "+esc(r.specialText)+'</span><br><button class="ghost" style="margin-top:8px" onclick="pickTarget(\\''+r.id+'\\',\\''+esc(r.nickname)+'\\')">이 멤버와 매칭 신청</button></div>'}).join(""):'<p>지금 대기 중인 멤버가 없어요.</p>'}
function matchPlayerHtml(r){var spec=(r.specialTags||[]).map(tagName).join(", ");if(r.specialText)spec=(spec?spec+" · ":"")+r.specialText;return '<b>'+esc(r.nickname)+'</b><br><span class="badge">'+ratingLabel(r)+'</span><span class="badge">'+esc(r.variantLabel||"일반 체스")+'</span><span class="badge">'+esc(r.timeControl)+'</span>'+(spec?'<br><span class="small">'+esc(spec)+'</span>':"")}
function renderActiveMatches(){var list=state.activeMatches||[];el("activeMatches").innerHTML=list.length?list.map(function(m){return '<div class="item">'+matchPlayerHtml(m.a)+'<div style="text-align:center;font-weight:800;color:var(--accent);margin:6px 0">VS</div>'+matchPlayerHtml(m.b)+'<br><span class="small">매칭 시각 '+fmtTime(m.createdAt)+'</span></div>'}).join(""):'<p>지금 진행 중인 매칭이 없어요.</p>'}
function fmtTime(ts){return ts?new Date(ts).toLocaleString("ko-KR"):""}
function renderMine(){var card=el("myCard");if(!state.me){card.style.display="none";el("submitBtn").textContent="매칭 신청하기";return}
 card.style.display="block";var h="<h2>내 상태</h2>";
 if(state.record)h+='<p class="small">전적 '+state.record.win+"승 "+state.record.draw+"무 "+state.record.loss+"패</p>";
 if(state.match&&state.opponent){var o=state.opponent;h+='<div class="item"><b>매칭 상대: '+esc(o.nickname)+'</b> <span class="small">@'+esc(o.chessId)+"</span> "+(o.online?'<span class="online">● 접속 중</span>':"")+'<br><span class="badge">'+ratingLabel(o)+'</span><span class="badge">'+esc(o.timeControl)+'</span><p class="small">AI 확인: '+esc(state.match.reason)+"</p>";
  if(state.match.cancelAt)h+='<p class="small">매칭 취소 예약: '+fmtTime(state.match.cancelAt)+"</p>";
  h+='<button class="ghost" onclick="copyId()">상대 아이디 복사</button> <button class="ghost" onclick="scheduleMatchCancel()">30분 뒤 취소 예약</button> <button class="danger" onclick="cancelMatch()">매칭 취소</button> <button class="danger" onclick="blockOpp()">상대 차단</button>';
  h+='<div style="margin-top:14px">'+state.messages.map(function(m){return '<div class="msg'+(m.mine?" mine":"")+'">'+esc(m.text)+"</div>"}).join("")+'</div><div class="row"><input id="msgText" maxlength="500" placeholder="상대에게 메시지"><button class="ghost" onclick="sendMsg()">보내기</button></div>';
  h+='<p class="small">대국이 끝나면 결과를 기록해 주세요.</p><button class="ghost" onclick="completeMatch(\\'win\\')">승</button> <button class="ghost" onclick="completeMatch(\\'draw\\')">무</button> <button class="ghost" onclick="completeMatch(\\'loss\\')">패</button></div>'}
 else if(state.me.status==="waiting"&&!state.me.verified){h+='<div class="item"><b>체스닷컴 아이디 본인 확인이 필요해요.</b><p class="small">체스닷컴 설정 &gt; 프로필 &gt; <b>위치(Location)</b> 칸에 아래 코드를 넣고 저장한 뒤 확인 버튼을 눌러 주세요. 확인이 끝나면 위치 칸의 코드는 지워도 돼요. 아래 코드가 현재 코드예요.</p><p style="font-size:24px;font-weight:800;letter-spacing:2px">'+esc(state.me.verifyCode||"")+'</p><p class="small">남은 시간 약 '+Math.max(0,Math.ceil(((state.me.verifyExpiresAt||0)-Date.now())/60000))+'분 ('+fmtTime(state.me.verifyExpiresAt)+'까지)</p><button class="ghost" onclick="verifyChess()">위치(Location)에 넣었어요, 확인하기</button> <button class="ghost" onclick="reissueCode()">새 코드 받기</button></div>';el("submitBtn").textContent="조건 수정하기"}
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
async function verifyChess(){var c=cred();var r=await fetch("/api/requests/"+c.requestId+"/verify",{method:"POST",headers:headers(),body:"{}"});var d=await r.json();alert(d.verified?("본인 확인이 끝났어요. 위치(Location) 칸의 코드는 지워도 돼요."+(d.matched?" 매칭도 성사됐어요!":"")):(d.error||"확인하지 못했어요."));refresh()}
async function reissueCode(){var c=cred();var r=await fetch("/api/requests/"+c.requestId+"/verify-reissue",{method:"POST",headers:headers(),body:"{}"});var d=await r.json();alert(d.verified?"이미 인증됐어요.":("새 코드를 발급했어요: "+d.verifyCode));refresh()}
function readNotis(){var c=cred();if(c)apiPost("/api/notifications/read",{requestId:c.requestId})}
async function refresh(){try{var c=cred();var url="/api/state?t="+Date.now()+(c?"&requestId="+encodeURIComponent(c.requestId):"");var r=await fetch(url,{headers:headers(),cache:"no-store"});var d=await r.json();if(!r.ok)throw new Error(d.error||"상태를 불러오지 못했어요.");
 state=Object.assign({queue:[],activeMatches:[],stats:{},me:null,match:null,opponent:null,notifications:[],messages:[],record:null},d);
 if(!Array.isArray(state.queue))state.queue=[];if(!Array.isArray(state.activeMatches))state.activeMatches=[];if(!state.stats)state.stats={};
 el("stats").innerHTML="<span>대기 "+(state.stats.waiting||0)+"명</span><span>진행 중 매칭 "+(state.stats.active||0)+"</span><span>완료 "+(state.stats.completed||0)+"판</span>";
 try{renderActiveMatches()}catch(e){el("activeMatches").innerHTML="<p>진행 중 매칭을 표시하지 못했어요. 새로고침해 주세요.</p>"}
 try{renderQueue()}catch(e){}
 try{renderMine()}catch(e){}
 }catch(e){el("activeMatches").innerHTML="<p>진행 중 매칭을 불러오지 못했어요. 잠시 뒤 자동으로 다시 시도해요.</p>"}}
async function heartbeat(){var c=cred();if(c&&state.me&&(state.me.status==="waiting"||state.me.status==="matched")){try{await fetch("/api/requests/"+c.requestId+"/heartbeat",{method:"POST",headers:headers(),body:"{}"})}catch(e){}}}

var pz=null,pzBoard=[],pzTurn="w",pzStep=0,pzSel=null,pzLast=null,pzHintSq=null,pzWrongSq=null,pzDone=false,pzBusy=false,pzHintLevel=0,pzPendingPromo=null;
var PZ_GLYPH={k:"♚",q:"♛",r:"♜",b:"♝",n:"♞",p:"♟"};
var PZ_THEMES={mate:"메이트",mateIn1:"1수 메이트",mateIn2:"2수 메이트",mateIn3:"3수 메이트",mateIn4:"4수 메이트",mateIn5:"5수 메이트",fork:"포크",pin:"핀",skewer:"스큐어",discoveredAttack:"디스커버드 어택",doubleCheck:"더블 체크",sacrifice:"희생",deflection:"디플렉션",attraction:"유인",clearance:"클리어런스",interference:"인터피어런스",xRayAttack:"엑스레이",zugzwang:"추크츠방",endgame:"엔드게임",middlegame:"미들게임",opening:"오프닝",crushing:"압도",advantage:"우세",equality:"균형",short:"짧음",long:"김",veryLong:"매우 김",master:"마스터 대국",masterVsMaster:"마스터 대 마스터",superGM:"슈퍼 GM",oneMove:"한 수",quietMove:"조용한 수",defensiveMove:"수비수",attackingKing:"킹 공격",exposedKing:"노출된 킹",kingsideAttack:"킹사이드 공격",queensideAttack:"퀸사이드 공격",advancedPawn:"전진한 폰",promotion:"프로모션",underPromotion:"언더프로모션",enPassant:"앙파상",castling:"캐슬링",trappedPiece:"갇힌 기물",hangingPiece:"매달린 기물",capturingDefender:"수비자 제거",backRankMate:"백랭크 메이트",smotheredMate:"스머더드 메이트",anastasiaMate:"아나스타샤 메이트",arabianMate:"아라비안 메이트",bodenMate:"보덴 메이트",doubleBishopMate:"더블 비숍 메이트",dovetailMate:"도브테일 메이트",hookMate:"훅 메이트",killBoxMate:"킬박스 메이트",morphysMate:"모피 메이트",operaMate:"오페라 메이트",pillsburysMate:"필스버리 메이트",vukovicMate:"부코비치 메이트"};
function pzStats(){try{return JSON.parse(localStorage.getItem("gosuPuzzleStats")||"{}")}catch(e){return{}}}
function pzSaveStats(st){localStorage.setItem("gosuPuzzleStats",JSON.stringify(st));renderPzStats()}
function renderPzStats(){var st=pzStats();el("pzStats").textContent="맞힌 퍼즐 "+(st.solved||0)+"개 · 연속 정답 "+(st.streak||0)+" · 최고 연속 "+(st.best||0)}
function sqName(f,r){return "abcdefgh"[f]+(8-r)}
function sqIdx(name){return{name:name,f:"abcdefgh".indexOf(name[0]),r:8-Number(name[1])}}
function parseFen(fen){var parts=fen.split(" ");var rows=parts[0].split("/");pzBoard=[];for(var r=0;r<8;r++){var row=[];var s=rows[r]||"";for(var i=0;i<s.length;i++){var c=s[i];if(/\\d/.test(c)){for(var k=0;k<Number(c);k++)row.push(null)}else row.push(c)}while(row.length<8)row.push(null);pzBoard.push(row)}pzTurn=parts[1]==="b"?"b":"w"}
function applyUci(uci){var from=sqIdx(uci.slice(0,2)),to=sqIdx(uci.slice(2,4));var piece=pzBoard[from.r][from.f];if(!piece)return;
 if(piece.toLowerCase()==="p"&&from.f!==to.f&&!pzBoard[to.r][to.f])pzBoard[from.r][to.f]=null;
 pzBoard[to.r][to.f]=uci[4]?(piece===piece.toUpperCase()?uci[4].toUpperCase():uci[4]):piece;
 pzBoard[from.r][from.f]=null;
 if(piece.toLowerCase()==="k"&&Math.abs(to.f-from.f)===2){var rf=to.f>from.f?7:0,rt=to.f>from.f?5:3;pzBoard[from.r][rt]=pzBoard[from.r][rf];pzBoard[from.r][rf]=null}
 pzTurn=pzTurn==="w"?"b":"w";pzLast=[uci.slice(0,2),uci.slice(2,4)]}
function renderPuzzle(){var board=el("pzBoard");if(!pz){var empty="";for(var r=0;r<8;r++)for(var f=0;f<8;f++)empty+='<div class="pzSq '+(((f+r)%2===0)?"light":"dark")+'"><span></span></div>';board.innerHTML=empty;return}
 var flip=pz.solver==="b";var html="";
 for(var ri=0;ri<8;ri++)for(var fi=0;fi<8;fi++){var r=flip?7-ri:ri,f=flip?7-fi:fi;var name=sqName(f,r);var piece=pzBoard[r][f];
  var cls="pzSq "+(((f+r)%2===0)?"light":"dark");
  if(pzSel===name)cls+=" sel";else if(pzWrongSq===name)cls+=" wrong";else if(pzHintSq===name)cls+=" hint";else if(pzLast&&pzLast.indexOf(name)>=0)cls+=" last";
  var glyph=piece?PZ_GLYPH[piece.toLowerCase()]:"";var white=piece&&piece===piece.toUpperCase();var pcls=piece?(white?"pzWhite":"pzBlack"):"";
  var pieceHtml=piece?'<span class="pzPiece"><span class="pzGlyph '+pcls+'">'+glyph+'</span><img alt="" draggable="false" src="https://lichess1.org/assets/piece/cburnett/'+(white?"w":"b")+piece.toUpperCase()+'.svg" onerror="this.remove()"></span>':"";
  html+='<div class="'+cls+'" data-sq="'+name+'" aria-label="'+name+'" draggable="'+(piece?"true":"false")+'" onclick="pzClick(\\''+name+'\\')" ondragstart="pzDragStart(event,\\''+name+'\\')" ondragover="event.preventDefault()" ondrop="pzDrop(event,\\''+name+'\\')">'+(fi===0?'<span class="coord coordRank">'+(8-r)+"</span>":"")+(ri===7?'<span class="coord coordFile">'+"abcdefgh"[f]+"</span>":"")+pieceHtml+"</div>"}
 board.innerHTML=html;
 el("pzTurn").innerHTML=pzDone?"퍼즐 완료!":('<span class="pzDot '+(pz.solver==="w"?"white":"black")+'"></span>'+(pz.solver==="w"?"백":"흑")+" 차례예요. 최선의 수를 찾으세요.")}
function pzSetMsg(t){el("pzMsg").textContent=t}
var pzQueue=[],pzRefilling=false;
function pzRecent(){try{var a=JSON.parse(localStorage.getItem("gosuPuzzleRecent")||"[]");return Array.isArray(a)?a:[]}catch(e){return[]}}
function pzRemember(id){try{var a=pzRecent().filter(function(x){return x!==id});a.push(id);localStorage.setItem("gosuPuzzleRecent",JSON.stringify(a.slice(-100)))}catch(e){}}
function pzNormalize(item){var p=item&&item.puzzle?item.puzzle:item;if(!p||!p.id||!p.fen||!Array.isArray(p.solution)||!p.solution.length)return null;
 return{id:p.id,rating:p.rating||null,themes:Array.isArray(p.themes)?p.themes:[],fen:p.fen,solution:p.solution,lastMove:p.lastMove||null,url:p.url||("https://lichess.org/training/"+encodeURIComponent(p.id))}}
async function pzFetchBatch(){
 // Direct browser-to-Lichess batch fetch first (CORS is open, and the
 // user's own IP is far less likely to be rate-limited than a shared
 // server egress IP). One request returns up to 50 puzzles.
 try{var r=await fetch("https://lichess.org/api/puzzle/batch/mix?nb=50",{headers:{"accept":"application/json"},cache:"no-store"});
  if(r.ok){var d=await r.json();var list=(d.puzzles||[]).map(pzNormalize).filter(Boolean);if(list.length)return list}}catch(e){}
 var r2=await fetch("/api/puzzles?t="+Date.now(),{cache:"no-store"});var d2=await r2.json();
 if(!r2.ok)throw new Error(d2.error||"퍼즐을 불러오지 못했어요.");
 var list2=(d2.puzzles||[]).map(pzNormalize).filter(Boolean);
 if(!list2.length)throw new Error("퍼즐을 불러오지 못했어요.");
 return list2}
async function pzRefill(){if(pzRefilling)return;pzRefilling=true;
 try{var list=await pzFetchBatch();var recent=pzRecent();
  for(var i=list.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1));var t=list[i];list[i]=list[j];list[j]=t}
  var queued={};pzQueue.forEach(function(p){queued[p.id]=1});if(pz)queued[pz.id]=1;
  var fresh=list.filter(function(p){return !queued[p.id]&&recent.indexOf(p.id)<0});
  pzQueue=pzQueue.concat(fresh.length?fresh:list.filter(function(p){return !queued[p.id]}));
 }catch(e){pzRefilling=false;if(!pzQueue.length)throw e;return}
 pzRefilling=false}
async function loadPuzzle(){pzBusy=true;pzSetMsg("");el("pzInfo").textContent="퍼즐을 불러오는 중이에요…";el("pzTurn").textContent="퍼즐을 불러오는 중이에요…";el("pzRetry").style.display="none";if(!pz)renderPuzzle();
 try{if(!pzQueue.length)await pzRefill();
  var d=pzQueue.shift();
  if(!d)throw new Error("퍼즐을 불러오지 못했어요.");
  pzRemember(d.id);
  if(pzQueue.length<5)pzRefill().catch(function(){});
  pz=d;pz.solver=d.fen.split(" ")[1]==="b"?"b":"w";parseFen(d.fen);pzStep=0;pzSel=null;pzHintSq=null;pzWrongSq=null;pzDone=false;pzHintLevel=0;pzPendingPromo=null;el("pzPromo").style.display="none";
  pzLast=d.lastMove?[d.lastMove.slice(0,2),d.lastMove.slice(2,4)]:null;
  var themes=(d.themes||[]).map(function(t){return PZ_THEMES[t]||t}).join(", ");
  el("pzInfo").innerHTML="퍼즐 레이팅 <b>"+esc(d.rating||"?")+"</b>"+(themes?" · 테마: "+esc(themes):"")+' · <a href="'+esc(d.url)+'" target="_blank" rel="noopener noreferrer" style="color:var(--accent)">리체스에서 보기</a>';
  renderPuzzle();renderPzStats();
 }catch(e){pz=null;renderPuzzle();el("pzInfo").textContent="퍼즐을 불러오지 못했어요.";el("pzTurn").textContent="";pzSetMsg((e.message||"퍼즐을 불러오지 못했어요.")+" 아래 버튼으로 다시 시도해 주세요.");el("pzRetry").style.display="inline-block"}
 pzBusy=false}
function pzReset(){if(!pz)return;parseFen(pz.fen);pzStep=0;pzSel=null;pzHintSq=null;pzWrongSq=null;pzDone=false;pzHintLevel=0;pzPendingPromo=null;el("pzPromo").style.display="none";pzLast=pz.lastMove?[pz.lastMove.slice(0,2),pz.lastMove.slice(2,4)]:null;pzSetMsg("처음부터 다시 풀어 보세요.");renderPuzzle()}
function pzPieceAt(name){var s=sqIdx(name);return pzBoard[s.r][s.f]}
function pzIsMine(name){var piece=pzPieceAt(name);if(!piece)return false;return pz.solver==="w"?piece===piece.toUpperCase():piece!==piece.toUpperCase()}
function pzClick(name){if(!pz||pzDone||pzBusy||pzPendingPromo)return;
 if(pzSel&&pzSel!==name){var from=pzSel;pzSel=null;pzTryMove(from,name);return}
 pzSel=pzIsMine(name)?name:null;renderPuzzle()}
function pzDragStart(e,name){if(!pz||pzDone||pzBusy||!pzIsMine(name)){e.preventDefault();return}pzSel=name;e.dataTransfer.setData("text/plain",name)}
function pzDrop(e,name){e.preventDefault();var from=e.dataTransfer.getData("text/plain")||pzSel;pzSel=null;if(from&&from!==name)pzTryMove(from,name);else renderPuzzle()}
function pzTryMove(from,to){var expected=pz.solution[pzStep];if(!expected)return;
 var piece=pzPieceAt(from);var promoRank=pz.solver==="w"?"8":"1";
 if(piece&&piece.toLowerCase()==="p"&&to[1]===promoRank&&expected.slice(0,4)===from+to&&expected[4]){
  pzPendingPromo={from:from,to:to};var box=el("pzPromo");box.style.display="block";
  box.innerHTML="프로모션 기물을 고르세요. "+["q","r","b","n"].map(function(x){return '<button class="ghost pzPromoBtn" aria-label="'+x+'" onclick="pzPromo(\\''+x+'\\')"><img alt="" src="https://lichess1.org/assets/piece/cburnett/'+(pz.solver==="w"?"w":"b")+x.toUpperCase()+'.svg" onerror="this.remove()">'+PZ_GLYPH[x]+"</button>"}).join(" ");
  return}
 pzJudge(from+to)}
function pzPromo(x){var p=pzPendingPromo;pzPendingPromo=null;el("pzPromo").style.display="none";if(p)pzJudge(p.from+p.to+x)}
function pzJudge(uci){var expected=pz.solution[pzStep];
 if(uci!==expected){pzWrongSq=uci.slice(2,4);var st=pzStats();st.streak=0;pzSaveStats(st);pzSetMsg("아니에요. 다시 생각해 보세요.");renderPuzzle();
  setTimeout(function(){pzWrongSq=null;renderPuzzle()},900);return}
 pzHintSq=null;pzHintLevel=0;applyUci(uci);pzStep++;renderPuzzle();
 if(pzStep>=pz.solution.length){pzFinish(true);return}
 pzSetMsg("좋아요! 상대 응수를 기다리세요.");pzBusy=true;
 setTimeout(function(){applyUci(pz.solution[pzStep]);pzStep++;pzBusy=false;renderPuzzle();
  if(pzStep>=pz.solution.length)pzFinish(true);else pzSetMsg("계속하세요. 다음 최선의 수는?")},550)}
function pzFinish(counted){pzDone=true;renderPuzzle();
 if(counted){var st=pzStats();st.solved=(st.solved||0)+1;st.streak=(st.streak||0)+1;st.best=Math.max(st.best||0,st.streak);pzSaveStats(st)}
 pzSetMsg("정답이에요! 다음 퍼즐을 눌러 계속 풀 수 있어요.")}
function pzHint(){if(!pz||pzDone||pzBusy)return;var expected=pz.solution[pzStep];if(!expected)return;
 pzHintLevel++;pzHintSq=pzHintLevel===1?expected.slice(0,2):expected.slice(2,4);
 pzSetMsg(pzHintLevel===1?"힌트: 표시된 기물을 움직이세요.":"힌트: 표시된 칸으로 가세요.");renderPuzzle()}
function pzShowSolution(){if(!pz||pzDone||pzBusy)return;var st=pzStats();st.streak=0;pzSaveStats(st);pzBusy=true;pzSetMsg("정답 수순을 보여 드릴게요.");
 var iv=setInterval(function(){if(pzStep>=pz.solution.length){clearInterval(iv);pzBusy=false;pzDone=true;renderPuzzle();pzSetMsg("정답을 다 봤어요. 다음 퍼즐로 넘어가 보세요.");return}
  applyUci(pz.solution[pzStep]);pzStep++;renderPuzzle()},700)}

try{renderPuzzle()}catch(e){}try{renderTags()}catch(e){}try{reapplySilent()}catch(e){}refresh();loadPuzzle();try{renderPzStats()}catch(e){}setInterval(refresh,5000);setInterval(heartbeat,20000);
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
    return new Response(PAGE, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store, no-cache, must-revalidate, max-age=0", "pragma": "no-cache", "expires": "0" } });
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(sweep(env, true));
  },
};
