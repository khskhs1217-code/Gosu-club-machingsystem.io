// ChessLab Pages front door: static site + same-origin matching/API proxy.
// The matching Worker keeps its D1/AI bindings; visitors only see chesslab-kr.pages.dev.
const MATCHING_ORIGIN = "https://chesslab.khskhs1217.workers.dev";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/matching" || url.pathname === "/matching/") {
      const target = new URL("/", MATCHING_ORIGIN);
      target.search = url.search;
      return fetch(new Request(target, request));
    }
    if (url.pathname.startsWith("/api/")) {
      const target = new URL(url.pathname + url.search, MATCHING_ORIGIN);
      return fetch(new Request(target, request));
    }
    return env.ASSETS.fetch(request);
  },
};
