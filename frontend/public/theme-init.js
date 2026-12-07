// Applies the saved light/dark theme before the app loads, so the page doesn't flash.
// A separate file (not inline) so the site's Content-Security-Policy can stay strict.
try {
  var t = localStorage.getItem("tumalink.theme") || "system"
  var d = t === "dark" || (t === "system" && matchMedia("(prefers-color-scheme: dark)").matches)
  if (d) document.documentElement.classList.add("dark")
  document.documentElement.style.colorScheme = d ? "dark" : "light"
} catch (e) {}
