// Install-through-browser: Android/desktop Chrome get a one-tap Install
// button; iPhone/iPad Safari gets Share -> Add to Home Screen steps.
(function () {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(function () { /* install is optional */ });
  }
  var standalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone;
  if (standalone) return; // already installed

  var deferred = null;
  var btn = document.createElement("button");
  btn.type = "button";
  btn.id = "install-app";
  btn.textContent = "Install app";
  btn.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:9999;padding:12px 18px;" +
    "border-radius:999px;border:0;background:#78ddc3;color:#09111c;font-weight:800;" +
    "box-shadow:0 8px 24px rgba(0,0,0,.35);cursor:pointer;display:none";
  document.body.appendChild(btn);

  var isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (isIos) {
    btn.textContent = "Install app (iPhone/iPad)";
    btn.style.display = "block";
    btn.addEventListener("click", function () {
      window.alert("Install klevs FX trading App:\n\n1. Tap the Share button in Safari\n" +
        "2. Tap \"Add to Home Screen\"\n3. Tap \"Add\"\n\nThe app then opens full-screen from your home screen.");
    });
    return;
  }

  window.addEventListener("beforeinstallprompt", function (event) {
    event.preventDefault();
    deferred = event;
    btn.style.display = "block";
  });
  btn.addEventListener("click", function () {
    if (!deferred) return;
    deferred.prompt();
    deferred.userChoice.then(function () { deferred = null; btn.style.display = "none"; });
  });
  window.addEventListener("appinstalled", function () { btn.style.display = "none"; });
})();
