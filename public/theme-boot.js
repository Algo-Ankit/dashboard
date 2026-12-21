(function () {
  var preference = "device";
  try {
    var stored = window.localStorage.getItem("persai-dashboard-theme");
    if (stored === "light" || stored === "dark" || stored === "device") {
      preference = stored;
    }
  } catch {
    preference = "device";
  }
  var prefersDark;
  try {
    prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  } catch {
    prefersDark = false;
  }
  var resolved = preference === "device" ? (prefersDark ? "dark" : "light") : preference;
  var root = document.documentElement;
  root.setAttribute("data-theme", resolved);
  root.setAttribute("data-theme-preference", preference);
})();
