(function () {
  var KEY = "ub.lastError";

  function fmt(m, s, l, c) {
    return (
      String(m || "Error") +
      (s ? " @ " + String(s).split("/").pop() : "") +
      (l ? " " + l + ":" + (c || 0) : "")
    );
  }

  /** Shoppers should never see a red debug banner on a live store. */
  function isProductionHost() {
    var h = location.hostname.toLowerCase();
    if (h === "localhost" || h === "127.0.0.1" || h === "::1") {
      return false;
    }
    try {
      if (localStorage.getItem("ub.debugErrors") === "1") {
        return false;
      }
    } catch (e) {}
    return true;
  }

  /** React often recovers from these; surfacing them panics shoppers for nothing. */
  function isIgnorableProductionError(text) {
    return (
      /Minified React error #(418|423|425)/.test(text) ||
      /Hydration failed/i.test(text) ||
      /Text content does not match/i.test(text) ||
      /did not match\. Server:/i.test(text)
    );
  }

  function remember(text) {
    try {
      sessionStorage.setItem(KEY, text + " | " + navigator.userAgent);
    } catch (e) {}
  }

  function paintBanner(text) {
    if (document.getElementById("ub-err")) return;
    var b = document.body;
    if (!b) return;

    var d = document.createElement("div");
    d.id = "ub-err";
    d.setAttribute(
      "style",
      "position:fixed;left:0;right:0;top:0;z-index:2147483647;background:#7f1d1d;color:#fff;font:13px/1.4 -apple-system,system-ui,sans-serif;padding:10px 12px;box-shadow:0 2px 8px rgba(0,0,0,.3);word-break:break-word;",
    );
    d.innerHTML =
      "<strong>App error (please screenshot):</strong><br>" +
      text.replace(/</g, "&lt;") +
      '<br><button id="ub-err-x" style="margin-top:6px;background:#fff;color:#7f1d1d;border:0;border-radius:6px;padding:4px 10px;font-weight:600;">Dismiss</button>';
    b.appendChild(d);
    var x = document.getElementById("ub-err-x");
    if (x) {
      x.onclick = function () {
        d.parentNode && d.parentNode.removeChild(d);
      };
    }
  }

  var CHUNK_RELOAD_KEY = "ub.chunkReloadAt";
  var CHUNK_RELOAD_WINDOW_MS = 15000;

  function isStaleChunk(text) {
    return (
      /ChunkLoadError/i.test(text) ||
      /Loading chunk [\d]+ failed/i.test(text) ||
      /Failed to fetch dynamically imported module/i.test(text) ||
      /MIME type \('text\/plain'\) is not executable/i.test(text)
    );
  }

  function reloadStaleChunkOnce() {
    try {
      var prev = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || 0);
      var now = Date.now();
      if (prev && now - prev < CHUNK_RELOAD_WINDOW_MS) return;
      sessionStorage.setItem(CHUNK_RELOAD_KEY, String(now));
    } catch (e) {}
    location.reload();
  }

  function report(text) {
    remember(text);
    if (isStaleChunk(text)) {
      reloadStaleChunkOnce();
    }

    if (isProductionHost()) {
      if (isIgnorableProductionError(text)) {
        return;
      }
      if (typeof console !== "undefined" && console.error) {
        console.error("[client-error]", text);
      }
      return;
    }

    function show() {
      paintBanner(text);
    }
    if (document.body) {
      show();
    } else {
      document.addEventListener("DOMContentLoaded", show);
    }
  }

  // ── On-screen diagnostics for a till nobody can open DevTools on ──────────────────────
  // Open any page with ?diag=1 (?diag=0 turns it off). A panel lists the browser, every
  // error, files and requests that failed, and animations the browser never started, so
  // a photo of the screen says what went wrong. Plain ES5: it must run where the app does
  // not.
  var DIAG_KEY = "ub.diag";
  var diagOn = false;
  try {
    var q = location.search;
    if (/[?&]diag=1\b/.test(q)) localStorage.setItem(DIAG_KEY, "1");
    if (/[?&]diag=0\b/.test(q)) localStorage.removeItem(DIAG_KEY);
    diagOn = localStorage.getItem(DIAG_KEY) === "1";
  } catch (e) {}
  var diagLines = [];
  var diagStart = Date.now();
  function diag(line) {
    if (!diagOn) return;
    diagLines.push("+" + ((Date.now() - diagStart) / 1000).toFixed(1) + "s " + line);
    if (diagLines.length > 40) diagLines.shift();
    drawDiag();
  }
  function drawDiag() {
    if (!diagOn || !document.body) return;
    var box = document.getElementById("ub-diag");
    if (!box) {
      box = document.createElement("pre");
      box.id = "ub-diag";
      box.setAttribute(
        "style",
        "position:fixed;right:6px;bottom:6px;z-index:2147483647;max-width:min(560px,96vw);max-height:60vh;overflow:auto;margin:0;padding:8px 10px;background:rgba(18,26,22,.94);color:#f4f1ea;font:11px/1.35 ui-monospace,Consolas,monospace;white-space:pre-wrap;word-break:break-word;border-radius:2px;opacity:1;animation:none;transition:none;",
      );
      document.body.appendChild(box);
    }
    var pending = "n/a";
    var invisible = "n/a";
    try {
      if (document.getAnimations) {
        var list = document.getAnimations();
        var p = 0;
        for (var i = 0; i < list.length; i++) if (list[i].pending) p++;
        pending = p + " of " + list.length;
      }
      var main = document.querySelector("main");
      if (main && window.getComputedStyle) {
        var els = main.getElementsByTagName("*");
        var n = 0;
        for (var j = 0; j < els.length && j < 6000; j++) {
          if (getComputedStyle(els[j]).opacity === "0" && els[j].offsetWidth > 20 && String(els[j].className).indexOf("flip-back") < 0) n++;
        }
        invisible = String(n);
      }
    } catch (e2) {}
    box.textContent =
      "DIAGNOSTICS (photo this; ?diag=0 to hide)\n" +
      navigator.userAgent + "\n" +
      "screen " + screen.width + "x" + screen.height + ", window " + innerWidth + "x" + innerHeight +
      ", memory " + (navigator.deviceMemory || "?") + "GB, cores " + (navigator.hardwareConcurrency || "?") + "\n" +
      "page " + location.pathname + ", " + document.readyState + ", " + Math.round((Date.now() - diagStart) / 1000) + "s since start\n" +
      "elements " + document.getElementsByTagName("*").length + ", animations waiting " + pending + ", invisible blocks " + invisible + "\n" +
      "---\n" + (diagLines.join("\n") || "(no errors yet)");
  }
  if (diagOn) {
    // Files that fail to load (scripts, styles) report on the element, not on window.
    window.addEventListener(
      "error",
      function (ev) {
        var t = ev && ev.target;
        if (t && t !== window && (t.src || t.href)) diag("FILE FAILED " + String(t.src || t.href).split("/").slice(-2).join("/"));
      },
      true,
    );
    if (window.fetch) {
      var origFetch = window.fetch;
      window.fetch = function (input, init) {
        var url = typeof input === "string" ? input : input && input.url ? input.url : String(input);
        var t0 = Date.now();
        return origFetch.apply(this, arguments).then(
          function (res) {
            var ms = Date.now() - t0;
            if (!res.ok || ms > 4000) diag((res.ok ? "SLOW " : "HTTP " + res.status + " ") + ms + "ms " + String(url).replace(location.origin, "").split("?")[0]);
            return res;
          },
          function (err) {
            diag("FETCH FAILED " + String(url).replace(location.origin, "").split("?")[0] + " " + (err && err.message));
            throw err;
          },
        );
      };
    }
    setInterval(drawDiag, 2000);
    document.addEventListener("DOMContentLoaded", function () { diag("DOMContentLoaded"); });
    window.addEventListener("load", function () { diag("load"); });
  }

  window.addEventListener(
    "error",
    function (ev) {
      if (ev && ev.message) {
        diag("ERROR " + fmt(ev.message, ev.filename, ev.lineno, ev.colno));
        report(fmt(ev.message, ev.filename, ev.lineno, ev.colno));
      }
    },
    true,
  );

  window.addEventListener("unhandledrejection", function (ev) {
    var r = ev && ev.reason;
    var m = r && r.message ? r.message : r ? String(r) : "unhandledrejection";
    diag("PROMISE " + m);
    report("Promise: " + m);
  });
})();
