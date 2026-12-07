// Colvio site: language choice + click-to-load video. No cookies, no analytics.
(function () {
  var KEY = "colvio-lang";
  var html = document.documentElement;
  var lang = html.getAttribute("lang");

  // First visit on the English home page from a French browser: go to /fr/ once.
  // An explicit choice (the EN / FR link) is remembered and always wins.
  try {
    var chosen = localStorage.getItem(KEY);
    var path = location.pathname;
    if (!chosen && lang === "en" && (path === "/" || path === "/index.html") &&
        /^fr\b/i.test(navigator.language || "")) {
      location.replace("/fr/" + location.hash);
      return;
    }
  } catch (e) { /* storage blocked: stay on the page */ }

  document.addEventListener("DOMContentLoaded", function () {
    document.querySelectorAll("[data-lang]").forEach(function (a) {
      a.addEventListener("click", function () {
        try { localStorage.setItem(KEY, a.getAttribute("data-lang")); } catch (e) { /* ignore */ }
      });
    });

    // YouTube loads only when the visitor asks for it (privacy-enhanced domain).
    document.querySelectorAll(".video button[data-yt]").forEach(function (b) {
      b.addEventListener("click", function () {
        var f = document.createElement("iframe");
        f.src = "https://www.youtube-nocookie.com/embed/" + b.getAttribute("data-yt") + "?autoplay=1&rel=0" +
          (lang === "fr" ? "&hl=fr&cc_lang_pref=fr" : "");
        f.title = b.getAttribute("aria-label") || "Colvio video";
        f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
        f.allowFullscreen = true;
        b.replaceWith(f);
      });
    });

    // Module videos: the MP4 is fetched only when the visitor presses play.
    document.querySelectorAll(".video button[data-video]").forEach(function (b) {
      b.addEventListener("click", function () {
        var v = document.createElement("video");
        v.src = b.getAttribute("data-video");
        v.poster = b.querySelector("img").getAttribute("src");
        v.controls = true; v.autoplay = true; v.playsInline = true; v.preload = "auto";
        v.setAttribute("aria-label", b.getAttribute("aria-label") || "Colvio video");
        b.replaceWith(v);
        v.focus();
      });
    });
  });
})();
