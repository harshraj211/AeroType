// AeroType Core Typing Engine and Application Controller

// Global elements
const bodyEl = document.body;
const logoBtn = document.getElementById("logo-btn");
const tabButtons = document.querySelectorAll(".tab-btn");
const viewSections = document.querySelectorAll(".view-section");
const themeDots = document.querySelectorAll(".theme-dot");
const toastEl = document.getElementById("toast-notification");

// Global State
let currentTheme = "default";
let singlePlayerEngine = null;
let practiceWordsQueue = null;
let lastMistakePracticeWords = [];
let lastSingleSettings = null;
const THEME_CLASSES = ["theme-light", "theme-terminal", "theme-slate", "theme-dracula", "theme-nord", "theme-rose"];
const UI_SETTING_CLASSES = [
  "setting-live-wpm-off",
  "setting-wpm-small",
  "setting-wpm-large",
  "setting-text-compact",
  "setting-text-large",
  "setting-smooth-caret-off",
  "setting-caret-block",
  "setting-caret-underline",
  "setting-definitions-off",
  "setting-result-graph-off",
  "setting-focus-mode",
  "setting-reduced-motion"
];
const DEFAULT_UI_SETTINGS = {
  liveWpm: true,
  wpmSize: "medium",
  textSize: "normal",
  caretStyle: "bar",
  smoothCaret: true,
  capsWarning: true,
  sound: true,
  definitions: true,
  resultGraph: true,
  focusMode: false,
  reducedMotion: false
};
const PRESET_THEME_VALUES = {
  default: { bg: "#050505", surface: "#101010", textMain: "#f5f5f5", textSub: "#777777", accent: "#ffffff", error: "#ff9aa2", caret: "#ffffff" },
  light: { bg: "#f4f1e8", surface: "#ebe6d8", textMain: "#111111", textSub: "#766f63", accent: "#111111", error: "#c74452", caret: "#111111" },
  terminal: { bg: "#07110c", surface: "#0d1f16", textMain: "#d9ffe8", textSub: "#6d967c", accent: "#8fffc1", error: "#ff9aa2", caret: "#8fffc1" },
  slate: { bg: "#0c111d", surface: "#111827", textMain: "#f8fafc", textSub: "#94a3b8", accent: "#dbeafe", error: "#fca5a5", caret: "#dbeafe" },
  dracula: { bg: "#1f1d2e", surface: "#282638", textMain: "#f8f8f2", textSub: "#9c98b3", accent: "#ff79c6", error: "#ff9580", caret: "#ff79c6" },
  nord: { bg: "#242933", surface: "#2e3440", textMain: "#eceff4", textSub: "#9aa6bd", accent: "#88c0d0", error: "#bf616a", caret: "#88c0d0" },
  rose: { bg: "#fff7f5", surface: "#f4e7e4", textMain: "#211715", textSub: "#7d6863", accent: "#a33d52", error: "#c74452", caret: "#a33d52" }
};
const THEME_OPTIONS = [
  { id: "default", label: "black", color: "#050505" },
  { id: "light", label: "light", color: "#f4f1e8" },
  { id: "terminal", label: "terminal", color: "#0d1f16" },
  { id: "slate", label: "slate", color: "#111827" },
  { id: "dracula", label: "dracula", color: "#ff79c6" },
  { id: "nord", label: "nord", color: "#88c0d0" },
  { id: "rose", label: "rose", color: "#a33d52" }
];
const CODE_PACK_VALUES = ["code-c", "code-csharp", "code-java", "code-python", "code-js", "code-ts", "code-sql"];
const LANGUAGE_PACK_VALUES = ["lang-hinglish", "lang-spanish", "lang-french", "lang-german"];
const THEME_VARIABLE_MAP = {
  bg: "--bg",
  surface: "--surface",
  textMain: "--text-main",
  textSub: "--text-sub",
  accent: "--accent",
  error: "--error",
  caret: "--caret"
};
const DAILY_CHALLENGE_TEMPLATES = [
  { mode: "words", limit: 50, difficulty: "medium", pack: "standard", punctuation: false, numbers: false, caps: false, label: "English Sprint" },
  { mode: "words", limit: 40, difficulty: "hard", pack: "common", punctuation: true, numbers: false, caps: false, label: "Common Precision" },
  { mode: "quote", limit: "medium", difficulty: "medium", pack: "standard", quoteCategory: "tech", label: "Tech Quote" },
  { mode: "words", limit: 45, difficulty: "medium", pack: "lang-spanish", punctuation: false, numbers: false, caps: false, label: "Spanish Flow" },
  { mode: "words", limit: 42, difficulty: "medium", pack: "code-js", punctuation: true, numbers: true, caps: true, label: "Code Circuit" },
  { mode: "words", limit: 48, difficulty: "medium", pack: "lang-hinglish", punctuation: false, numbers: false, caps: false, label: "Hinglish Dash" }
];
const GHOST_ENABLED_KEY = "aerotype-ghost-enabled";
const CUSTOM_TEXT_SAMPLES = [
  {
    label: "article",
    text: "Clear writing comes from clear thinking. When a team can explain an idea simply, it can usually build it reliably too."
  },
  {
    label: "formal",
    text: "Please review the attached proposal and share any concerns before Friday so we can finalize the implementation timeline with the broader team."
  },
  {
    label: "code",
    text: "function renderLeaderboard(rows) {\n  return rows.map((row, index) => `${index + 1}. ${row.name} - ${row.wpm} wpm`);\n}"
  }
];
let uiSettings = loadUiSettings();
let customThemes = loadCustomThemes();
let commandSelectionIndex = 0;
let lastChartState = null;
let lastResultContext = { gameType: "single", rank: null };
let audioContext = null;
let deferredInstallPrompt = null;
let dailyChallengeState = null;
let currentReplayStats = null;
let currentGhostRun = null;
let currentSingleProgress = 0;
let replayPreviewTimer = null;

// Initialize App
document.addEventListener("DOMContentLoaded", () => {
  initThemes();
  initNavigation();
  initSettingsPanel();
  initCommandPalette();
  initSinglePlayer();
  initDailyChallenge();
  initPwaSupport();
});

// Toast System
function showToast(message, duration = 3000) {
  toastEl.textContent = message;
  toastEl.classList.add("show");
  setTimeout(() => {
    toastEl.classList.remove("show");
  }, duration);
}

function loadCustomThemes() {
  try {
    const saved = JSON.parse(localStorage.getItem("aerotype-custom-themes") || "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

function saveCustomThemes() {
  localStorage.setItem("aerotype-custom-themes", JSON.stringify(customThemes));
}

function getThemeOptionList() {
  const customOptions = customThemes.map((theme) => ({
    id: theme.id,
    label: theme.name,
    color: theme.palette?.accent || theme.palette?.bg || "#ffffff",
    custom: true
  }));
  return [...THEME_OPTIONS, ...customOptions];
}

function getThemePalette(themeId) {
  if (PRESET_THEME_VALUES[themeId]) {
    return { ...PRESET_THEME_VALUES[themeId] };
  }
  const customTheme = customThemes.find((theme) => theme.id === themeId);
  return customTheme ? { ...customTheme.palette } : { ...PRESET_THEME_VALUES.default };
}

function deriveThemeExtensions(palette) {
  return {
    surfaceHover: mixColors(palette.surface, palette.textMain, 0.12),
    accentGlow: hexToRgba(palette.accent, 0.16),
    border: hexToRgba(palette.textMain, 0.14)
  };
}

function mixColors(a, b, ratio = 0.5) {
  const colorA = hexToRgb(a);
  const colorB = hexToRgb(b);
  const mix = (start, end) => Math.round(start + (end - start) * ratio);
  return rgbToHex(mix(colorA.r, colorB.r), mix(colorA.g, colorB.g), mix(colorA.b, colorB.b));
}

function hexToRgb(hex) {
  const normalized = String(hex || "#000000").replace("#", "");
  const safe = normalized.length === 3
    ? normalized.split("").map((char) => char + char).join("")
    : normalized.padStart(6, "0").slice(0, 6);
  return {
    r: parseInt(safe.slice(0, 2), 16),
    g: parseInt(safe.slice(2, 4), 16),
    b: parseInt(safe.slice(4, 6), 16)
  };
}

function rgbToHex(r, g, b) {
  return `#${[r, g, b].map((value) => value.toString(16).padStart(2, "0")).join("")}`;
}

function hexToRgba(hex, alpha) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function getThemeEditorValues() {
  return {
    bg: document.getElementById("theme-color-bg")?.value || PRESET_THEME_VALUES.default.bg,
    surface: document.getElementById("theme-color-surface")?.value || PRESET_THEME_VALUES.default.surface,
    textMain: document.getElementById("theme-color-text-main")?.value || PRESET_THEME_VALUES.default.textMain,
    textSub: document.getElementById("theme-color-text-sub")?.value || PRESET_THEME_VALUES.default.textSub,
    accent: document.getElementById("theme-color-accent")?.value || PRESET_THEME_VALUES.default.accent,
    error: document.getElementById("theme-color-error")?.value || PRESET_THEME_VALUES.default.error,
    caret: document.getElementById("theme-color-caret")?.value || PRESET_THEME_VALUES.default.caret
  };
}

function setThemeEditorValues(palette) {
  if (!palette) return;
  document.getElementById("theme-color-bg").value = palette.bg;
  document.getElementById("theme-color-surface").value = palette.surface;
  document.getElementById("theme-color-text-main").value = palette.textMain;
  document.getElementById("theme-color-text-sub").value = palette.textSub;
  document.getElementById("theme-color-accent").value = palette.accent;
  document.getElementById("theme-color-error").value = palette.error;
  document.getElementById("theme-color-caret").value = palette.caret;
}

function initPwaSupport() {
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    });
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    updateInstallStatus("Install prompt ready. You can add AeroType to your device.");
  });

  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    updateInstallStatus("AeroType installed. Offline typing is now available after caching.");
    showToast("AeroType installed.");
  });

  window.addEventListener("online", () => updateInstallStatus("Online. Multiplayer and daily leaderboard are available."));
  window.addEventListener("offline", () => updateInstallStatus("Offline. Single-player, custom text, ghosts, and saved themes still work."));

  if (window.matchMedia?.("(display-mode: standalone)")?.matches) {
    updateInstallStatus("AeroType is installed. Offline single-player is available after caching completes.");
  } else if (navigator.onLine) {
    updateInstallStatus("Online. Install AeroType for quick offline single-player access.");
  } else {
    updateInstallStatus("Offline. Single-player, custom text, ghosts, and saved themes still work.");
  }
}

function updateInstallStatus(message) {
  const installStatus = document.getElementById("install-status-text");
  if (installStatus && message) {
    installStatus.textContent = message;
  }
}

function getAudioContext() {
  if (typeof window.AudioContext !== "function" && typeof window.webkitAudioContext !== "function") {
    return null;
  }

  if (!audioContext) {
    const Context = window.AudioContext || window.webkitAudioContext;
    audioContext = new Context();
  }

  if (audioContext.state === "suspended") {
    audioContext.resume().catch(() => {});
  }

  return audioContext;
}

function playTone(frequency, duration = 0.08, type = "sine", gainValue = 0.03, delay = 0) {
  if (!uiSettings.sound) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const startAt = ctx.currentTime + delay;
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();

  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, startAt);
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(gainValue, startAt + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

  oscillator.connect(gain);
  gain.connect(ctx.destination);
  oscillator.start(startAt);
  oscillator.stop(startAt + duration + 0.02);
}

function playUiSound(type) {
  if (!uiSettings.sound) return;

  switch (type) {
    case "start":
      playTone(440, 0.07, "triangle", 0.03);
      playTone(660, 0.09, "triangle", 0.025, 0.05);
      break;
    case "mistake":
      playTone(180, 0.06, "sawtooth", 0.018);
      break;
    case "countdown":
      playTone(520, 0.05, "square", 0.02);
      break;
    case "finish":
      playTone(660, 0.08, "triangle", 0.03);
      playTone(880, 0.12, "triangle", 0.028, 0.07);
      break;
    case "personal-best":
      playTone(740, 0.07, "triangle", 0.03);
      playTone(988, 0.1, "triangle", 0.03, 0.06);
      playTone(1318, 0.14, "triangle", 0.03, 0.13);
      break;
    case "match":
      playTone(560, 0.08, "triangle", 0.025);
      playTone(780, 0.12, "triangle", 0.025, 0.07);
      break;
    case "join":
      playTone(620, 0.08, "triangle", 0.024);
      break;
    default:
      break;
  }
}

function setMobileTypingMode(active) {
  const isMobileViewport = window.innerWidth <= 768;
  bodyEl.classList.toggle("mobile-typing-mode", Boolean(active && isMobileViewport));
}

function loadUiSettings() {
  try {
    return {
      ...DEFAULT_UI_SETTINGS,
      ...JSON.parse(localStorage.getItem("aerotype-ui-settings") || "{}")
    };
  } catch {
    return { ...DEFAULT_UI_SETTINGS };
  }
}

function saveUiSettings() {
  localStorage.setItem("aerotype-ui-settings", JSON.stringify(uiSettings));
}

function applyUiSettings() {
  bodyEl.classList.remove(...UI_SETTING_CLASSES);

  if (!uiSettings.liveWpm) bodyEl.classList.add("setting-live-wpm-off");
  if (uiSettings.wpmSize === "small") bodyEl.classList.add("setting-wpm-small");
  if (uiSettings.wpmSize === "large") bodyEl.classList.add("setting-wpm-large");
  if (uiSettings.textSize === "compact") bodyEl.classList.add("setting-text-compact");
  if (uiSettings.textSize === "large") bodyEl.classList.add("setting-text-large");
  if (!uiSettings.smoothCaret) bodyEl.classList.add("setting-smooth-caret-off");
  if (uiSettings.caretStyle === "block") bodyEl.classList.add("setting-caret-block");
  if (uiSettings.caretStyle === "underline") bodyEl.classList.add("setting-caret-underline");
  if (!uiSettings.definitions) bodyEl.classList.add("setting-definitions-off");
  if (!uiSettings.resultGraph) bodyEl.classList.add("setting-result-graph-off");
  if (uiSettings.focusMode) bodyEl.classList.add("setting-focus-mode");
  if (uiSettings.reducedMotion) bodyEl.classList.add("setting-reduced-motion");

  syncSettingsInputs();
}

function initSettingsPanel() {
  renderThemeSwatches();
  renderCustomThemeSwatches();

  const settingsBtn = document.getElementById("settings-btn");
  const closeBtn = document.getElementById("settings-close-btn");
  const modal = document.getElementById("settings-modal");
  if (settingsBtn) settingsBtn.addEventListener("click", () => openSettingsModal());
  if (closeBtn) closeBtn.addEventListener("click", () => modal.style.display = "none");

  bindSettingsCheckbox("setting-live-wpm", "liveWpm");
  bindSettingsCheckbox("setting-smooth-caret", "smoothCaret");
  bindSettingsCheckbox("setting-caps-warning", "capsWarning");
  bindSettingsCheckbox("setting-sound", "sound");
  bindSettingsCheckbox("setting-definitions", "definitions");
  bindSettingsCheckbox("setting-result-graph", "resultGraph");
  bindSettingsCheckbox("setting-focus-mode", "focusMode");
  bindSettingsCheckbox("setting-reduced-motion", "reducedMotion");

  document.querySelectorAll("[data-setting-group]").forEach(group => {
    group.querySelectorAll("[data-setting-value]").forEach(button => {
      button.addEventListener("click", () => {
        uiSettings[group.dataset.settingGroup] = button.dataset.settingValue;
        saveUiSettings();
        applyUiSettings();
      });
    });
  });

  document.getElementById("settings-save-defaults")?.addEventListener("click", () => {
    saveCurrentSingleDefaults();
    showToast("Current test setup saved.");
  });

  document.getElementById("settings-reset-btn")?.addEventListener("click", () => {
    uiSettings = { ...DEFAULT_UI_SETTINGS };
    saveUiSettings();
    applyUiSettings();
    showToast("Settings reset.");
  });

  document.getElementById("btn-theme-save")?.addEventListener("click", () => {
    const name = document.getElementById("custom-theme-name")?.value.trim();
    if (!name) {
      showToast("Give the theme a name first.");
      return;
    }

    const id = `custom-${Date.now().toString(36)}`;
    customThemes.push({
      id,
      name: name.slice(0, 18),
      palette: getThemeEditorValues()
    });
    saveCustomThemes();
    renderCustomThemeSwatches();
    setTheme(id);
    showToast("Custom theme saved.");
  });

  document.getElementById("btn-theme-reset-editor")?.addEventListener("click", () => {
    setThemeEditorValues(getThemePalette(currentTheme));
    showToast("Theme editor synced to current theme.");
  });

  document.getElementById("btn-install-app")?.addEventListener("click", async () => {
    if (!deferredInstallPrompt) {
      updateInstallStatus("Install prompt is not available yet. Visit once over HTTPS or localhost and try again.");
      return;
    }

    deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice.catch(() => null);
    if (choice?.outcome === "accepted") {
      updateInstallStatus("Install accepted. Finishing setup...");
    } else {
      updateInstallStatus("Install dismissed. You can try again later.");
    }
    deferredInstallPrompt = null;
  });

  applyUiSettings();
}

function openSettingsModal() {
  syncSettingsInputs();
  document.getElementById("settings-modal").style.display = "flex";
}

function bindSettingsCheckbox(id, key) {
  const input = document.getElementById(id);
  if (!input) return;

  input.addEventListener("change", () => {
    uiSettings[key] = input.checked;
    saveUiSettings();
    applyUiSettings();
  });
}

function syncSettingsInputs() {
  const checkboxMap = {
    "setting-live-wpm": "liveWpm",
    "setting-smooth-caret": "smoothCaret",
    "setting-caps-warning": "capsWarning",
    "setting-sound": "sound",
    "setting-definitions": "definitions",
    "setting-result-graph": "resultGraph",
    "setting-focus-mode": "focusMode",
    "setting-reduced-motion": "reducedMotion"
  };

  Object.entries(checkboxMap).forEach(([id, key]) => {
    const input = document.getElementById(id);
    if (input) input.checked = Boolean(uiSettings[key]);
  });

  document.querySelectorAll("[data-setting-group]").forEach(group => {
    const settingKey = group.dataset.settingGroup;
    group.querySelectorAll("[data-setting-value]").forEach(button => {
      button.classList.toggle("active", uiSettings[settingKey] === button.dataset.settingValue);
    });
  });

  setThemeEditorValues(getThemePalette(currentTheme));
}

function renderThemeSwatches() {
  const container = document.getElementById("settings-theme-swatches");
  if (!container) return;

  container.innerHTML = "";
  THEME_OPTIONS.forEach(theme => {
    const button = document.createElement("button");
    button.className = "settings-swatch";
    button.type = "button";
    button.dataset.theme = theme.id;
    button.innerHTML = `<span class="settings-swatch-dot" style="background:${theme.color}"></span><span>${theme.label}</span>`;
    button.addEventListener("click", () => setTheme(theme.id));
    container.appendChild(button);
  });
  syncThemeSwatchSelection();
}

function renderCustomThemeSwatches() {
  const container = document.getElementById("custom-theme-swatches");
  if (!container) return;

  container.innerHTML = "";
  if (customThemes.length === 0) {
    container.innerHTML = `<div class="settings-helper-text">Saved custom themes will appear here.</div>`;
    return;
  }

  customThemes.forEach(theme => {
    const button = document.createElement("button");
    button.className = "settings-swatch";
    button.type = "button";
    button.dataset.theme = theme.id;
    button.innerHTML = `<span class="settings-swatch-dot" style="background:${theme.palette.accent}"></span><span>${theme.name}</span>`;
    button.addEventListener("click", () => setTheme(theme.id));

    const deleteBtn = document.createElement("button");
    deleteBtn.className = "settings-swatch-delete";
    deleteBtn.type = "button";
    deleteBtn.textContent = "x";
    deleteBtn.setAttribute("aria-label", `Delete ${theme.name}`);
    deleteBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      customThemes = customThemes.filter((item) => item.id !== theme.id);
      saveCustomThemes();
      if (currentTheme === theme.id) {
        setTheme("default");
      }
      renderCustomThemeSwatches();
      syncThemeSwatchSelection();
    });

    button.appendChild(deleteBtn);
    container.appendChild(button);
  });
  syncThemeSwatchSelection();
}

function syncThemeSwatchSelection() {
  document.querySelectorAll(".settings-swatch").forEach(button => {
    button.classList.toggle("active", button.dataset.theme === currentTheme);
  });
}

// Theme Management
function initThemes() {
  const savedTheme = localStorage.getItem("aerotype-theme") || "default";
  setTheme(savedTheme);

  themeDots.forEach(dot => {
    dot.addEventListener("click", () => {
      const theme = dot.getAttribute("data-theme");
      setTheme(theme);
    });
  });
}

function setTheme(themeName) {
  // Remove existing themes
  bodyEl.classList.remove(...THEME_CLASSES);
  themeDots.forEach(d => d.classList.remove("active"));
  Object.values(THEME_VARIABLE_MAP).forEach(cssVar => bodyEl.style.removeProperty(cssVar));
  bodyEl.style.removeProperty("--surface-hover");
  bodyEl.style.removeProperty("--accent-glow");
  bodyEl.style.removeProperty("--border");

  const isPresetTheme = THEME_OPTIONS.some(theme => theme.id === themeName);
  const customTheme = customThemes.find(theme => theme.id === themeName);
  if (!isPresetTheme && !customTheme) {
    themeName = "default";
  }

  if (customTheme) {
    const palette = customTheme.palette;
    const extensions = deriveThemeExtensions(palette);
    Object.entries(THEME_VARIABLE_MAP).forEach(([key, cssVar]) => {
      bodyEl.style.setProperty(cssVar, palette[key]);
    });
    bodyEl.style.setProperty("--surface-hover", extensions.surfaceHover);
    bodyEl.style.setProperty("--accent-glow", extensions.accentGlow);
    bodyEl.style.setProperty("--border", extensions.border);
  } else if (themeName !== "default") {
    bodyEl.classList.add(`theme-${themeName}`);
  }

  // Set active dot
  const activeDot = Array.from(themeDots).find(d => d.getAttribute("data-theme") === themeName);
  if (activeDot) activeDot.classList.add("active");
  syncThemeSwatchSelection();

  currentTheme = themeName;
  localStorage.setItem("aerotype-theme", themeName);
  if (document.getElementById("custom-theme-name")) {
    document.getElementById("custom-theme-name").value = customTheme?.name || "";
  }
  setThemeEditorValues(getThemePalette(themeName));
}

// Navigation Tabs
function initNavigation() {
  tabButtons.forEach(btn => {
    btn.addEventListener("click", () => {
      const targetId = btn.getAttribute("data-target");
      switchTab(targetId);
    });
  });

  logoBtn.addEventListener("click", () => {
    switchTab("view-single");
  });
}

function switchTab(targetViewId) {
  // Update active tab buttons
  tabButtons.forEach(b => {
    if (b.getAttribute("data-target") === targetViewId) {
      b.classList.add("active");
    } else {
      b.classList.remove("active");
    }
  });

  // Toggle sections
  viewSections.forEach(section => {
    if (section.id === targetViewId) {
      section.classList.add("active");
    } else {
      section.classList.remove("active");
    }
  });

  // Stop single-player test if active and nav away
  if (targetViewId !== "view-single" && singlePlayerEngine) {
    singlePlayerEngine.pause();
  } else if (targetViewId === "view-single" && singlePlayerEngine) {
    singlePlayerEngine.focus();
  }

  // Trigger custom events or setups for other views
  if (targetViewId === "view-friend") {
    // If in multiplayer.js, it handles lobby init
    if (window.initFriendLobby) window.initFriendLobby();
  } else if (targetViewId === "view-random") {
    if (window.initRandomMatchmaker) window.initRandomMatchmaker();
  }
}

function initCommandPalette() {
  const palette = document.getElementById("command-palette");
  const input = document.getElementById("command-input");
  const list = document.getElementById("command-list");
  if (!palette || !input || !list) return;

  window.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      openCommandPalette();
      return;
    }

    if (e.key === "Escape" && palette.style.display === "flex") {
      e.preventDefault();
      closeCommandPalette();
    }
  });

  input.addEventListener("input", () => renderCommandList(input.value));
  input.addEventListener("keydown", (e) => {
    const items = Array.from(document.querySelectorAll(".command-item"));
    if (e.key === "ArrowDown") {
      e.preventDefault();
      commandSelectionIndex = Math.min(items.length - 1, commandSelectionIndex + 1);
      updateCommandSelection();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      commandSelectionIndex = Math.max(0, commandSelectionIndex - 1);
      updateCommandSelection();
    } else if (e.key === "Enter" && items[commandSelectionIndex]) {
      e.preventDefault();
      items[commandSelectionIndex].click();
    }
  });
}

function getCommands() {
  return [
    { label: "Restart test", action: () => resetSinglePlayerTest() },
    { label: "Open settings", action: () => openSettingsModal() },
    { label: "Mode: time", action: () => document.getElementById("mode-time")?.click() },
    { label: "Mode: words", action: () => document.getElementById("mode-words")?.click() },
    { label: "Mode: quote", action: () => document.getElementById("mode-quote")?.click() },
    { label: "Mode: custom text", action: () => document.getElementById("mode-custom")?.click() },
    { label: "Mode: daily challenge", action: () => document.getElementById("mode-daily")?.click() },
    { label: "Difficulty: easy", action: () => document.getElementById("diff-easy")?.click() },
    { label: "Difficulty: medium", action: () => document.getElementById("diff-medium")?.click() },
    { label: "Difficulty: hard", action: () => document.getElementById("diff-hard")?.click() },
    { label: "Toggle punctuation", action: () => toggleConfigOption("#punc-toggle") },
    { label: "Toggle numbers", action: () => toggleConfigOption("#numbers-toggle") },
    { label: "Toggle caps", action: () => toggleConfigOption("#caps-toggle") },
    ...THEME_OPTIONS.map(theme => ({ label: `Theme: ${theme.label}`, action: () => setTheme(theme.id) }))
  ];
}

function openCommandPalette() {
  const palette = document.getElementById("command-palette");
  const input = document.getElementById("command-input");
  palette.style.display = "flex";
  input.value = "";
  commandSelectionIndex = 0;
  renderCommandList("");
  setTimeout(() => input.focus(), 0);
}

function closeCommandPalette() {
  document.getElementById("command-palette").style.display = "none";
}

function renderCommandList(filter) {
  const list = document.getElementById("command-list");
  const query = filter.trim().toLowerCase();
  const commands = getCommands().filter(command => command.label.toLowerCase().includes(query)).slice(0, 12);
  commandSelectionIndex = 0;
  list.innerHTML = "";

  commands.forEach((command, index) => {
    const item = document.createElement("button");
    item.className = `command-item ${index === 0 ? "active" : ""}`;
    item.type = "button";
    item.textContent = command.label;
    item.addEventListener("click", () => {
      closeCommandPalette();
      command.action();
    });
    list.appendChild(item);
  });
}

function updateCommandSelection() {
  document.querySelectorAll(".command-item").forEach((item, index) => {
    item.classList.toggle("active", index === commandSelectionIndex);
  });
}

function getChallengeDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function hashString(value) {
  let hash = 2166136261;
  for (const char of String(value)) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed) {
  return function rng() {
    let t = seed += 0x6D2B79F5;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickDeterministic(items, rng) {
  return items[Math.floor(rng() * items.length)];
}

function matchesQuoteLength(count, length) {
  if (length === "short") return count <= 10;
  if (length === "long") return count >= 20;
  return count > 10 && count < 20;
}

function decorateDeterministicWord(word, difficulty, usePunctuation, options, rng, index) {
  let result = String(word);
  const isCodeLike = isCodePack(options.pack) || options.pack === "symbols";

  if (!isCodeLike && options.caps) {
    if (rng() > 0.75) {
      result = result.toUpperCase();
    } else if (rng() > 0.55) {
      result = result.charAt(0).toUpperCase() + result.slice(1);
    }
  }

  if (!isCodeLike && options.numbers && rng() > 0.72) {
    result += String((index % 9) + 1);
  }

  if (!isCodeLike && usePunctuation && rng() > 0.7) {
    const punctuationSet = difficulty === "hard"
      ? [",", ".", ";", ":", "!", "?", ")", "("]
      : [",", ".", "!", "?"];
    const selected = pickDeterministic(punctuationSet, rng);
    result = selected === "(" ? `(${result})` : `${result}${selected}`;
  }

  return result;
}

function getDeterministicWords(count, difficulty, usePunctuation, options = {}, seedKey = "default") {
  const rng = mulberry32(hashString(`words:${seedKey}:${difficulty}:${options.pack || "standard"}`));
  const sourcePack = window.WORD_PACKS?.[options.pack] || window.WORDS_BANK || [];
  const filteredPool = sourcePack.filter((entry) => {
    const length = String(entry.word || "").length;
    if (difficulty === "easy") return length <= 8;
    if (difficulty === "hard") return length >= 4;
    return true;
  });
  const pool = filteredPool.length >= Math.min(count, 30) ? filteredPool : sourcePack;
  if (!pool.length) return [];

  const entries = [];
  let lastWord = "";
  for (let index = 0; index < count; index++) {
    let baseEntry = pickDeterministic(pool, rng);
    let safety = 0;
    while (baseEntry.word === lastWord && safety < 8) {
      baseEntry = pickDeterministic(pool, rng);
      safety++;
    }
    lastWord = baseEntry.word;
    entries.push({
      word: decorateDeterministicWord(baseEntry.word, difficulty, usePunctuation, options, rng, index),
      definition: baseEntry.definition || "Daily challenge word."
    });
  }
  return entries;
}

function getDeterministicQuote(length, category, seedKey) {
  const rng = mulberry32(hashString(`quote:${seedKey}:${length}:${category}`));
  const categoryPool = window.QUOTE_LIBRARY?.[category] || window.QUOTE_LIBRARY?.all || [];
  let filtered = categoryPool.filter((entry) => matchesQuoteLength(String(entry.word || "").split(/\s+/).filter(Boolean).length, length));
  if (!filtered.length) filtered = window.QUOTE_LIBRARY?.all || [];
  if (!filtered.length) return [];
  return [pickDeterministic(filtered, rng)];
}

function buildDailyChallenge(dateKey = getChallengeDateKey()) {
  const seed = hashString(`daily:${dateKey}`);
  const template = DAILY_CHALLENGE_TEMPLATES[seed % DAILY_CHALLENGE_TEMPLATES.length];
  let words = [];
  let limit = template.limit;

  if (template.mode === "quote") {
    words = getDeterministicQuote(template.limit, template.quoteCategory || "all", dateKey);
    limit = words.length;
  } else {
    words = getDeterministicWords(template.limit, template.difficulty, Boolean(template.punctuation), {
      numbers: Boolean(template.numbers),
      caps: Boolean(template.caps),
      pack: template.pack
    }, dateKey);
  }

  return {
    key: dateKey,
    label: template.label,
    ...template,
    words,
    limit
  };
}

function loadDailyProgressStore() {
  try {
    return JSON.parse(localStorage.getItem("aerotype-daily-progress") || "{}");
  } catch {
    return {};
  }
}

function saveDailyProgressStore(store) {
  localStorage.setItem("aerotype-daily-progress", JSON.stringify(store));
}

function getDailyStreak(store = loadDailyProgressStore()) {
  const completedDates = Object.keys(store).filter((key) => store[key]?.completed).sort();
  if (!completedDates.length) return 0;

  let streak = 0;
  let cursor = new Date();
  cursor.setHours(0, 0, 0, 0);

  while (true) {
    const key = getChallengeDateKey(cursor);
    if (!store[key]?.completed) break;
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }

  return streak;
}

function markDailyChallengeComplete(challengeKey, stats) {
  const store = loadDailyProgressStore();
  const previous = store[challengeKey] || {};
  store[challengeKey] = {
    completed: true,
    attempts: (previous.attempts || 0) + 1,
    bestWpm: Math.max(previous.bestWpm || 0, stats.wpm || 0),
    bestAccuracy: Math.max(previous.bestAccuracy || 0, stats.accuracy || 0),
    updatedAt: new Date().toISOString()
  };
  saveDailyProgressStore(store);
  return store[challengeKey];
}

function getLocalDailyBest(challengeKey) {
  const store = loadDailyProgressStore();
  return store[challengeKey] || null;
}

async function fetchDailyChallengeLeaderboard(force = false) {
  if (!dailyChallengeState) return;
  if (!navigator.onLine) {
    renderDailyLeaderboard([]);
    return;
  }

  try {
    const response = await fetch(`/api/daily-challenge?key=${encodeURIComponent(dailyChallengeState.key)}${force ? `&t=${Date.now()}` : ""}`);
    if (!response.ok) throw new Error("daily");
    const payload = await response.json();
    renderDailyLeaderboard(payload.entries || []);
  } catch {
    renderDailyLeaderboard([]);
  }
}

function renderDailyLeaderboard(entries) {
  const board = document.getElementById("daily-board-list");
  if (!board) return;

  board.innerHTML = "";
  if (!entries.length) {
    const empty = document.createElement("div");
    empty.className = "challenge-board-empty";
    empty.textContent = "No shared scores yet for today.";
    board.appendChild(empty);
    return;
  }

  entries.slice(0, 8).forEach((entry, index) => {
    const row = document.createElement("div");
    row.className = "challenge-board-row";
    const rank = document.createElement("span");
    rank.textContent = `#${index + 1}`;

    const name = document.createElement("span");
    const strong = document.createElement("strong");
    strong.textContent = entry.name || "Player";
    name.appendChild(strong);

    const wpm = document.createElement("span");
    wpm.textContent = `${entry.wpm} wpm`;

    const accuracy = document.createElement("span");
    accuracy.textContent = `${entry.accuracy}%`;

    row.append(rank, name, wpm, accuracy);
    board.appendChild(row);
  });
}

function refreshDailyChallengePanel() {
  if (!dailyChallengeState) return;

  const streak = getDailyStreak();
  const localBest = getLocalDailyBest(dailyChallengeState.key);
  const meta = document.getElementById("daily-challenge-meta");
  const streakValue = document.getElementById("daily-streak-value");
  const streakNote = document.getElementById("daily-streak-note");
  const summaryValue = document.getElementById("daily-summary-value");
  const summaryNote = document.getElementById("daily-summary-note");
  const bestValue = document.getElementById("daily-best-value");
  const bestNote = document.getElementById("daily-best-note");

  if (meta) meta.textContent = `${dailyChallengeState.key} - ${dailyChallengeState.label}`;
  if (streakValue) streakValue.textContent = String(streak);
  if (streakNote) streakNote.textContent = streak > 0 ? `${streak} day streak` : "Finish today to start a streak";
  if (summaryValue) summaryValue.textContent = `${dailyChallengeState.mode} / ${dailyChallengeState.mode === "quote" ? dailyChallengeState.words.length : dailyChallengeState.limit}`;
  if (summaryNote) {
    summaryNote.textContent = `${dailyChallengeState.pack || "standard"} ${dailyChallengeState.difficulty || "medium"}${dailyChallengeState.quoteCategory ? ` / ${dailyChallengeState.quoteCategory}` : ""}`;
  }
  if (bestValue) bestValue.textContent = localBest?.bestWpm ? String(localBest.bestWpm) : "--";
  if (bestNote) bestNote.textContent = localBest?.completed ? `Attempts: ${localBest.attempts || 1}` : "No local finish yet";
}

function initDailyChallenge() {
  dailyChallengeState = buildDailyChallenge();
  refreshDailyChallengePanel();
  fetchDailyChallengeLeaderboard();

  document.getElementById("btn-daily-start")?.addEventListener("click", () => {
    document.getElementById("mode-daily")?.click();
  });

  document.getElementById("btn-daily-refresh")?.addEventListener("click", () => {
    dailyChallengeState = buildDailyChallenge();
    refreshDailyChallengePanel();
    fetchDailyChallengeLeaderboard(true);
  });
}

async function submitDailyChallengeResult(stats) {
  if (!dailyChallengeState) return;
  const progress = markDailyChallengeComplete(dailyChallengeState.key, stats);
  refreshDailyChallengePanel();
  if (!navigator.onLine) return progress;

  try {
    await fetch("/api/daily-challenge/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        key: dailyChallengeState.key,
        name: localStorage.getItem("aerotype-username") || "Player",
        wpm: stats.wpm || 0,
        accuracy: stats.accuracy || 0,
        rawWpm: stats.rawWpm || stats.wpm || 0,
        pack: stats.settings?.pack || "standard",
        mode: stats.settings?.sourceMode || "words"
      })
    });
    fetchDailyChallengeLeaderboard(true);
  } catch {
    // Local progress is already stored.
  }
  return progress;
}

function getReplayStorageKey(settings) {
  return `aerotype-ghost:${getPersonalBestKey(settings) || "default"}`;
}

function saveGhostRun(stats) {
  if (!stats?.settings || !Array.isArray(stats.replaySamples) || stats.replaySamples.length === 0) return null;
  const key = getReplayStorageKey(stats.settings);
  const previous = JSON.parse(localStorage.getItem(key) || "null");
  const isBetter = !previous || stats.wpm > previous.wpm || (stats.wpm === previous.wpm && stats.accuracy > previous.accuracy);

  if (isBetter) {
    localStorage.setItem(key, JSON.stringify({
      wpm: stats.wpm,
      accuracy: stats.accuracy,
      replaySamples: stats.replaySamples,
      settings: stats.settings,
      savedAt: new Date().toISOString()
    }));
  }

  return isBetter;
}

function getGhostRun(settings) {
  if (!settings) return null;
  try {
    return JSON.parse(localStorage.getItem(getReplayStorageKey(settings)) || "null");
  } catch {
    return null;
  }
}

function setGhostEnabled(enabled) {
  localStorage.setItem(GHOST_ENABLED_KEY, enabled ? "on" : "off");
}

function isGhostEnabled() {
  return localStorage.getItem(GHOST_ENABLED_KEY) === "on";
}

function updateSingleGhostLane(progress = 0, elapsedMs = 0) {
  const lane = document.getElementById("single-ghost-lane");
  const ghostProgressEl = document.getElementById("single-ghost-progress");
  const liveProgressEl = document.getElementById("single-live-progress");
  const labelEl = document.getElementById("single-ghost-label");
  const metaEl = document.getElementById("single-ghost-meta");
  if (!lane || !ghostProgressEl || !liveProgressEl || !labelEl || !metaEl) return;

  if (!currentGhostRun || !isGhostEnabled()) {
    lane.style.display = "none";
    return;
  }

  lane.style.display = "block";
  const ghostProgress = getGhostProgressAt(currentGhostRun, elapsedMs);
  liveProgressEl.style.width = `${Math.max(0, Math.min(100, progress))}%`;
  ghostProgressEl.style.width = `${ghostProgress}%`;
  labelEl.textContent = `Ghost ${currentGhostRun.wpm} wpm`;
  metaEl.textContent = `You ${Math.round(progress)}% / Ghost ${Math.round(ghostProgress)}%`;
}

function getGhostProgressAt(ghostRun, elapsedMs) {
  const samples = ghostRun?.replaySamples || [];
  if (!samples.length) return 0;
  if (elapsedMs <= 0) return samples[0].progress || 0;

  let previous = samples[0];
  for (const sample of samples) {
    if (sample.ms >= elapsedMs) {
      if (sample.ms === previous.ms) return sample.progress || 0;
      const ratio = (elapsedMs - previous.ms) / Math.max(1, sample.ms - previous.ms);
      return previous.progress + ((sample.progress - previous.progress) * ratio);
    }
    previous = sample;
  }
  return previous.progress || 0;
}

function prepareSingleGhostLane(settings) {
  currentGhostRun = isGhostEnabled() ? getGhostRun(settings) : null;
  currentSingleProgress = 0;
  updateSingleGhostLane(0, 0);
}

function renderReplayPanel(stats, gameType) {
  const panel = document.getElementById("results-replay-panel");
  const scrubber = document.getElementById("replay-scrubber");
  const meta = document.getElementById("replay-sample-meta");
  const replayBtn = document.getElementById("btn-results-replay");
  const ghostBtn = document.getElementById("btn-results-ghost");
  if (!panel || !scrubber || !meta || !replayBtn || !ghostBtn) return;

  currentReplayStats = stats;
  const hasReplay = Array.isArray(stats?.replaySamples) && stats.replaySamples.length > 1;
  panel.style.display = hasReplay ? "flex" : "none";
  ghostBtn.style.display = gameType === "single" && hasReplay ? "inline-flex" : "none";
  if (replayPreviewTimer) {
    clearInterval(replayPreviewTimer);
    replayPreviewTimer = null;
  }
  if (!hasReplay) {
    scrubber.oninput = null;
    replayBtn.onclick = null;
    ghostBtn.onclick = null;
    return;
  }

  scrubber.min = "0";
  scrubber.max = String(stats.replaySamples.length - 1);
  scrubber.value = scrubber.max;
  renderReplaySample(Number(scrubber.value));

  scrubber.oninput = () => renderReplaySample(Number(scrubber.value));
  replayBtn.onclick = () => playReplayPreview();
  ghostBtn.onclick = () => {
    setGhostEnabled(true);
    saveGhostRun(stats);
    switchTab("view-single");
    resetSinglePlayerTest();
  };
}

function renderReplaySample(index) {
  if (!currentReplayStats?.replaySamples?.length) return;
  const sample = currentReplayStats.replaySamples[Math.max(0, Math.min(index, currentReplayStats.replaySamples.length - 1))];
  const meta = document.getElementById("replay-sample-meta");
  if (!sample || !meta) return;
  meta.textContent = `${(sample.ms / 1000).toFixed(1)}s - ${sample.wpm} wpm - ${sample.accuracy}% accuracy - ${sample.progress}% progress`;
}

function playReplayPreview() {
  if (!currentReplayStats?.replaySamples?.length) return;
  const scrubber = document.getElementById("replay-scrubber");
  if (!scrubber) return;

  if (replayPreviewTimer) {
    clearInterval(replayPreviewTimer);
    replayPreviewTimer = null;
  }

  let index = 0;
  scrubber.value = "0";
  renderReplaySample(0);

  replayPreviewTimer = setInterval(() => {
    index++;
    if (index >= currentReplayStats.replaySamples.length) {
      clearInterval(replayPreviewTimer);
      replayPreviewTimer = null;
      return;
    }
    scrubber.value = String(index);
    renderReplaySample(index);
  }, 120);
}

// ----------------------------------------------------
// TYPING TEST ENGINE CLASS
// ----------------------------------------------------
class TypingEngine {
  constructor(config) {
    this.container = document.getElementById(config.containerId);
    this.caret = document.getElementById(config.caretId);
    this.input = document.getElementById(config.inputId);
    this.focusOverlay = document.getElementById(config.focusOverlayId);
    this.timerEl = document.getElementById(config.timerId);
    this.wpmEl = document.getElementById(config.wpmId);
    this.accEl = document.getElementById(config.accId);
    this.wpmFlasher = document.getElementById(config.wpmFlasherId);
    this.capsWarning = this.createCapsWarning();
    this.capsWarningVisible = false;
    
    this.tooltip = {
      container: document.getElementById(config.tooltipContainerId),
      word: document.getElementById(config.tooltipWordId),
      text: document.getElementById(config.tooltipTextId)
    };

    this.onProgress = config.onProgress || null; // Callback for multiplayer sync
    this.onComplete = config.onComplete || null;

    // Internal states
    this.words = [];
    this.timeLimit = 30;
    this.mode = 'time'; // 'time' or 'words'
    this.timeLeft = 30;
    this.timerInterval = null;
    this.wpmInterval = null;
    
    // Typing state
    this.currentWordIdx = 0;
    this.currentLetterIdx = 0;
    this.isStarted = false;
    this.isFinished = false;
    this.isPaused = false;
    this.startTime = null;
    this.pauseStartedAt = null;
    this.pausedDuration = 0;
    this.wordsTypedList = []; // Array of {word, definition, correct}
    this.wpmSamples = [];
    this.replaySamples = [];

    // Stats
    this.correctChars = 0;
    this.incorrectChars = 0;
    this.extraChars = 0;
    this.totalTypedChars = 0;
    this.errorsCount = 0;
    this.missedChars = 0;

    this.setupListeners();
  }

  setupListeners() {
    // Focus capture
    this.container.addEventListener("click", () => this.focus());
    this.focusOverlay.addEventListener("click", () => this.focus());

    this.input.addEventListener("focus", () => {
      this.focusOverlay.classList.remove("visible");
      this.caret.classList.remove("blinking");
      setMobileTypingMode(true);
    });

    this.input.addEventListener("blur", () => {
      if (!this.isFinished) {
        this.focusOverlay.classList.add("visible");
        this.caret.classList.add("blinking");
      }
      setMobileTypingMode(false);
    });

    // Main Keyboard Input handling
    this.input.addEventListener("input", (e) => this.handleInput(e));
    this.input.addEventListener("keydown", (e) => this.handleKeyDown(e));
    this.input.addEventListener("keyup", (e) => this.updateCapsLockWarning(e));
    this.input.addEventListener("blur", () => this.hideCapsLockWarning());
  }

  createCapsWarning() {
    const arena = this.input.closest(".arena-wrapper");
    const warning = document.createElement("div");
    warning.className = "caps-warning";
    warning.textContent = "Caps Lock is on";
    if (arena) {
      arena.appendChild(warning);
    }
    return warning;
  }

  updateCapsLockWarning(e) {
    if (!uiSettings.capsWarning) {
      this.hideCapsLockWarning();
      return;
    }
    if (!e || typeof e.getModifierState !== "function" || !this.capsWarning) return;
    const isCapsLockOn = e.getModifierState("CapsLock");
    this.capsWarning.classList.toggle("visible", isCapsLockOn);
    this.capsWarningVisible = isCapsLockOn;
  }

  hideCapsLockWarning() {
    if (!this.capsWarning) return;
    this.capsWarning.classList.remove("visible");
    this.capsWarningVisible = false;
  }

  focus() {
    if (!this.isFinished) {
      this.input.focus();
      if (this.isPaused) {
        this.resume();
      }
    }
  }

  pause() {
    if (this.isFinished) return;
    if (this.isStarted && !this.isPaused) {
      this.isPaused = true;
      this.pauseStartedAt = Date.now();
      this.stopTimer();
    }
    this.input.blur();
    this.focusOverlay.classList.add("visible");
  }

  resume() {
    if (!this.isStarted || this.isFinished || !this.isPaused) return;
    this.pausedDuration += Date.now() - this.pauseStartedAt;
    this.pauseStartedAt = null;
    this.isPaused = false;
    this.focusOverlay.classList.remove("visible");
    this.startTimerLoops();
  }

  init(wordsData, limit = 30, mode = 'time', difficulty = 'medium') {
    this.words = wordsData;
    this.timeLimit = limit;
    this.mode = mode;
    this.difficulty = difficulty;
    
    // Reset state
    this.currentWordIdx = 0;
    this.currentLetterIdx = 0;
    this.isStarted = false;
    this.isFinished = false;
    this.isPaused = false;
    this.startTime = null;
    this.pauseStartedAt = null;
    this.pausedDuration = 0;
    this.wordsTypedList = [];
    this.wpmSamples = [];
    this.replaySamples = [];
    this.timeLeft = mode === 'time' ? limit : 0;
    
    this.correctChars = 0;
    this.incorrectChars = 0;
    this.extraChars = 0;
    this.totalTypedChars = 0;
    this.errorsCount = 0;
    this.missedChars = 0;

    this.stopTimer();
    this.input.value = "";
    this.input.disabled = false;

    // Render HTML
    this.renderWords();
    this.updateHUD();
    this.updateCaret();
    this.updateTooltip();

    this.focusOverlay.classList.remove("visible");
    this.focus();
  }

  renderWords() {
    this.container.innerHTML = "";
    const typingBox = this.container.parentElement;
    if (typingBox && this.caret.parentElement !== typingBox) {
      typingBox.insertBefore(this.caret, this.container);
    }

    this.words.forEach((wObj, wIdx) => {
      const wordSpan = document.createElement("div");
      wordSpan.className = "word";
      wordSpan.dataset.index = wIdx;
      wordSpan.dataset.word = wObj.word;
      wordSpan.dataset.def = wObj.definition;

      wObj.word.split("").forEach((char) => {
        const letterSpan = document.createElement("span");
        letterSpan.className = "letter";
        letterSpan.textContent = char;
        wordSpan.appendChild(letterSpan);
      });

      this.container.appendChild(wordSpan);
    });

    this.container.style.transform = "translateY(0px)";
    this.syncActiveWord();
  }

  getWordElement(index) {
    return this.container.querySelector(`.word[data-index="${index}"]`);
  }

  syncActiveWord() {
    this.container.querySelectorAll(".word").forEach((wordEl, index) => {
      wordEl.classList.toggle("active", index === this.currentWordIdx);
    });
  }

  handleKeyDown(e) {
    if (this.isFinished) return;
    this.updateCapsLockWarning(e);

    const key = e.key;

    // Handle space to skip/jump to next word
    if (key === " ") {
      e.preventDefault();
      // Enforce strict correctness in Hard mode
      if (this.difficulty === "hard") {
        const currentWordEl = this.getWordElement(this.currentWordIdx);
        if (currentWordEl) {
          const targetWord = currentWordEl.dataset.word;
          const typedWord = this.input.value;
          if (typedWord !== targetWord) {
            currentWordEl.classList.add("error-word");
            showToast("You must correct all typos in Hard mode!");
            return;
          }
        }
      }
      this.moveToNextWord();
    }

    // Handle Backspace
    if (key === "Backspace") {
      e.preventDefault();
      this.handleBackspace();
    }
  }

  handleInput(e) {
    if (this.isFinished) return;

    if (!this.isStarted) {
      this.startTest();
    }

    const value = this.input.value;
    const currentWordEl = this.getWordElement(this.currentWordIdx);
    if (!currentWordEl) return;

    const targetWord = currentWordEl.dataset.word;
    const typedChar = value.slice(-1);
    
    // Total typed letters count
    this.totalTypedChars++;

    if (value.length <= targetWord.length) {
      // Typing within the length of the target word
      const letterSpan = currentWordEl.children[value.length - 1];
      const targetChar = targetWord[value.length - 1];

      if (typedChar === targetChar) {
        letterSpan.classList.add("correct");
        letterSpan.classList.remove("incorrect");
        this.correctChars++;
      } else {
        letterSpan.classList.add("incorrect");
        letterSpan.classList.remove("correct");
        this.incorrectChars++;
        this.errorsCount++;
        playUiSound("mistake");
      }
      this.currentLetterIdx = value.length;
    } else {
      // Extra characters typed beyond length
      const extraSpan = document.createElement("span");
      extraSpan.className = "letter extra incorrect";
      extraSpan.textContent = typedChar;
      currentWordEl.appendChild(extraSpan);
      this.extraChars++;
      this.errorsCount++;
      playUiSound("mistake");
      this.currentLetterIdx = value.length;
    }

    this.updateCaret();
    this.calculateLiveStats();
    
    // Auto-complete in words mode if last word complete
    if (this.mode !== 'time' && this.currentWordIdx === this.words.length - 1) {
      const activeWordVal = this.input.value;
      if (activeWordVal === targetWord) {
        this.finishTest();
      }
    }
  }

  handleBackspace() {
    const value = this.input.value;
    const currentWordEl = this.getWordElement(this.currentWordIdx);
    if (!currentWordEl || value.length === 0) {
      // Can we backspace into the previous word?
      // Yes, if not at the first word and previous word was incorrect
      if (this.currentWordIdx > 0) {
        const prevWordEl = this.getWordElement(this.currentWordIdx - 1);
        if (prevWordEl.classList.contains("error-word") || Array.from(prevWordEl.children).some(c => c.classList.contains("incorrect"))) {
          this.currentWordIdx--;
          const prevWordVal = prevWordEl.dataset.word;
          
          // Reconstruct inputs to allow editing
          // We set input field to reconstructed value (either full correct letters typed, or arbitrary characters)
          let reconstructedVal = "";
          // Build string from actual rendered text elements
          Array.from(prevWordEl.children).forEach(span => {
            reconstructedVal += span.textContent;
          });
          
          this.input.value = reconstructedVal;
          this.currentLetterIdx = reconstructedVal.length;
          
          // Remove error marking on word wrapper
          prevWordEl.classList.remove("error-word");
          
          this.syncActiveWord();
          this.updateTooltip();
          this.scrollIntoView();
          this.updateCaret();
        }
      }
      return;
    }

    // Standard backspace inside active word
    const lastCharIdx = value.length - 1;
    const letterSpan = currentWordEl.children[lastCharIdx];

    if (letterSpan.classList.contains("extra")) {
      currentWordEl.removeChild(letterSpan);
      this.extraChars = Math.max(0, this.extraChars - 1);
    } else {
      if (letterSpan.classList.contains("correct")) {
        this.correctChars = Math.max(0, this.correctChars - 1);
      } else {
        this.incorrectChars = Math.max(0, this.incorrectChars - 1);
      }
      letterSpan.classList.remove("correct", "incorrect");
    }

    this.input.value = value.slice(0, -1);
    this.currentLetterIdx = this.input.value.length;
    this.updateCaret();
    this.calculateLiveStats();
  }

  moveToNextWord() {
    const currentWordEl = this.getWordElement(this.currentWordIdx);
    if (!currentWordEl) return;

    const targetWord = currentWordEl.dataset.word;
    const typedWord = this.input.value;

    // Check if word was correct
    const isWordCorrect = typedWord === targetWord;
    
    // Save typed word for dictionary review
    this.wordsTypedList.push({
      word: targetWord,
      definition: currentWordEl.dataset.def,
      typed: typedWord,
      correct: isWordCorrect
    });

    if (!isWordCorrect) {
      currentWordEl.classList.add("error-word");
      // Mark untyped letters as incorrect
      for (let i = typedWord.length; i < targetWord.length; i++) {
        currentWordEl.children[i].classList.add("incorrect");
        this.errorsCount++;
        this.missedChars++;
      }
    }

    // Check if test is completed
    if (this.currentWordIdx + 1 >= this.words.length) {
      this.finishTest();
      return;
    }

    // Move next
    this.currentWordIdx++;
    this.currentLetterIdx = 0;
    this.input.value = "";
    
    this.syncActiveWord();
    this.updateTooltip();
    this.scrollIntoView();
    this.updateCaret();
    this.updateHUD();
    this.calculateLiveStats();
  }

  scrollIntoView() {
    const firstWordEl = this.getWordElement(0);
    const activeWordEl = this.getWordElement(this.currentWordIdx);
    if (!firstWordEl || !activeWordEl) return;

    const baseOffset = firstWordEl.offsetTop;
    const activeOffset = activeWordEl.offsetTop;
    const lineHeight = parseFloat(getComputedStyle(this.container).lineHeight) || 40;
    const activeLineOffset = activeOffset - baseOffset;

    if (activeLineOffset >= lineHeight * 2) {
      this.container.style.transform = `translateY(-${activeLineOffset - lineHeight}px)`;
    } else {
      this.container.style.transform = "translateY(0px)";
    }
  }

  updateCaret() {
    const currentWordEl = this.getWordElement(this.currentWordIdx);
    if (!currentWordEl) return;

    const typingBox = this.container.parentElement;
    if (!typingBox) return;

    const boxRect = typingBox.getBoundingClientRect();
    const activeLetterEl = currentWordEl.children[this.currentLetterIdx];

    if (activeLetterEl) {
      const letterRect = activeLetterEl.getBoundingClientRect();
      const leftVal = letterRect.left - boxRect.left;
      const topVal = letterRect.top - boxRect.top;
      this.caret.style.left = `${leftVal}px`;
      this.caret.style.top = `${topVal + 6}px`;
    } else {
      // Position at the end of the word
      const lastLetterEl = currentWordEl.children[currentWordEl.children.length - 1];
      if (lastLetterEl) {
        const lastRect = lastLetterEl.getBoundingClientRect();
        const leftVal = lastRect.right - boxRect.left;
        const topVal = lastRect.top - boxRect.top;
        this.caret.style.left = `${leftVal}px`;
        this.caret.style.top = `${topVal + 6}px`;
      }
    }
  }

  updateTooltip() {
    const currentWordEl = this.getWordElement(this.currentWordIdx);
    if (!currentWordEl) return;

    const word = currentWordEl.dataset.word;
    const def = currentWordEl.dataset.def;

    if (this.tooltip.container) {
      this.tooltip.word.textContent = word;
      this.tooltip.text.textContent = def;
    }
  }

  startTest() {
    this.isStarted = true;
    this.startTime = Date.now();
    this.pausedDuration = 0;
    this.isPaused = false;
    playUiSound("start");
    this.captureReplaySample(0, 100, 0, true);

    if (this.mode === 'time') {
      this.timeLeft = this.timeLimit;
    } else {
      // Words mode timer counts upwards
      this.timeLeft = 0;
    }

    this.startTimerLoops();
  }

  startTimerLoops() {
    this.stopTimer();

    if (this.mode === 'time') {
      this.timerInterval = setInterval(() => {
        this.timeLeft--;
        this.updateHUD();

        if (this.timeLeft <= 0) {
          this.finishTest();
        }
      }, 1000);
    } else {
      this.timerInterval = setInterval(() => {
        this.timeLeft++;
        this.updateHUD();
      }, 1000);
    }

    this.wpmInterval = setInterval(() => {
      this.calculateLiveStats();
    }, 500);
  }

  getElapsedMs() {
    if (!this.startTime) return 0;
    const activePause = this.isPaused && this.pauseStartedAt ? Date.now() - this.pauseStartedAt : 0;
    return Math.max(0, Date.now() - this.startTime - this.pausedDuration - activePause);
  }

  getElapsedMinutes() {
    return this.getElapsedMs() / 1000 / 60;
  }

  stopTimer() {
    if (this.timerInterval) clearInterval(this.timerInterval);
    if (this.wpmInterval) clearInterval(this.wpmInterval);
    this.timerInterval = null;
    this.wpmInterval = null;
  }

  getProgressSnapshot() {
    let totalTestChars = 0;
    this.words.forEach(word => {
      totalTestChars += word.word.length + 1;
    });
    if (totalTestChars === 0) totalTestChars = 1;

    let typedCharsCount = 0;
    for (let index = 0; index < this.currentWordIdx; index++) {
      typedCharsCount += this.words[index].word.length + 1;
    }
    typedCharsCount += this.currentLetterIdx;

    return {
      totalTestChars,
      typedCharsCount,
      progressPct: Math.min(100, Math.round((typedCharsCount / totalTestChars) * 100))
    };
  }

  captureReplaySample(wpm, accuracy, rawWpm = wpm, force = false) {
    if (!this.startTime) return;

    const { progressPct } = this.getProgressSnapshot();
    const sample = {
      ms: Math.max(0, Math.round(this.getElapsedMs())),
      wpm: Math.round(wpm || 0),
      rawWpm: Math.round(rawWpm || wpm || 0),
      accuracy: Math.round(accuracy || 100),
      progress: progressPct
    };
    const previous = this.replaySamples[this.replaySamples.length - 1];
    if (!force && previous) {
      const tooSoon = sample.ms - previous.ms < 180;
      const unchanged = previous.progress === sample.progress && previous.wpm === sample.wpm;
      if (tooSoon && unchanged) return;
    }
    this.replaySamples.push(sample);
  }

  calculateLiveStats() {
    if (!this.startTime) return { wpm: 0, accuracy: 100 };

    const elapsed = this.getElapsedMinutes();
    if (elapsed <= 0) return { wpm: 0, accuracy: 100 };

    // Standard formula: WPM = (correct chars / 5) / time elapsed in minutes
    const rawWpm = Math.round((this.correctChars / 5) / elapsed);
    const wpm = Math.max(0, rawWpm);
    
    // Accuracy
    const totalTyped = this.correctChars + this.errorsCount;
    const accuracy = totalTyped > 0 ? Math.round((this.correctChars / totalTyped) * 100) : 100;

    this.wpmEl.textContent = wpm;
    this.accEl.textContent = `${accuracy}%`;

    if (this.wpmFlasher) {
      this.wpmFlasher.textContent = wpm;
    }

    if (!this.isPaused && wpm > 0) {
      this.wpmSamples.push(wpm);
    }

    this.captureReplaySample(wpm, accuracy, wpm);

    // Invoke progress callback (for multiplayer tracking)
    if (this.onProgress) {
      const { progressPct } = this.getProgressSnapshot();
      this.onProgress(progressPct, wpm);
    }

    return { wpm, accuracy, rawWpm: wpm };
  }

  updateHUD() {
    if (this.mode === 'time') {
      this.timerEl.textContent = this.timeLeft;
      this.timerEl.nextElementSibling.textContent = "Time Left";
    } else {
      // Words mode shows progress e.g. 5/25
      this.timerEl.textContent = `${this.currentWordIdx}/${this.timeLimit}`;
      this.timerEl.nextElementSibling.textContent = this.mode === "quote"
        ? "Quote"
        : this.mode === "custom"
          ? "Custom"
          : this.mode === "practice"
            ? "Practice"
            : "Words";
    }
  }

  finishTest() {
    if (this.isFinished) return;
    this.isFinished = true;
    this.input.disabled = true;
    this.stopTimer();
    setMobileTypingMode(false);
    const liveStats = this.calculateLiveStats();
    this.captureReplaySample(liveStats.wpm || 0, liveStats.accuracy || 100, liveStats.rawWpm || liveStats.wpm || 0, true);
    
    // Add final word details if test ended prematurely or on last space
    if (this.wordsTypedList.length < this.currentWordIdx + 1 && this.currentWordIdx < this.words.length) {
      const currentWordEl = this.getWordElement(this.currentWordIdx);
      if (currentWordEl) {
        const targetWord = currentWordEl.dataset.word;
        const typedWord = this.input.value;
        this.wordsTypedList.push({
          word: targetWord,
          definition: currentWordEl.dataset.def,
          typed: typedWord,
          correct: typedWord === targetWord
        });
      }
    }

    const stats = this.buildFinalStats();
    this.wpmEl.textContent = stats.wpm;
    this.accEl.textContent = `${stats.accuracy}%`;
    if (this.wpmFlasher) {
      this.wpmFlasher.textContent = stats.wpm;
    }
    playUiSound("finish");

    // Trigger complete callback
    if (this.onComplete) {
      this.onComplete(stats);
    }
  }

  buildFinalStats() {
    const elapsedMinutes = Math.max(this.getElapsedMinutes(), 1 / 60);
    const elapsedSeconds = Math.max(0, Math.round(this.getElapsedMs() / 1000));
    const chars = { correct: 0, incorrect: 0, extra: 0, missed: 0 };
    const wordsReviewed = this.wordsTypedList.map(item => {
      const comparison = this.compareWords(item.word, item.typed || "");
      chars.correct += comparison.correct;
      chars.incorrect += comparison.incorrect;
      chars.extra += comparison.extra;
      chars.missed += comparison.missed;

      return {
        ...item,
        correct: (item.typed || "") === item.word,
        chars: comparison
      };
    });

    const mistakes = wordsReviewed.filter(item => !item.correct);
    const totalTyped = chars.correct + chars.incorrect + chars.extra;
    const scoredChars = chars.correct + chars.incorrect + chars.extra + chars.missed;
    const finalCumulativeWpm = Math.max(0, Math.round((chars.correct / 5) / elapsedMinutes));
    const rawWpm = Math.max(0, Math.round((totalTyped / 5) / elapsedMinutes));
    const stableSamples = prepareChartSamples(this.wpmSamples, finalCumulativeWpm);
    const wpm = stableSamples.length > 0
      ? Math.max(0, Math.round(stableSamples.reduce((sum, sample) => sum + sample, 0) / stableSamples.length))
      : finalCumulativeWpm;
    const accuracy = scoredChars > 0 ? Math.round((chars.correct / scoredChars) * 100) : 100;

    return {
      wpm,
      finalWpm: finalCumulativeWpm,
      rawWpm,
      accuracy,
      consistency: this.calculateConsistency(),
      mistakes: mistakes.length,
      chars,
      time: elapsedSeconds,
      wpmSamples: [...this.wpmSamples],
      replaySamples: [...this.replaySamples],
      wordsReviewed,
      mistakeWords: mistakes
    };
  }

  compareWords(target, typed) {
    const result = { correct: 0, incorrect: 0, extra: 0, missed: 0 };
    const maxComparable = Math.min(target.length, typed.length);

    for (let i = 0; i < maxComparable; i++) {
      if (typed[i] === target[i]) {
        result.correct++;
      } else {
        result.incorrect++;
      }
    }

    if (typed.length > target.length) {
      result.extra = typed.length - target.length;
    }

    if (target.length > typed.length) {
      result.missed = target.length - typed.length;
    }

    return result;
  }

  calculateConsistency() {
    const samples = this.wpmSamples.filter(sample => sample > 0);
    if (samples.length < 2) return 100;

    const mean = samples.reduce((sum, sample) => sum + sample, 0) / samples.length;
    if (mean <= 0) return 100;

    const variance = samples.reduce((sum, sample) => sum + Math.pow(sample - mean, 2), 0) / samples.length;
    const standardDeviation = Math.sqrt(variance);
    return Math.max(0, Math.min(100, Math.round((1 - standardDeviation / mean) * 100)));
  }
}

// ----------------------------------------------------
// SINGLE PLAYER MODE CONTROLLER
// ----------------------------------------------------
function initSinglePlayer() {
  singlePlayerEngine = new TypingEngine({
    containerId: "words-container-single",
    caretId: "caret-single",
    inputId: "typing-input-single",
    focusOverlayId: "focus-overlay-single",
    timerId: "hud-timer",
    wpmId: "hud-wpm",
    accId: "hud-acc",
    wpmFlasherId: "wpm-flash",
    tooltipContainerId: "tooltip-single",
    tooltipWordId: "tooltip-word-single",
    tooltipTextId: "tooltip-text-single",
    onProgress: (percentage) => {
      currentSingleProgress = percentage;
      updateSingleGhostLane(percentage, singlePlayerEngine?.getElapsedMs?.() || 0);
    },
    onComplete: (stats) => {
      stats.settings = lastSingleSettings;
      showResults(stats);
    }
  });

  // Mode select time vs words vs quote
  const modeButtons = document.querySelectorAll("#single-config .config-btn[data-mode]");
  const customWordCountInput = document.getElementById("custom-word-count");
  const customTextInput = document.getElementById("custom-text-input");
  const customSampleBtn = document.getElementById("btn-custom-fill-sample");
  const customClearBtn = document.getElementById("btn-custom-clear");
  const dailyRefreshBtn = document.getElementById("btn-daily-refresh");
  const dailyStartBtn = document.getElementById("btn-daily-start");
  const mobileFocusBtn = document.getElementById("mobile-focus-single");

  modeButtons.forEach(btn => {
    btn.addEventListener("click", () => {
      modeButtons.forEach(modeBtn => modeBtn.classList.remove("active"));
      btn.classList.add("active");
      if (btn.dataset.mode === "custom") {
        ensureCustomTextSeeded();
      } else if (btn.dataset.mode === "daily") {
        dailyChallengeState = buildDailyChallenge();
        refreshDailyChallengePanel();
        fetchDailyChallengeLeaderboard();
      }
      updateModeOptionVisibility(btn.dataset.mode);
      resetSinglePlayerTest();
    });
  });

  // Config buttons handler
  const configButtons = document.querySelectorAll("#single-config .config-btn");
  configButtons.forEach(btn => {
    btn.addEventListener("click", (e) => {
      // Don't intercept mode-select itself, only value select
      if (btn.dataset.mode) return;

      if (btn.dataset.toggle) {
        const isOn = btn.dataset.value === "on";
        btn.dataset.value = isOn ? "off" : "on";
        btn.classList.toggle("active", !isOn);
        resetSinglePlayerTest();
        return;
      }

      const group = btn.closest(".config-segment");
      group.querySelectorAll(".config-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");

      if (group.contains(customWordCountInput)) {
        customWordCountInput.value = "";
      }

      updateModeOptionVisibility(document.querySelector("#single-config .config-btn[data-mode].active")?.dataset.mode || "time");
      
      resetSinglePlayerTest();
    });
  });

  customWordCountInput.addEventListener("change", () => {
    const count = parseInt(customWordCountInput.value, 10);
    if (!Number.isFinite(count)) return;
    customWordCountInput.value = Math.max(5, Math.min(300, count));
    document.querySelectorAll("#config-words-options .config-btn").forEach(btn => btn.classList.remove("active"));
    resetSinglePlayerTest();
  });

  // Restart Button
  document.getElementById("restart-btn-single").addEventListener("click", () => {
    resetSinglePlayerTest();
  });

  if (customTextInput) {
    hydrateCustomTextInput();
    updateCustomTextMeta();

    customTextInput.addEventListener("input", () => {
      persistCustomTextInput();
      updateCustomTextMeta();
    });

    customTextInput.addEventListener("change", () => {
      persistCustomTextInput();
      updateCustomTextMeta();
      if (document.querySelector("#single-config .config-btn[data-mode].active")?.dataset.mode === "custom") {
        resetSinglePlayerTest();
      }
    });
  }

  customSampleBtn?.addEventListener("click", () => {
    fillCustomTextSample();
    if (document.querySelector("#single-config .config-btn[data-mode].active")?.dataset.mode === "custom") {
      resetSinglePlayerTest();
    }
  });

  customClearBtn?.addEventListener("click", () => {
    if (!customTextInput) return;
    customTextInput.value = "";
    persistCustomTextInput();
    updateCustomTextMeta();
    if (document.querySelector("#single-config .config-btn[data-mode].active")?.dataset.mode === "custom") {
      resetSinglePlayerTest();
    }
  });

  mobileFocusBtn?.addEventListener("click", () => {
    singlePlayerEngine?.focus();
  });

  dailyRefreshBtn?.addEventListener("click", () => {
    dailyChallengeState = buildDailyChallenge();
    refreshDailyChallengePanel();
    fetchDailyChallengeLeaderboard(true);
  });

  dailyStartBtn?.addEventListener("click", () => {
    document.getElementById("mode-daily")?.click();
  });

  // Global Tab -> Enter Key restart mapping (per tip)
  let restartArmed = false;
  window.addEventListener("keydown", (e) => {
    if (document.getElementById("command-palette")?.style.display === "flex") return;
    const singleViewActive = document.getElementById("view-single").classList.contains("active");
    if (!singleViewActive) return;

    if (e.key === "Escape") {
      singlePlayerEngine.pause();
      restartArmed = false;
      return;
    }

    if (e.altKey && handleSinglePlayerShortcut(e.key)) {
      e.preventDefault();
      restartArmed = false;
      return;
    }

    if (e.key === "Tab") {
      e.preventDefault();
      restartArmed = true;
      showToast("Press Enter to restart");
      return;
    }

    if (e.key === "Enter" && restartArmed) {
      e.preventDefault();
      restartArmed = false;
      resetSinglePlayerTest();
      return;
    }

    restartArmed = false;
  });

  applySavedSingleDefaults();
  const activeModeBtn = document.querySelector("#single-config .config-btn[data-mode].active");
  updateModeOptionVisibility(activeModeBtn ? activeModeBtn.dataset.mode : "time");
  resetSinglePlayerTest();
}

function handleSinglePlayerShortcut(key) {
  const shortcut = key.toLowerCase();
  const shortcutMap = {
    "1": "#mode-time",
    "2": "#mode-words",
    "3": "#mode-quote",
    "4": "#mode-custom",
    "5": "#mode-daily",
    e: "#diff-easy",
    m: "#diff-medium",
    h: "#diff-hard"
  };

  if (shortcutMap[shortcut]) {
    document.querySelector(shortcutMap[shortcut]).click();
    return true;
  }

  if (shortcut === "p") {
    toggleConfigOption("#punc-toggle");
    return true;
  }

  if (shortcut === "n") {
    toggleConfigOption("#numbers-toggle");
    return true;
  }

  if (shortcut === "c") {
    toggleConfigOption("#caps-toggle");
    return true;
  }

  if (shortcut === "t") {
    cycleTheme();
    return true;
  }

  return false;
}

function toggleConfigOption(selector) {
  const btn = document.querySelector(selector);
  if (btn) btn.click();
}

function cycleTheme() {
  const dots = Array.from(themeDots);
  const activeIndex = Math.max(0, dots.findIndex(dot => dot.classList.contains("active")));
  const nextDot = dots[(activeIndex + 1) % dots.length];
  if (nextDot) nextDot.click();
}

function saveCurrentSingleDefaults() {
  const activeModeBtn = document.querySelector("#single-config .config-btn[data-mode].active");
  const defaults = {
    mode: activeModeBtn ? activeModeBtn.dataset.mode : "time",
    time: document.querySelector("#config-time-options .config-btn.active")?.dataset.value || "30",
    words: document.querySelector("#config-words-options .config-btn.active")?.dataset.value || "25",
    quote: document.querySelector("#config-quote-options .config-btn.active")?.dataset.value || "short",
    quoteCategory: getSelectedSingleQuoteCategory(),
    customWords: document.getElementById("custom-word-count")?.value || "",
    difficulty: document.querySelector("#config-difficulty-group .config-btn.active")?.dataset.value || "medium",
    pack: getSelectedSingleWordPack(),
    customText: getCustomTextInputValue(),
    punctuation: document.getElementById("punc-toggle")?.dataset.value || "off",
    numbers: document.getElementById("numbers-toggle")?.dataset.value || "off",
    caps: document.getElementById("caps-toggle")?.dataset.value || "off"
  };
  localStorage.setItem("aerotype-single-defaults", JSON.stringify(defaults));
}

function applySavedSingleDefaults() {
  let defaults = null;
  try {
    defaults = JSON.parse(localStorage.getItem("aerotype-single-defaults") || "null");
  } catch {
    defaults = null;
  }
  if (!defaults) return;

  clickMatching("#single-config .config-btn[data-mode]", "mode", defaults.mode);
  clickMatching("#config-time-options .config-btn", "value", defaults.time);
  clickMatching("#config-words-options .config-btn", "value", defaults.words);
  clickMatching("#config-quote-options .config-btn", "value", defaults.quote);
  clickMatching("#config-quote-category-group .config-btn", "quoteCategory", defaults.quoteCategory || "all");
  clickMatching("#config-difficulty-group .config-btn", "value", defaults.difficulty);
  clickMatching("#config-pack-group .config-btn", "pack", isCodePack(defaults.pack) ? "programming" : (isLanguagePack(defaults.pack) ? "multilang" : defaults.pack));
  if (isCodePack(defaults.pack)) {
    clickMatching("#config-code-language-group .config-btn", "codePack", defaults.pack === "programming" ? "code-js" : defaults.pack);
  }
  if (isLanguagePack(defaults.pack)) {
    clickMatching("#config-language-group .config-btn", "languagePack", defaults.pack);
  }
  if (defaults.customText && document.getElementById("custom-text-input")) {
    document.getElementById("custom-text-input").value = defaults.customText;
    persistCustomTextInput();
  }
  updateCustomTextMeta();

  const customInput = document.getElementById("custom-word-count");
  if (customInput && defaults.customWords) customInput.value = defaults.customWords;
  setToggleState("punc-toggle", defaults.punctuation === "on");
  setToggleState("numbers-toggle", defaults.numbers === "on");
  setToggleState("caps-toggle", defaults.caps === "on");
}

function clickMatching(selector, dataKey, value) {
  const items = Array.from(document.querySelectorAll(selector));
  const match = items.find(item => item.dataset[dataKey] === value);
  if (!match) return;

  const group = match.closest(".config-segment");
  if (group) group.querySelectorAll(".config-btn").forEach(button => button.classList.remove("active"));
  match.classList.add("active");
}

function setToggleState(id, enabled) {
  const button = document.getElementById(id);
  if (!button) return;
  button.dataset.value = enabled ? "on" : "off";
  button.classList.toggle("active", enabled);
}

function updateModeOptionVisibility(mode) {
  const isCustomMode = mode === "custom";
  const isDailyMode = mode === "daily";
  document.getElementById("config-time-options").style.display = mode === "time" ? "flex" : "none";
  document.getElementById("config-words-options").style.display = mode === "words" ? "flex" : "none";
  document.getElementById("config-quote-options").style.display = mode === "quote" ? "flex" : "none";
  document.getElementById("config-quote-category-group").style.display = mode === "quote" ? "flex" : "none";
  document.getElementById("config-custom-panel").style.display = isCustomMode ? "block" : "none";
  document.getElementById("daily-challenge-panel").style.display = isDailyMode ? "block" : "none";
  document.getElementById("config-difficulty-group").style.display = mode === "quote" || isCustomMode || isDailyMode ? "none" : "flex";
  document.getElementById("config-pack-group").style.display = isCustomMode || isDailyMode ? "none" : "flex";
  updateSinglePackVisibility(mode);
}

function isCodePack(pack) {
  return pack === "programming" || CODE_PACK_VALUES.includes(pack);
}

function isLanguagePack(pack) {
  return pack === "multilang" || LANGUAGE_PACK_VALUES.includes(pack);
}

function updateSinglePackVisibility(mode = document.querySelector("#single-config .config-btn[data-mode].active")?.dataset.mode || "time") {
  const languageGroup = document.getElementById("config-language-group");
  const codeGroup = document.getElementById("config-code-language-group");
  const activePack = document.querySelector("#config-pack-group .config-btn.active")?.dataset.pack || "standard";
  const canShowPackVariants = mode !== "custom" && mode !== "daily";

  if (languageGroup) languageGroup.style.display = canShowPackVariants && activePack === "multilang" ? "flex" : "none";
  if (codeGroup) codeGroup.style.display = canShowPackVariants && activePack === "programming" ? "flex" : "none";
}

function getSelectedSingleQuoteCategory() {
  return document.querySelector("#config-quote-category-group .config-btn.active")?.dataset.quoteCategory || "all";
}

function getSelectedSingleWordPack() {
  const activePack = document.querySelector("#config-pack-group .config-btn.active")?.dataset.pack || "standard";
  if (activePack === "multilang") {
    return document.querySelector("#config-language-group .config-btn.active")?.dataset.languagePack || "lang-hinglish";
  }
  if (activePack !== "programming") return activePack;
  return document.querySelector("#config-code-language-group .config-btn.active")?.dataset.codePack || "code-js";
}

function getCustomTextInputValue() {
  return document.getElementById("custom-text-input")?.value || "";
}

function persistCustomTextInput() {
  localStorage.setItem("aerotype-custom-text", getCustomTextInputValue());
}

function hydrateCustomTextInput() {
  const customTextInput = document.getElementById("custom-text-input");
  if (!customTextInput) return;
  customTextInput.value = localStorage.getItem("aerotype-custom-text") || "";
}

function getCustomTextSample() {
  const activePack = getSelectedSingleWordPack();
  if (isCodePack(activePack)) {
    return CUSTOM_TEXT_SAMPLES.find(sample => sample.label === "code")?.text || CUSTOM_TEXT_SAMPLES[0].text;
  }
  if (document.querySelector("#single-config .config-btn.active[data-mode='quote']")) {
    return "Small improvements compound quickly when the practice loop stays simple and consistent.";
  }
  return CUSTOM_TEXT_SAMPLES[0].text;
}

function ensureCustomTextSeeded() {
  const customTextInput = document.getElementById("custom-text-input");
  if (!customTextInput || customTextInput.value.trim()) return;
  customTextInput.value = getCustomTextSample();
  persistCustomTextInput();
  updateCustomTextMeta();
}

function fillCustomTextSample() {
  const customTextInput = document.getElementById("custom-text-input");
  if (!customTextInput) return;
  customTextInput.value = getCustomTextSample();
  persistCustomTextInput();
  updateCustomTextMeta();
}

function updateCustomTextMeta() {
  const meta = document.getElementById("custom-text-meta");
  if (!meta) return;

  const text = getCustomTextInputValue();
  const parsed = window.parseCustomTextToWords ? window.parseCustomTextToWords(text) : [];
  if (text.trim().length === 0) {
    meta.textContent = "Paste your own paragraph, code snippet, or article.";
    return;
  }

  meta.textContent = `${parsed.length} words - ${text.trim().length} characters - exact punctuation and casing will be used`;
}

function resetSinglePlayerTest() {
  const activeModeBtn = document.querySelector("#single-config .config-btn[data-mode].active");
  const activeMode = activeModeBtn ? activeModeBtn.dataset.mode : "time";
  const isTimeMode = activeMode === "time";
  
  let activeVal = 30;
  if (isTimeMode) {
    const activeTimeBtn = document.querySelector("#config-time-options .config-btn.active");
    activeVal = parseInt(activeTimeBtn.dataset.value);
  } else if (activeMode === "quote") {
    const activeQuoteBtn = document.querySelector("#config-quote-options .config-btn.active");
    activeVal = activeQuoteBtn ? activeQuoteBtn.dataset.value : "medium";
  } else if (activeMode === "daily") {
    dailyChallengeState = dailyChallengeState || buildDailyChallenge();
    activeVal = dailyChallengeState.limit || 0;
  } else if (activeMode === "custom") {
    activeVal = 0;
  } else {
    const customWordCountInput = document.getElementById("custom-word-count");
    const customCount = parseInt(customWordCountInput.value, 10);
    if (Number.isFinite(customCount)) {
      activeVal = Math.max(5, Math.min(300, customCount));
      customWordCountInput.value = activeVal;
    } else {
      const activeWordsBtn = document.querySelector("#config-words-options .config-btn.active");
      activeVal = parseInt(activeWordsBtn.dataset.value);
    }
  }

  // Fetch Difficulty and Punctuation choices
  const activeDiffBtn = document.querySelector("#config-difficulty-group .config-btn.active");
  const difficulty = activeDiffBtn ? activeDiffBtn.dataset.value : "medium";

  const puncBtn = document.getElementById("punc-toggle");
  const usePunctuation = puncBtn ? (puncBtn.dataset.value === "on") : false;

  const numbersBtn = document.getElementById("numbers-toggle");
  const useNumbers = numbersBtn ? (numbersBtn.dataset.value === "on") : false;

  const capsBtn = document.getElementById("caps-toggle");
  const useCaps = capsBtn ? (capsBtn.dataset.value === "on") : false;

  const wordPack = getSelectedSingleWordPack();

  let testWords;
  let engineMode = activeMode;
  let engineLimit = activeVal;
  let engineDifficulty = difficulty;

  if (practiceWordsQueue) {
    testWords = practiceWordsQueue;
    practiceWordsQueue = null;
    engineMode = "practice";
    engineLimit = testWords.length;
  } else if (activeMode === "quote") {
    testWords = getRandomQuoteWords(activeVal, getSelectedSingleQuoteCategory());
    engineLimit = testWords.length;
  } else if (activeMode === "daily") {
    dailyChallengeState = dailyChallengeState || buildDailyChallenge();
    testWords = dailyChallengeState.words.map((entry) => ({ ...entry }));
    engineMode = dailyChallengeState.mode;
    engineLimit = dailyChallengeState.mode === "time" ? dailyChallengeState.limit : testWords.length;
    engineDifficulty = dailyChallengeState.difficulty || "medium";
  } else if (activeMode === "custom") {
    testWords = window.parseCustomTextToWords(getCustomTextInputValue());
    if (testWords.length === 0) {
      ensureCustomTextSeeded();
      testWords = window.parseCustomTextToWords(getCustomTextInputValue());
    }
    engineLimit = testWords.length;
    engineDifficulty = "medium";
  } else {
    // Draw random words. If time mode, draw enough words to keep fast tests filled.
    const wordsCount = isTimeMode ? 180 : activeVal;
    testWords = getRandomWords(wordsCount, difficulty, usePunctuation, {
      numbers: useNumbers,
      caps: useCaps,
      pack: wordPack
    });
  }

  lastSingleSettings = {
    mode: activeMode === "daily" ? "daily" : engineMode,
    sourceMode: activeMode === "daily" ? dailyChallengeState?.mode : engineMode,
    limit: engineLimit,
    difficulty: activeMode === "custom" ? "custom" : (activeMode === "daily" ? (dailyChallengeState?.difficulty || "medium") : difficulty),
    punctuation: activeMode === "custom" ? false : (activeMode === "daily" ? Boolean(dailyChallengeState?.punctuation) : usePunctuation),
    numbers: activeMode === "custom" ? false : (activeMode === "daily" ? Boolean(dailyChallengeState?.numbers) : useNumbers),
    caps: activeMode === "custom" ? false : (activeMode === "daily" ? Boolean(dailyChallengeState?.caps) : useCaps),
    pack: activeMode === "custom" ? "custom" : (activeMode === "daily" ? (dailyChallengeState?.pack || "standard") : wordPack),
    quoteCategory: activeMode === "quote" ? getSelectedSingleQuoteCategory() : (activeMode === "daily" ? dailyChallengeState?.quoteCategory || null : null),
    sourceKey: activeMode === "daily"
      ? dailyChallengeState?.key
      : activeMode === "custom"
        ? `custom:${hashString(getCustomTextInputValue())}`
        : null,
    ghostEnabled: isGhostEnabled()
  };

  prepareSingleGhostLane(lastSingleSettings);
  singlePlayerEngine.init(testWords, engineLimit, engineMode, engineDifficulty);
}

// ----------------------------------------------------
// RESULTS PRESENTATION SCREEN
// ----------------------------------------------------
function showResults(stats, gameType = "single", rank = null) {
  // Hide all sections, show results
  switchTab("view-results");
  lastResultContext = { gameType, rank };
  saveLeaderboardResult(stats, gameType, rank);
  if (gameType === "single") {
    saveGhostRun(stats);
    if (stats.settings?.mode === "daily") {
      submitDailyChallengeResult(stats);
    }
  }

  document.getElementById("result-wpm").textContent = stats.wpm;
  document.getElementById("result-raw").textContent = stats.rawWpm || stats.wpm;
  document.getElementById("result-acc").textContent = `${stats.accuracy}%`;
  document.getElementById("result-time").textContent = `${stats.time}s`;
  document.getElementById("result-consistency").textContent = `${stats.consistency ?? 100}%`;
  document.getElementById("result-mistakes").textContent = stats.mistakes ?? 0;
  document.getElementById("result-chars").textContent = formatCharStats(stats.chars);

  const bestCard = document.getElementById("results-card-best");
  const bestVal = document.getElementById("result-best");
  const bestDesc = document.getElementById("result-best-desc");
  const best = gameType === "single" ? savePersonalBest(stats) : null;
  if (best) {
    bestCard.style.display = "block";
    bestVal.textContent = best.bestWpm;
    bestDesc.textContent = best.isNew ? "New record" : "Saved locally";
    if (best.isNew) {
      playUiSound("personal-best");
    }
  } else {
    bestCard.style.display = "none";
  }

  // Handle Rank display
  const rankCard = document.getElementById("results-card-rank");
  const rankVal = document.getElementById("result-rank");
  const rankDesc = document.getElementById("result-rank-desc");
  const resultsHeadline = document.getElementById("results-headline");
  const resultsSubhead = document.getElementById("results-subhead");

  if (gameType === "multi" || rank !== null) {
    rankCard.style.display = "block";
    rankVal.textContent = `#${rank}`;
    if (rank === 1) {
      rankDesc.textContent = "Winner!";
      resultsHeadline.textContent = "Victory";
      resultsSubhead.textContent = "You dominated the speed lanes!";
    } else {
      rankDesc.textContent = "Finished Race";
      resultsHeadline.textContent = "Race Finished";
      resultsSubhead.textContent = "Good try! Push your limits next time.";
    }
  } else {
    rankCard.style.display = "none";
    if (stats.settings?.mode === "daily") {
      resultsHeadline.textContent = "Daily Challenge";
      resultsSubhead.textContent = "Today's shared test is complete.";
    } else {
      resultsHeadline.textContent = "Test Results";
      resultsSubhead.textContent = "Fantastic typing performance!";
    }
  }

  drawWpmChart(stats);
  renderReplayPanel(stats, gameType);
  renderLeaderboard(gameType);

  // Inject missed-word review
  const reviewList = document.getElementById("results-definitions-list");
  reviewList.innerHTML = "";
  reviewList.classList.remove("empty-review");

  const mistakeWords = stats.mistakeWords || (stats.wordsReviewed || []).filter(w => !w.correct);
  lastMistakePracticeWords = mistakeWords.map(w => ({
    word: w.word,
    definition: w.definition || "Missed word practice."
  }));

  if (mistakeWords.length > 0) {
    mistakeWords.forEach(w => {
      const item = document.createElement("div");
      item.className = "review-item";
      
      const wordSpan = document.createElement("span");
      wordSpan.className = "review-word";
      wordSpan.textContent = w.word;

      const typedSpan = document.createElement("span");
      typedSpan.className = "review-typed";
      typedSpan.textContent = w.typed ? w.typed : "(skipped)";

      const defSpan = document.createElement("span");
      defSpan.className = "review-definition";
      defSpan.textContent = w.definition || "No definition available.";

      item.appendChild(wordSpan);
      item.appendChild(typedSpan);
      item.appendChild(defSpan);
      reviewList.appendChild(item);
    });
  } else {
    reviewList.classList.add("empty-review");
    reviewList.textContent = "No mistakes in this run.";
  }

  // Setup Actions
  const againBtn = document.getElementById("btn-results-again");
  const practiceBtn = document.getElementById("btn-practice-missed");
  const navHomeBtn = document.getElementById("btn-results-nav-home");
  const rematchBtn = document.getElementById("btn-results-rematch");

  // Remove existing listeners
  const newAgainBtn = againBtn.cloneNode(true);
  const newPracticeBtn = practiceBtn.cloneNode(true);
  const newHomeBtn = navHomeBtn.cloneNode(true);
  const newRematchBtn = rematchBtn.cloneNode(true);
  againBtn.replaceWith(newAgainBtn);
  practiceBtn.replaceWith(newPracticeBtn);
  navHomeBtn.replaceWith(newHomeBtn);
  rematchBtn.replaceWith(newRematchBtn);

  newPracticeBtn.style.display = lastMistakePracticeWords.length > 0 && gameType === "single" ? "inline-flex" : "none";
  newRematchBtn.style.display = gameType === "friend" || gameType === "random" ? "inline-flex" : "none";

  newAgainBtn.addEventListener("click", () => {
    if (gameType === "single") {
      switchTab("view-single");
      resetSinglePlayerTest();
    } else if (gameType === "friend") {
      switchTab("view-friend");
    } else {
      switchTab("view-random");
    }
  });

  newPracticeBtn.addEventListener("click", () => {
    practiceMissedWords();
  });

  newRematchBtn.addEventListener("click", () => {
    if (gameType === "friend" || gameType === "random") {
      window.requestMultiplayerRematch?.(gameType);
    }
  });

  newHomeBtn.addEventListener("click", () => {
    switchTab("view-single");
    resetSinglePlayerTest();
  });
}

function formatCharStats(chars = {}) {
  return [
    chars.correct || 0,
    chars.incorrect || 0,
    chars.extra || 0,
    chars.missed || 0
  ].join("/");
}

function saveLeaderboardResult(stats, gameType, rank) {
  const item = {
    id: Date.now(),
    gameType,
    wpm: stats.wpm || 0,
    rawWpm: stats.rawWpm || stats.wpm || 0,
    accuracy: stats.accuracy || 0,
    consistency: stats.consistency ?? 100,
    mistakes: stats.mistakes ?? 0,
    mode: stats.settings?.mode || gameType,
    difficulty: stats.settings?.difficulty || "race",
    pack: stats.settings?.pack || "standard",
    rank,
    date: new Date().toISOString()
  };

  const history = getLeaderboardHistory();
  history.push(item);
  history.sort((a, b) => b.wpm - a.wpm || b.accuracy - a.accuracy || b.consistency - a.consistency);
  localStorage.setItem("aerotype-leaderboard", JSON.stringify(history.slice(0, 100)));
}

function getLeaderboardHistory() {
  try {
    return JSON.parse(localStorage.getItem("aerotype-leaderboard") || "[]");
  } catch {
    return [];
  }
}

function renderLeaderboard(gameType) {
  const container = document.getElementById("results-leaderboard-list");
  if (!container) return;

  const rows = getLeaderboardHistory()
    .filter(item => gameType === "single" ? item.gameType === "single" : true)
    .slice(0, 10);

  container.innerHTML = "";
  if (rows.length === 0) {
    container.textContent = "No saved runs yet.";
    return;
  }

  rows.forEach((item, index) => {
    const row = document.createElement("div");
    row.className = "leaderboard-row";
    row.innerHTML = `
      <span>#${index + 1}</span>
      <span><strong>${item.mode}</strong><div class="leaderboard-meta">${item.difficulty} / ${item.pack}</div></span>
      <span>${item.wpm} wpm</span>
      <span>${item.accuracy}%</span>
      <span>${formatShortDate(item.date)}</span>
    `;
    container.appendChild(row);
  });
}

function formatShortDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function drawWpmChart(stats = {}) {
  const canvas = document.getElementById("results-wpm-chart");
  if (!canvas) return;

  const ctx = canvas.getContext("2d");
  const width = canvas.width;
  const height = canvas.height;
  ctx.clearRect(0, 0, width, height);

  const values = prepareChartSamples(stats.wpmSamples || [], stats.wpm || 0);
  if (values.length < 2) {
    lastChartState = null;
    ctx.fillStyle = getCssVar("--text-sub");
    ctx.font = "18px sans-serif";
    ctx.fillText("Not enough samples for graph.", 24, height / 2);
    return;
  }

  const max = Math.max(20, Math.ceil(Math.max(...values, stats.wpm || 0) / 10) * 10);
  const padding = 34;
  const chartWidth = width - padding * 2;
  const chartHeight = height - padding * 2;

  ctx.fillStyle = "rgba(255, 255, 255, 0.02)";
  ctx.fillRect(padding, padding, chartWidth, chartHeight);

  ctx.strokeStyle = getCssVar("--border");
  ctx.lineWidth = 1;
  for (let i = 0; i < 4; i++) {
    const y = padding + (chartHeight / 3) * i;
    ctx.beginPath();
    ctx.moveTo(padding, y);
    ctx.lineTo(width - padding, y);
    ctx.stroke();

    const label = Math.round(max - (max / 3) * i);
    ctx.fillStyle = getCssVar("--text-sub");
    ctx.font = "13px sans-serif";
    ctx.fillText(String(label), 8, y + 4);
  }

  const average = values.reduce((sum, value) => sum + value, 0) / values.length;
  const averageY = height - padding - (average / max) * chartHeight;
  ctx.setLineDash([6, 6]);
  ctx.strokeStyle = getCssVar("--text-sub");
  ctx.beginPath();
  ctx.moveTo(padding, averageY);
  ctx.lineTo(width - padding, averageY);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.strokeStyle = getCssVar("--accent");
  ctx.lineWidth = 3;
  ctx.beginPath();
  values.forEach((value, index) => {
    const x = padding + (index / (values.length - 1)) * chartWidth;
    const y = height - padding - (value / max) * chartHeight;
    if (index === 0) {
      ctx.moveTo(x, y);
    } else {
      ctx.lineTo(x, y);
    }
  });
  ctx.stroke();

  ctx.fillStyle = getCssVar("--accent");
  values.forEach((value, index) => {
    if (index % Math.max(1, Math.floor(values.length / 18)) !== 0 && index !== values.length - 1) return;
    const x = padding + (index / (values.length - 1)) * chartWidth;
    const y = height - padding - (value / max) * chartHeight;
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.fillStyle = getCssVar("--text-sub");
  ctx.font = "13px sans-serif";
  ctx.fillText(`avg ${Math.round(average)} wpm`, padding, height - 8);
  ctx.fillText(`net ${stats.wpm || 0} wpm`, width - padding - 82, height - 8);

  lastChartState = {
    stats,
    values,
    max,
    padding,
    chartWidth,
    chartHeight,
    points: values.map((value, index) => ({
      index,
      value,
      x: padding + (index / (values.length - 1)) * chartWidth,
      y: height - padding - (value / max) * chartHeight
    }))
  };
  bindWpmChartEvents(canvas);
}

function bindWpmChartEvents(canvas) {
  if (canvas.dataset.hoverBound === "true") return;
  canvas.dataset.hoverBound = "true";

  canvas.addEventListener("mousemove", (event) => {
    const point = getNearestChartPoint(canvas, event.clientX, event.clientY);
    if (point) renderChartHover(point);
  });

  canvas.addEventListener("mouseleave", () => {
    if (lastChartState) drawWpmChart(lastChartState.stats);
  });

  canvas.addEventListener("click", (event) => {
    const point = getNearestChartPoint(canvas, event.clientX, event.clientY);
    if (point) renderChartHover(point);
  });

  canvas.addEventListener("touchstart", (event) => {
    const touch = event.touches[0];
    if (!touch) return;
    const point = getNearestChartPoint(canvas, touch.clientX, touch.clientY);
    if (point) renderChartHover(point);
  }, { passive: true });
}

function getNearestChartPoint(canvas, clientX, clientY) {
  if (!lastChartState || !lastChartState.points.length) return null;

  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  const x = (clientX - rect.left) * scaleX;
  const y = (clientY - rect.top) * scaleY;

  if (
    x < lastChartState.padding ||
    x > canvas.width - lastChartState.padding ||
    y < lastChartState.padding - 16 ||
    y > canvas.height - lastChartState.padding + 24
  ) {
    return null;
  }

  return lastChartState.points.reduce((nearest, point) => {
    return Math.abs(point.x - x) < Math.abs(nearest.x - x) ? point : nearest;
  }, lastChartState.points[0]);
}

function renderChartHover(point) {
  if (!lastChartState) return;

  const canvas = document.getElementById("results-wpm-chart");
  if (!canvas) return;

  const snapshot = lastChartState.stats;
  drawWpmChart(snapshot);

  const ctx = canvas.getContext("2d");
  const { padding } = lastChartState;
  const chartBottom = canvas.height - padding;
  const chartTop = padding;

  ctx.strokeStyle = getCssVar("--accent");
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(point.x, chartTop);
  ctx.lineTo(point.x, chartBottom);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = getCssVar("--accent");
  ctx.beginPath();
  ctx.arc(point.x, point.y, 6, 0, Math.PI * 2);
  ctx.fill();

  const sampleSeconds = getChartSampleTime(point.index, lastChartState.values.length, snapshot.time || 0);
  const label = `${Math.round(point.value)} wpm`;
  const subLabel = `${sampleSeconds}s`;
  ctx.font = "700 14px sans-serif";
  const labelWidth = Math.max(ctx.measureText(label).width, ctx.measureText(subLabel).width) + 22;
  const boxHeight = 48;
  const boxX = Math.min(canvas.width - padding - labelWidth, Math.max(padding, point.x - labelWidth / 2));
  const boxY = Math.max(8, point.y - 64);

  ctx.fillStyle = getCssVar("--surface");
  ctx.strokeStyle = getCssVar("--border");
  roundRect(ctx, boxX, boxY, labelWidth, boxHeight, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = getCssVar("--text-main");
  ctx.font = "700 14px sans-serif";
  ctx.fillText(label, boxX + 11, boxY + 20);
  ctx.fillStyle = getCssVar("--text-sub");
  ctx.font = "12px sans-serif";
  ctx.fillText(subLabel, boxX + 11, boxY + 38);
}

function getChartSampleTime(index, totalSamples, totalSeconds) {
  if (!totalSeconds || totalSamples <= 1) return index + 1;
  return Math.max(1, Math.round((index / (totalSamples - 1)) * totalSeconds));
}

function roundRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

function prepareChartSamples(samples, finalWpm) {
  let values = (samples || [])
    .map(value => Number(value))
    .filter(value => Number.isFinite(value) && value > 0);

  // Early live WPM can spike wildly because elapsed time is tiny. Trim the
  // warm-up samples and cap remaining outliers so the graph shows the run.
  if (values.length > 8) {
    values = values.slice(3);
  }

  if (values.length === 0 && finalWpm > 0) {
    return [finalWpm, finalWpm];
  }

  const sorted = [...values].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] || finalWpm || 1;
  const cap = Math.max(finalWpm * 1.8, median * 2.2, 30);
  return values.map(value => Math.min(value, cap));
}

function getCssVar(name) {
  return getComputedStyle(document.body).getPropertyValue(name).trim();
}

function getPersonalBestKey(settings) {
  if (!settings) return null;
  const keyParts = [
    settings.mode,
    settings.limit,
    settings.difficulty,
    settings.pack || "standard",
    settings.punctuation ? "punc" : "plain",
    settings.numbers ? "num" : "words",
    settings.caps ? "caps" : "lower",
    settings.quoteCategory || "all",
    settings.sourceKey || "default"
  ];
  return `aerotype-best:${keyParts.join(":")}`;
}

function savePersonalBest(stats) {
  const key = getPersonalBestKey(stats.settings);
  if (!key || stats.settings.mode === "practice") return null;

  const previous = JSON.parse(localStorage.getItem(key) || "null");
  const previousWpm = previous ? previous.wpm : 0;
  const isNew = !previous || stats.wpm > previous.wpm || (stats.wpm === previous.wpm && stats.accuracy > previous.accuracy);

  if (isNew) {
    localStorage.setItem(key, JSON.stringify({
      wpm: stats.wpm,
      rawWpm: stats.rawWpm,
      accuracy: stats.accuracy,
      consistency: stats.consistency,
      savedAt: new Date().toISOString()
    }));
  }

  return {
    bestWpm: isNew ? stats.wpm : previousWpm,
    isNew
  };
}

function practiceMissedWords() {
  if (lastMistakePracticeWords.length === 0) return;
  practiceWordsQueue = lastMistakePracticeWords.map(item => ({ ...item }));
  switchTab("view-single");
  resetSinglePlayerTest();
}

// Share functions to window scope for multiplayer script
window.showToast = showToast;
window.showResults = showResults;
window.TypingEngine = TypingEngine;
window.getRandomWords = getRandomWords;
window.playUiSound = playUiSound;
window.resetSinglePlayerTest = resetSinglePlayerTest;
window.getSelectedSingleWordPack = getSelectedSingleWordPack;
window.getSelectedSingleQuoteCategory = getSelectedSingleQuoteCategory;
window.getCurrentSingleResultContext = () => ({ ...lastResultContext });
window.switchTab = switchTab;
