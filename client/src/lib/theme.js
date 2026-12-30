const KEY = "ngobrolyuk_theme";
const MODES = ["auto", "light", "dark"];

export function getTheme() {
  const v = localStorage.getItem(KEY);
  return MODES.includes(v) ? v : "auto";
}

export function applyTheme(mode = getTheme()) {
  const prefersDark = window.matchMedia?.("(prefers-color-scheme: dark)").matches;
  const dark = mode === "dark" || (mode === "auto" && prefersDark);
  document.documentElement.classList.toggle("dark", dark);
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
  return { mode, dark };
}

export function setTheme(mode) {
  if (!MODES.includes(mode)) mode = "auto";
  localStorage.setItem(KEY, mode);
  return applyTheme(mode);
}

let listening = false;
export function initTheme() {
  applyTheme();
  if (listening) return;
  listening = true;
  window.matchMedia?.("(prefers-color-scheme: dark)").addEventListener?.("change", () => {
    if (getTheme() === "auto") applyTheme("auto");
  });
}
