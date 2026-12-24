// Stockfish 19 lite single-threaded (stockfish.js by Nathan Rugg, GPLv3)
// 엔진 파일은 ChessLab에서 직접 제공합니다.
// 출처: https://github.com/nmrugg/stockfish.js · https://github.com/official-stockfish/Stockfish
// 라이선스: engine/STOCKFISH-LICENSE.txt (GPLv3)
(function () {
  var WASM_URL = "https://unpkg.com/stockfish@19.0.1/bin/stockfish-19-lite-single.wasm";
  var origFetch = self.fetch.bind(self);
  self.fetch = function (input, init) {
    var url = typeof input === "string" ? input : (input && input.url) || "";
    if (/\.wasm($|\?)/.test(url)) return origFetch(WASM_URL, init).catch(function(){return new Response("",{status:503});});
    return origFetch(input, init);
  };
  importScripts(new URL("stockfish-19-lite-single.js", self.location.href).href);
})();
