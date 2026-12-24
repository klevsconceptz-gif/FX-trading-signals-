// Theme layer: Dark / Mid / Warm / Bright, persisted per device.
(function () {
  var THEMES = ["dark", "mid", "warm", "bright"];
  var saved = null;
  try { saved = localStorage.getItem("kfx-theme"); } catch (e) { /* private mode */ }
  var current = THEMES.indexOf(saved) >= 0 ? saved : "dark";
  function apply(name) {
    current = name;
    document.documentElement.setAttribute("data-theme", name);
    try { localStorage.setItem("kfx-theme", name); } catch (e) { /* ignore */ }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content",
      { dark: "#09111c", mid: "#1a2432", warm: "#17120e", bright: "#f4f6f8" }[name]);
    var buttons = document.querySelectorAll(".theme-switcher button");
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].setAttribute("aria-pressed",
        buttons[i].getAttribute("data-theme-value") === name ? "true" : "false");
    }
  }
  apply(current);
  function mount() {
    if (document.querySelector(".theme-switcher")) return;
    var wrap = document.createElement("div");
    wrap.className = "theme-switcher";
    wrap.setAttribute("role", "group");
    wrap.setAttribute("aria-label", "Theme");
    THEMES.forEach(function (name) {
      var b = document.createElement("button");
      b.type = "button";
      b.textContent = name.charAt(0).toUpperCase() + name.slice(1);
      b.setAttribute("data-theme-value", name);
      b.addEventListener("click", function () { apply(name); });
      wrap.appendChild(b);
    });
    var host = document.querySelector(".topbar") || document.querySelector("header") || document.body;
    if (host === document.body) {
      wrap.style.cssText = "position:fixed;left:16px;bottom:16px;z-index:9999";
      document.body.appendChild(wrap);
    } else {
      host.appendChild(wrap);
    }
    apply(current);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
  else mount();
})();
