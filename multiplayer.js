// AeroType Multiplayer Controller (Socket.IO lobbies + public matchmaker)

// Friend Lobby State
let isHost = false;
let lobbyCode = "";
let myId = "";
let myName = "Player";
let isReady = false;
let isSpectator = false;
let lobbyPlayers = [];
let friendLobbySettings = null;
let multiplayerSocket = null;
let friendRaceEngine = null;
let friendRaceFinished = false;
let pendingFriendResult = null;
let pendingFriendRankTimer = null;
let lastSocketErrorAt = 0;
let friendRaceCompleted = false;
let friendChatMessages = [];
let activeFriendCountdownTimer = null;

// Public Match State
let botRacers = [];
let randomRaceEngine = null;
let matchmakingTimeout = null;
let publicQueueFallbackTimeout = null;
let publicQueued = false;
let publicOnlineMode = false;
let publicMatchId = "";
let publicRacePlayers = [];
let pendingPublicResult = null;
let pendingPublicRankTimer = null;
let activeRandomCountdownTimer = null;
let shouldAttemptResume = false;
let socketHasConnected = false;
let matchmakingSettingsCache = null;
const multiplayerSessionToken = getStoredMultiplayerToken();

// Compact ASCII lane markers keep the race UI readable across encodings.
const PUBLIC_LIVE_WAIT_MS = 30000;
const MP_CODE_PACK_VALUES = ["code-c", "code-csharp", "code-java", "code-python", "code-js", "code-ts", "code-sql"];
const MP_LANGUAGE_PACK_VALUES = ["lang-hinglish", "lang-spanish", "lang-french", "lang-german"];

function getRunnerMarker(index) {
  return index === 0 ? ">" : String(index);
}

function getStoredMultiplayerToken() {
  let token = localStorage.getItem("aerotype-mp-token");
  if (!token) {
    token = `mp-${Math.random().toString(36).slice(2, 12)}${Date.now().toString(36)}`;
    localStorage.setItem("aerotype-mp-token", token);
  }
  return token;
}

function isLanguagePack(pack) {
  return pack === "multilang" || MP_LANGUAGE_PACK_VALUES.includes(pack);
}

// ----------------------------------------------------
// INITIALIZATION
// ----------------------------------------------------
document.addEventListener("DOMContentLoaded", () => {
  initFriendLobbyEvents();
  initRandomMatchmakerEvents();
});

function notify(msg) {
  if (window.showToast) {
    window.showToast(msg);
  } else {
    alert(msg);
  }
}

function setMatchmakingStatus(label, text, matched = false) {
  const badge = document.getElementById("matchmaker-status-badge");
  const copy = document.getElementById("matchmaker-status-text");
  if (badge) {
    badge.textContent = label;
    badge.classList.toggle("matched", matched);
  }
  if (copy) {
    copy.textContent = text;
  }
}

function appendFriendChatMessage(payload) {
  if (!payload?.message) return;
  friendChatMessages.push({
    author: payload.author || "Lobby",
    message: payload.message,
    createdAt: payload.createdAt || Date.now(),
    system: Boolean(payload.system)
  });
  if (friendChatMessages.length > 80) {
    friendChatMessages = friendChatMessages.slice(-80);
  }
  renderFriendChatHistory();
}

function renderFriendChatHistory() {
  renderChatMessages("friend-chat-messages", friendChatMessages);
  renderChatMessages("friend-race-chat-messages", friendChatMessages);
}

function renderChatMessages(containerId, messages) {
  const container = document.getElementById(containerId);
  if (!container) return;

  container.innerHTML = "";
  messages.forEach((entry) => {
    const item = document.createElement("div");
    item.className = "chat-message";
    const author = entry.system ? "Room" : entry.author;
    item.innerHTML = `<span class="chat-author">${escapeHtml(author)}:</span> <span>${escapeHtml(entry.message)}</span>`;
    container.appendChild(item);
  });
  container.scrollTop = container.scrollHeight;
}

function escapeHtml(value) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function clearCountdown(overlayId) {
  if (overlayId === "friend-race-countdown" && activeFriendCountdownTimer) {
    clearInterval(activeFriendCountdownTimer);
    activeFriendCountdownTimer = null;
  }
  if (overlayId === "random-race-countdown" && activeRandomCountdownTimer) {
    clearInterval(activeRandomCountdownTimer);
    activeRandomCountdownTimer = null;
  }

  const overlay = document.getElementById(overlayId);
  if (overlay) {
    overlay.style.display = "none";
    overlay.textContent = "3";
  }
}

function runCountdown(overlayId, startAt, onComplete) {
  const overlay = document.getElementById(overlayId);
  if (!overlay) {
    onComplete?.();
    return;
  }

  clearCountdown(overlayId);
  const tick = () => {
    const msLeft = Math.max(0, startAt - Date.now());
    if (msLeft <= 0) {
      clearCountdown(overlayId);
      overlay.textContent = "Go";
      overlay.style.display = "flex";
      window.playUiSound?.("start");
      setTimeout(() => {
        overlay.style.display = "none";
        onComplete?.();
      }, 220);
      return;
    }

    const secondsLeft = Math.max(1, Math.ceil(msLeft / 1000));
    overlay.style.display = "flex";
    if (overlay.textContent !== String(secondsLeft)) {
      overlay.textContent = String(secondsLeft);
      window.playUiSound?.("countdown");
    }
  };

  tick();
  const interval = setInterval(tick, 120);
  if (overlayId === "friend-race-countdown") activeFriendCountdownTimer = interval;
  if (overlayId === "random-race-countdown") activeRandomCountdownTimer = interval;
}

function ensureMultiplayerSocket(options = {}) {
  const { silent = false } = options;

  if (multiplayerSocket) {
    return multiplayerSocket;
  }

  if (typeof window.io !== "function") {
    if (!silent) {
      notify("Online lobbies need the Node server. Run npm install, then npm start, and open the localhost URL it prints.");
    }
    return null;
  }

  multiplayerSocket = window.io({
    reconnectionAttempts: 5,
    timeout: 8000
  });

  multiplayerSocket.on("connect", () => {
    const reconnected = socketHasConnected;
    socketHasConnected = true;

    if (reconnected && shouldAttemptResume && (lobbyCode || publicMatchId || publicQueued || publicOnlineMode)) {
      multiplayerSocket.timeout(6000).emit("session:resume", {
        token: multiplayerSessionToken,
        lobbyCode,
        publicMatchId,
        name: myName
      }, (error, response) => {
        if (error || !response?.ok) {
          notify("Connection restored, but the previous match session could not be resumed.");
          shouldAttemptResume = false;
          return;
        }

        shouldAttemptResume = false;
        if (response.type === "friend") {
          applyFriendLobbyResponse(response);
          friendChatMessages = Array.isArray(response.chatHistory) ? response.chatHistory : friendChatMessages;
          renderFriendChatHistory();
          if (response.race) {
            if (friendRaceEngine && !friendRaceEngine.isFinished && !response.spectator) {
              document.getElementById("friend-lobby").style.display = "none";
              document.getElementById("friend-race").style.display = "block";
              document.getElementById("arena-friend").style.display = "block";
              enableTabs(false);
              renderRaceLanes("friend-tracks", response.players.filter((player) => !player.isSpectator));
            } else if (response.spectator) {
              startSpectatorRace({
                ...response.race,
                players: response.players
              });
            } else {
              startFriendRace(response.race.words, response.race.timeLimit, response.race.difficulty, response.race.mode, response.race.startAt);
            }
          }
        } else if (response.type === "public" && response.match) {
          if (randomRaceEngine && !randomRaceEngine.isFinished) {
            publicMatchId = response.match.matchId;
            publicRacePlayers = response.match.players;
          } else {
            handlePublicMatch(response.match, { resumed: true });
          }
        }
        notify("Reconnected and restored your session.");
      });
      return;
    }

    if (reconnected && lobbyCode) {
      notify("Reconnected to the lobby server.");
    }
  });

  multiplayerSocket.on("connect_error", () => {
    const now = Date.now();
    if (!silent && now - lastSocketErrorAt > 4000) {
      notify("Could not reach the multiplayer server.");
      lastSocketErrorAt = now;
    }
  });

  multiplayerSocket.on("lobby:players", (players) => {
    lobbyPlayers = Array.isArray(players) ? players : [];
    syncLocalFriendPlayer();
    renderLobbyMembers();
    updateReadyButton();
  });

  multiplayerSocket.on("lobby:notice", (payload) => {
    if (payload?.message) notify(payload.message);
  });

  multiplayerSocket.on("lobby:settings", (settings) => {
    friendLobbySettings = settings || friendLobbySettings;
    renderLobbyStatus();
  });

  multiplayerSocket.on("lobby:chat", (payload) => {
    appendFriendChatMessage(payload);
  });

  multiplayerSocket.on("lobby:closed", (payload) => {
    resetFriendLobbyState();
    notify(payload?.reason || "Lobby closed.");
  });

  multiplayerSocket.on("race:start", (payload) => {
    startFriendRace(payload.words, payload.timeLimit, payload.difficulty, payload.mode, payload.startAt);
  });

  multiplayerSocket.on("race:spectate", (payload) => {
    startSpectatorRace(payload);
  });

  multiplayerSocket.on("race:progress", (payload) => {
    if (!payload || payload.playerId === myId) return;
    updatePlayerRaceState(payload.playerId, payload.percentage, payload.wpm);
  });

  multiplayerSocket.on("race:finished", (payload) => {
    if (!payload || payload.playerId === myId) return;
    markPlayerFinished(payload.playerId, payload.stats);
  });

  multiplayerSocket.on("race:rankings", (payload) => {
    handleFriendRankings(payload);
  });

  multiplayerSocket.on("public:queue", (payload) => {
    setMatchmakingStatus("Searching", `Waiting for a live player... queue #${payload?.position || 1}`);
    addMatchmakingLog(`Waiting for a live player... position ${payload?.position || 1}`);
  });

  multiplayerSocket.on("public:match", (payload) => {
    handlePublicMatch(payload);
  });

  multiplayerSocket.on("public:progress", (payload) => {
    if (!payload || payload.playerId === myId) return;
    updateRaceLaneUI(payload.playerId, payload.percentage, payload.wpm);
  });

  multiplayerSocket.on("public:finished", (payload) => {
    if (!payload || payload.playerId === myId) return;
    markPublicPlayerFinished(payload.playerId, payload.stats);
  });

  multiplayerSocket.on("public:rankings", (payload) => {
    handlePublicRankings(payload);
  });

  multiplayerSocket.on("public:closed", (payload) => {
    if (!publicOnlineMode) return;
    notify(payload?.reason || "Public match closed.");
    cleanupRandomRaceState();
    showRandomMenu();
    enableTabs(true);
  });

  multiplayerSocket.on("disconnect", () => {
    shouldAttemptResume = Boolean(lobbyCode || publicMatchId || publicQueued || publicOnlineMode);
    if (lobbyCode) {
      notify("Disconnected from the lobby server.");
    }
  });

  return multiplayerSocket;
}

function emitWithAck(eventName, payload, onSuccess) {
  const socket = ensureMultiplayerSocket();
  if (!socket) return;

  socket.timeout(8000).emit(eventName, payload, (error, response) => {
    if (error) {
      notify("The multiplayer server did not respond. Try again.");
      return;
    }

    if (!response?.ok) {
      notify(response?.error || "That multiplayer action failed.");
      return;
    }

    if (onSuccess) onSuccess(response);
  });
}

function syncLocalFriendPlayer() {
  const me = lobbyPlayers.find((player) => player.id === myId) || lobbyPlayers.find((player) => player.id === multiplayerSocket?.id);
  if (!me) return;

  myId = me.id;
  myName = me.name;
  isHost = Boolean(me.isHost);
  isReady = Boolean(me.isReady);
  isSpectator = Boolean(me.isSpectator);

  const nameInput = document.getElementById("lobby-self-name");
  if (nameInput && document.activeElement !== nameInput) {
    nameInput.value = myName;
  }

  updateFriendLobbyControls();
}

function updateFriendLobbyControls() {
  const startBtn = document.getElementById("btn-start-lobby");
  const readyBtn = document.getElementById("btn-ready-lobby");
  const lockBtn = document.getElementById("btn-lock-lobby");
  const rematchBtn = document.getElementById("btn-friend-rematch");

  if (startBtn) startBtn.style.display = isHost ? "inline-flex" : "none";
  if (lockBtn) lockBtn.style.display = isHost ? "inline-flex" : "none";
  if (rematchBtn) rematchBtn.style.display = isHost && friendRaceCompleted ? "inline-flex" : "none";
  if (readyBtn) readyBtn.style.display = isHost || isSpectator ? "none" : "inline-flex";
}

function initFriendSettingsEvents() {
  const modeButtons = document.querySelectorAll("[data-friend-mode]");
  const settingGroups = document.querySelectorAll(".friend-setting-group");
  const toggleButtons = document.querySelectorAll("[data-friend-toggle]");
  const packButtons = document.querySelectorAll("[data-friend-pack]");
  const codePackButtons = document.querySelectorAll("[data-friend-code-pack]");
  const languagePackButtons = document.querySelectorAll("[data-friend-language-pack]");
  const quoteCategoryButtons = document.querySelectorAll("[data-friend-quote-category]");
  const privacyButtons = document.querySelectorAll("[data-friend-privacy]");

  modeButtons.forEach((button) => {
    button.addEventListener("click", () => {
      modeButtons.forEach((item) => item.classList.remove("active"));
      button.classList.add("active");
      updateFriendSettingVisibility(button.dataset.friendMode);
      saveFriendSettings();
    });
  });

  settingGroups.forEach((group) => {
    group.querySelectorAll("[data-friend-value]").forEach((button) => {
      button.addEventListener("click", () => {
        group.querySelectorAll("[data-friend-value]").forEach((item) => item.classList.remove("active"));
        button.classList.add("active");
        saveFriendSettings();
      });
    });
  });

  toggleButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const isOn = button.dataset.value === "on";
      button.dataset.value = isOn ? "off" : "on";
      button.classList.toggle("active", !isOn);
      saveFriendSettings();
    });
  });

  packButtons.forEach((button) => {
    button.addEventListener("click", () => {
      packButtons.forEach((item) => item.classList.remove("active"));
      button.classList.add("active");
      updateFriendCodeLanguageVisibility();
      saveFriendSettings();
    });
  });

  codePackButtons.forEach((button) => {
    button.addEventListener("click", () => {
      codePackButtons.forEach((item) => item.classList.remove("active"));
      button.classList.add("active");
      saveFriendSettings();
    });
  });

  languagePackButtons.forEach((button) => {
    button.addEventListener("click", () => {
      languagePackButtons.forEach((item) => item.classList.remove("active"));
      button.classList.add("active");
      saveFriendSettings();
    });
  });

  quoteCategoryButtons.forEach((button) => {
    button.addEventListener("click", () => {
      quoteCategoryButtons.forEach((item) => item.classList.remove("active"));
      button.classList.add("active");
      saveFriendSettings();
    });
  });

  privacyButtons.forEach((button) => {
    button.addEventListener("click", () => {
      privacyButtons.forEach((item) => item.classList.remove("active"));
      button.classList.add("active");
      saveFriendSettings();
    });
  });

  applySavedFriendSettings();
  const activeMode = document.querySelector("[data-friend-mode].active")?.dataset.friendMode || "time";
  updateFriendSettingVisibility(activeMode);
  updateFriendCodeLanguageVisibility();
}

function saveFriendSettings() {
  localStorage.setItem("aerotype-friend-settings", JSON.stringify(getFriendRaceSettings()));
}

function applySavedFriendSettings() {
  let settings = null;
  try {
    settings = JSON.parse(localStorage.getItem("aerotype-friend-settings") || "null");
  } catch {
    settings = null;
  }
  if (!settings) {
    updateFriendSettingVisibility("time");
    return;
  }

  activateFriendButton("[data-friend-mode]", "friendMode", settings.mode);
  activateFriendButton(`#friend-${settings.mode || "time"}-options [data-friend-value]`, "friendValue", String(settings.value || settings.limit || ""));
  activateFriendButton("#friend-difficulty-options [data-friend-value]", "friendValue", settings.difficulty);
  activateFriendButton("#friend-pack-options [data-friend-pack]", "friendPack", isCodePack(settings.pack) ? "programming" : (isLanguagePack(settings.pack) ? "multilang" : settings.pack));
  if (isCodePack(settings.pack)) {
    activateFriendButton("#friend-code-language-options [data-friend-code-pack]", "friendCodePack", settings.pack === "programming" ? "code-js" : settings.pack);
  }
  if (isLanguagePack(settings.pack)) {
    activateFriendButton("#friend-language-options [data-friend-language-pack]", "friendLanguagePack", settings.pack);
  }
  activateFriendButton("#friend-quote-category-options [data-friend-quote-category]", "friendQuoteCategory", settings.quoteCategory || "all");
  activateFriendButton("[data-friend-privacy]", "friendPrivacy", settings.privacy || "open");
  setFriendToggleState("friend-punc-toggle", Boolean(settings.punctuation));
  setFriendToggleState("friend-numbers-toggle", Boolean(settings.numbers));
  setFriendToggleState("friend-caps-toggle", Boolean(settings.caps));
  setFriendToggleState("friend-spectators-toggle", settings.allowSpectators !== false);
  updateFriendSettingVisibility(settings.mode || "time");
  updateFriendCodeLanguageVisibility();
}

function activateFriendButton(selector, dataKey, value) {
  const button = Array.from(document.querySelectorAll(selector)).find((item) => item.dataset[dataKey] === value);
  if (!button) return;
  const row = button.closest(".friend-setup-row");
  row?.querySelectorAll(".friend-config-btn").forEach((item) => item.classList.remove("active"));
  button.classList.add("active");
}

function setFriendToggleState(id, enabled) {
  const button = document.getElementById(id);
  if (!button) return;
  button.dataset.value = enabled ? "on" : "off";
  button.classList.toggle("active", enabled);
}

function updateFriendSettingVisibility(mode) {
  const timeOptions = document.getElementById("friend-time-options");
  const wordsOptions = document.getElementById("friend-words-options");
  const quoteOptions = document.getElementById("friend-quote-options");
  const quoteCategoryOptions = document.getElementById("friend-quote-category-options");
  const difficultyOptions = document.getElementById("friend-difficulty-options");

  if (timeOptions) timeOptions.style.display = mode === "time" ? "flex" : "none";
  if (wordsOptions) wordsOptions.style.display = mode === "words" ? "flex" : "none";
  if (quoteOptions) quoteOptions.style.display = mode === "quote" ? "flex" : "none";
  if (quoteCategoryOptions) quoteCategoryOptions.style.display = mode === "quote" ? "flex" : "none";
  if (difficultyOptions) difficultyOptions.style.display = mode === "quote" ? "none" : "flex";
  updateFriendCodeLanguageVisibility();
}

function updateFriendCodeLanguageVisibility() {
  const languageOptions = document.getElementById("friend-code-language-options");
  const multiLanguageOptions = document.getElementById("friend-language-options");
  const activePack = document.querySelector("#friend-pack-options [data-friend-pack].active")?.dataset.friendPack || "standard";
  if (languageOptions) languageOptions.style.display = activePack === "programming" ? "flex" : "none";
  if (multiLanguageOptions) multiLanguageOptions.style.display = activePack === "multilang" ? "flex" : "none";
}

function isCodePack(pack) {
  return pack === "programming" || MP_CODE_PACK_VALUES.includes(pack);
}

function getSelectedFriendWordPack() {
  const activePack = document.querySelector("#friend-pack-options [data-friend-pack].active")?.dataset.friendPack || "standard";
  if (activePack === "multilang") return document.querySelector("#friend-language-options [data-friend-language-pack].active")?.dataset.friendLanguagePack || "lang-hinglish";
  if (activePack !== "programming") return activePack;
  return document.querySelector("#friend-code-language-options [data-friend-code-pack].active")?.dataset.friendCodePack || "code-js";
}

// ----------------------------------------------------
// TYPE WITH FRIEND (SERVER LOBBY)
// ----------------------------------------------------
function initFriendLobbyEvents() {
  initFriendSettingsEvents();

  const btnCreate = document.getElementById("btn-create-lobby");
  const btnShowJoin = document.getElementById("btn-show-join-lobby");
  const btnSubmitJoin = document.getElementById("btn-submit-join-lobby");
  const btnBack = document.getElementById("btn-back-lobby");
  const btnReady = document.getElementById("btn-ready-lobby");
  const btnStart = document.getElementById("btn-start-lobby");
  const btnLeave = document.getElementById("btn-leave-lobby");
  const btnCopy = document.getElementById("btn-copy-code");
  const btnLockLobby = document.getElementById("btn-lock-lobby");
  const btnFriendRematch = document.getElementById("btn-friend-rematch");
  const btnChatSend = document.getElementById("btn-friend-chat-send");
  const friendChatInput = document.getElementById("friend-chat-input");
  const mobileFocusBtn = document.getElementById("mobile-focus-friend");
  const lobbySelfNameEl = document.getElementById("lobby-self-name");

  btnCreate.addEventListener("click", () => {
    document.getElementById("lobby-host-name-input").value = localStorage.getItem("aerotype-username") || "Host";
    document.getElementById("lobby-name-modal").style.display = "flex";
  });

  document.getElementById("btn-cancel-name-modal").addEventListener("click", () => {
    document.getElementById("lobby-name-modal").style.display = "none";
  });

  document.getElementById("btn-submit-name-modal").addEventListener("click", () => {
    const nameInput = document.getElementById("lobby-host-name-input").value.trim();
    if (!nameInput) {
      notify("Please enter a name.");
      return;
    }

    document.getElementById("lobby-name-modal").style.display = "none";
    createLobby(nameInput);
  });

  btnShowJoin.addEventListener("click", () => {
    document.getElementById("lobby-name-input").value = localStorage.getItem("aerotype-username") || "";
    document.getElementById("join-lobby-form").style.display = "flex";
    document.querySelector("#friend-menu .lobby-options").style.display = "none";
  });

  btnBack.addEventListener("click", () => {
    document.getElementById("join-lobby-form").style.display = "none";
    document.querySelector("#friend-menu .lobby-options").style.display = "flex";
  });

  btnSubmitJoin.addEventListener("click", () => {
    const code = document.getElementById("lobby-code-input").value.trim();
    const name = document.getElementById("lobby-name-input").value.trim();

    if (!/^\d{6}$/.test(code)) {
      notify("Please enter a valid 6-digit lobby code.");
      return;
    }

    if (!name) {
      notify("Please enter your name.");
      return;
    }

    joinLobby(code, name);
  });

  btnCopy.addEventListener("click", () => {
    navigator.clipboard.writeText(lobbyCode).then(() => {
      notify("Lobby code copied.");
    }).catch(() => {
      notify(`Lobby Code: ${lobbyCode}`);
    });
  });

  lobbySelfNameEl.addEventListener("change", () => {
    const newName = lobbySelfNameEl.value.trim();
    if (!newName || !lobbyCode) return;

    myName = newName;
    localStorage.setItem("aerotype-username", myName);
    emitWithAck("lobby:update-player", { code: lobbyCode, name: myName });
  });

  btnReady.addEventListener("click", () => {
    if (!lobbyCode || isHost) return;
    const nextReady = !isReady;
    emitWithAck("lobby:ready", { code: lobbyCode, isReady: nextReady }, () => {
      isReady = nextReady;
      updateReadyButton();
    });
  });

  btnStart.addEventListener("click", () => {
    if (!isHost || !lobbyCode) return;

    const racers = lobbyPlayers.filter((player) => !player.isSpectator && player.connected !== false);
    if (racers.length < 2) {
      notify("Waiting for at least one friend to join.");
      return;
    }

    const allReady = racers.every((player) => player.isHost || player.isReady);
    if (!allReady) {
      notify("Waiting for everyone to get ready.");
      return;
    }

    const settings = getFriendRaceSettings();
    const racePayload = buildFriendRacePayload(settings);

    emitWithAck("lobby:start", {
      code: lobbyCode,
      words: racePayload.words,
      timeLimit: racePayload.limit,
      limit: racePayload.limit,
      mode: racePayload.mode,
      difficulty: settings.difficulty
    });
  });

  btnLeave.addEventListener("click", () => {
    leaveLobby();
  });

  btnLockLobby?.addEventListener("click", () => {
    if (!isHost || !lobbyCode) return;
    const nextPrivacy = friendLobbySettings?.privacy === "locked" ? "open" : "locked";
    emitWithAck("lobby:update-settings", {
      code: lobbyCode,
      settings: {
        ...friendLobbySettings,
        privacy: nextPrivacy
      }
    });
  });

  btnFriendRematch?.addEventListener("click", () => {
    if (!lobbyCode || !isHost) return;
    const settings = friendLobbySettings || getFriendRaceSettings();
    const racePayload = buildFriendRacePayload(settings);
    emitWithAck("lobby:rematch", {
      code: lobbyCode,
      words: racePayload.words,
      timeLimit: racePayload.limit,
      limit: racePayload.limit,
      mode: racePayload.mode,
      difficulty: settings.difficulty
    });
  });

  const sendChat = () => {
    const message = friendChatInput?.value.trim();
    if (!message || !lobbyCode) return;
    friendChatInput.value = "";
    emitWithAck("lobby:chat", { code: lobbyCode, message });
  };

  btnChatSend?.addEventListener("click", sendChat);
  friendChatInput?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      sendChat();
    }
  });

  mobileFocusBtn?.addEventListener("click", () => {
    friendRaceEngine?.focus();
  });
}

function createLobby(hostName) {
  const socket = ensureMultiplayerSocket();
  if (!socket) return;

  myName = hostName;
  localStorage.setItem("aerotype-username", myName);

  const settings = getFriendRaceSettings();
  const racePayload = buildFriendRacePayload(settings);
  friendLobbySettings = {
    ...settings,
    limit: racePayload.limit
  };

  socket.timeout(8000).emit("lobby:create", { name: myName, token: multiplayerSessionToken, settings: friendLobbySettings }, (error, response) => {
    if (error || !response?.ok) {
      notify(response?.error || "Could not create lobby.");
      return;
    }

    applyFriendLobbyResponse(response);
    notify("Lobby created. Share the code with your friend.");
  });
}

function joinLobby(code, clientName) {
  const socket = ensureMultiplayerSocket();
  if (!socket) return;

  myName = clientName;
  localStorage.setItem("aerotype-username", myName);

  socket.timeout(8000).emit("lobby:join", { code, name: myName, token: multiplayerSessionToken }, (error, response) => {
    if (error || !response?.ok) {
      notify(response?.error || "Could not join lobby.");
      return;
    }

    applyFriendLobbyResponse(response);
    notify("Joined the lobby.");
  });
}

function applyFriendLobbyResponse(response) {
  lobbyCode = response.lobbyCode;
  myId = response.playerId;
  lobbyPlayers = Array.isArray(response.players) ? response.players : [];
  friendLobbySettings = response.settings || friendLobbySettings;
  isSpectator = Boolean(response.spectator);
  friendChatMessages = Array.isArray(response.chatHistory) ? response.chatHistory : friendChatMessages;
  syncLocalFriendPlayer();
  showLobbyView();
  window.playUiSound?.("join");
}

function showLobbyView() {
  document.getElementById("friend-menu").style.display = "none";
  document.getElementById("friend-lobby").style.display = "flex";
  document.getElementById("friend-race").style.display = "none";
  document.getElementById("lobby-code-display").textContent = lobbyCode;
  document.getElementById("lobby-self-name").value = myName;
  updateFriendLobbyControls();
  renderLobbyMembers();
  updateReadyButton();
  renderLobbyStatus();
  renderFriendChatHistory();
}

function renderLobbyMembers() {
  const container = document.getElementById("lobby-members-container");
  if (!container) return;

  container.innerHTML = "";

  if (lobbyPlayers.length === 0) {
    const empty = document.createElement("div");
    empty.className = "member-card";
    empty.textContent = "Waiting for players...";
    container.appendChild(empty);
    return;
  }

  lobbyPlayers.forEach((player) => {
    const card = document.createElement("div");
    card.className = `member-card ${player.isReady ? "ready" : ""} ${player.isHost ? "host" : ""}`;
    if (player.id === myId) {
      card.style.boxShadow = "0 0 10px var(--accent-glow)";
    }

    const avatar = document.createElement("div");
    avatar.className = "member-avatar";
    avatar.textContent = player.emoji || "P";

    const name = document.createElement("div");
    name.className = "member-name";
    name.textContent = player.name + (player.id === myId ? " (You)" : "");

    const status = document.createElement("div");
    status.className = "member-status";
    status.textContent = player.connected === false
      ? "Reconnecting..."
      : player.isSpectator
        ? "Spectator"
        : (player.isHost ? "Host" : (player.isReady ? "Ready" : "Waiting"));

    card.appendChild(avatar);
    card.appendChild(name);
    card.appendChild(status);

    if (isHost && player.id !== myId && !player.isHost) {
      const actions = document.createElement("div");
      actions.className = "member-card-actions";

      const hostBtn = document.createElement("button");
      hostBtn.type = "button";
      hostBtn.className = "member-action-btn";
      hostBtn.textContent = "Make Host";
      hostBtn.addEventListener("click", () => {
        emitWithAck("lobby:transfer-host", { code: lobbyCode, targetPlayerId: player.id });
      });

      const kickBtn = document.createElement("button");
      kickBtn.type = "button";
      kickBtn.className = "member-action-btn";
      kickBtn.textContent = "Kick";
      kickBtn.addEventListener("click", () => {
        emitWithAck("lobby:kick", { code: lobbyCode, targetPlayerId: player.id });
      });

      actions.appendChild(hostBtn);
      actions.appendChild(kickBtn);
      card.appendChild(actions);
    }

    container.appendChild(card);
  });

  updateStartButton();
  renderLobbyStatus();
}

function updateReadyButton() {
  const readyBtn = document.getElementById("btn-ready-lobby");
  if (!readyBtn) return;

  readyBtn.textContent = isReady ? "Ready" : "Mark Ready";
  readyBtn.style.borderColor = isReady ? "var(--correct)" : "var(--border)";
  readyBtn.style.color = isReady ? "var(--text-main)" : "var(--text-sub)";
}

function updateStartButton() {
  const startBtn = document.getElementById("btn-start-lobby");
  if (!startBtn || !isHost) return;

  const racers = lobbyPlayers.filter((player) => !player.isSpectator && player.connected !== false);
  const allReady = racers.every((player) => player.isHost || player.isReady);
  startBtn.disabled = racers.length < 2 || !allReady;
  startBtn.style.opacity = startBtn.disabled ? "0.55" : "1";
  startBtn.textContent = racers.length < 2 ? "Waiting for Friend" : (allReady ? "Start Race" : "Waiting Ready");
}

function renderLobbyStatus() {
  const settingsEl = document.getElementById("lobby-settings-summary");
  const readyEl = document.getElementById("lobby-ready-count");
  const privacyEl = document.getElementById("lobby-privacy-status");
  const racers = lobbyPlayers.filter((player) => !player.isSpectator && player.connected !== false);
  const readyCount = racers.filter((player) => player.isHost || player.isReady).length;

  if (settingsEl) settingsEl.textContent = `settings: ${formatFriendSettingsSummary(friendLobbySettings)}`;
  if (readyEl) readyEl.textContent = `ready: ${readyCount}/${racers.length || 1}`;
  if (privacyEl) privacyEl.textContent = `room: ${friendLobbySettings?.privacy || "open"}`;

  const chatStatus = document.getElementById("friend-chat-status");
  if (chatStatus) {
    chatStatus.textContent = friendLobbySettings?.allowSpectators === false ? "Spectators locked out" : "Spectators can chat";
  }

  const lockBtn = document.getElementById("btn-lock-lobby");
  if (lockBtn) {
    lockBtn.textContent = friendLobbySettings?.privacy === "locked" ? "Unlock Room" : "Lock Room";
  }
}

function formatFriendSettingsSummary(settings) {
  if (!settings) return "time 30s medium";
  const mode = settings.mode || "time";
  const limit = settings.limit || settings.value || (mode === "time" ? 30 : 25);
  const modeText = mode === "time" ? `${limit}s` : `${limit} ${mode}`;
  const packText = formatPackLabel(settings.pack || "standard");
  const modifiers = [
    settings.punctuation ? "punc" : null,
    settings.numbers ? "numbers" : null,
    settings.caps ? "caps" : null
  ].filter(Boolean).join(", ");
  const quoteCategory = mode === "quote" && settings.quoteCategory ? ` / ${settings.quoteCategory}` : "";
  const privacy = settings.privacy ? ` / ${settings.privacy}` : "";
  return `${mode} ${modeText} ${settings.difficulty || "medium"} / ${packText}${quoteCategory}${modifiers ? ` / ${modifiers}` : ""}${privacy}`;
}

function formatPackLabel(pack) {
  const labels = {
    standard: "english",
    "lang-hinglish": "hinglish",
    "lang-spanish": "spanish",
    "lang-french": "french",
    "lang-german": "german",
    common: "common",
    symbols: "symbols",
    programming: "js code",
    "code-c": "c code",
    "code-csharp": "c# code",
    "code-java": "java code",
    "code-python": "python code",
    "code-js": "js code",
    "code-ts": "ts code",
    "code-sql": "sql code"
  };
  return labels[pack] || "english";
}

function leaveLobby() {
  if (lobbyCode && multiplayerSocket?.connected) {
    multiplayerSocket.emit("lobby:leave", { code: lobbyCode });
  }

  resetFriendLobbyState();
}

function resetFriendLobbyState() {
  if (friendRaceEngine) {
    friendRaceEngine.stopTimer();
    friendRaceEngine = null;
  }

  enableTabs(true);

  isHost = false;
  lobbyCode = "";
  isReady = false;
  isSpectator = false;
  lobbyPlayers = [];
  friendLobbySettings = null;
  friendChatMessages = [];
  friendRaceFinished = false;
  friendRaceCompleted = false;
  pendingFriendResult = null;
  if (pendingFriendRankTimer) {
    clearTimeout(pendingFriendRankTimer);
    pendingFriendRankTimer = null;
  }
  clearCountdown("friend-race-countdown");

  resetFriendLobbyScreen();
}

function resetFriendLobbyScreen() {
  document.getElementById("friend-menu").style.display = "block";
  document.getElementById("friend-lobby").style.display = "none";
  document.getElementById("friend-race").style.display = "none";
  document.getElementById("arena-friend").style.display = "block";
  document.querySelector("#friend-menu .lobby-options").style.display = "flex";
  document.getElementById("join-lobby-form").style.display = "none";
  renderFriendChatHistory();
}

function enableTabs(enable) {
  const tabs = document.querySelectorAll(".nav-tabs button");
  tabs.forEach((tab) => {
    tab.disabled = !enable;
    tab.style.opacity = enable ? "1" : "0.5";
    tab.style.pointerEvents = enable ? "auto" : "none";
  });
}

// ----------------------------------------------------
// ACTIVE FRIEND RACE CONTROLLER
// ----------------------------------------------------
function startFriendRace(words, timeLimit, difficulty = "medium", mode = "time", startAt = null) {
  if (!Array.isArray(words) || words.length === 0) {
    notify("Race could not start because no words were received.");
    return;
  }

  window.switchTab?.("view-friend");

  if (isSpectator) {
    startSpectatorRace({ words, timeLimit, difficulty, mode, players: lobbyPlayers });
    return;
  }

  document.getElementById("friend-lobby").style.display = "none";
  document.getElementById("friend-race").style.display = "block";
  document.getElementById("arena-friend").style.display = "block";
  enableTabs(false);

  friendRaceFinished = false;
  friendRaceCompleted = false;
  pendingFriendResult = null;
  if (pendingFriendRankTimer) {
    clearTimeout(pendingFriendRankTimer);
    pendingFriendRankTimer = null;
  }

  lobbyPlayers.filter((player) => !player.isSpectator).forEach((player) => {
    player.percentage = 0;
    player.wpm = 0;
    player.acc = 0;
    player.time = 0;
    player.finished = false;
    player.rank = null;
  });

  renderRaceLanes("friend-tracks", lobbyPlayers.filter((player) => !player.isSpectator));

  friendRaceEngine = new window.TypingEngine({
    containerId: "words-container-friend",
    caretId: "caret-friend",
    inputId: "typing-input-friend",
    focusOverlayId: "focus-overlay-friend",
    timerId: "hud-timer-friend",
    wpmId: "hud-wpm-friend",
    accId: "hud-acc-friend",
    tooltipContainerId: "tooltip-friend",
    tooltipWordId: "tooltip-word-friend",
    tooltipTextId: "tooltip-text-friend",
    onProgress: (percentage, wpm) => {
      updatePlayerRaceState(myId, percentage, wpm);
      if (multiplayerSocket?.connected && lobbyCode) {
        multiplayerSocket.emit("race:progress", {
          code: lobbyCode,
          percentage,
          wpm
        });
      }
    },
    onComplete: (stats) => {
      finishFriendRace(stats);
    }
  });

  friendRaceEngine.init(words, timeLimit, mode || "time", difficulty);
  if (startAt && startAt > Date.now()) {
    runCountdown("friend-race-countdown", startAt, () => {
      friendRaceEngine?.startTest();
    });
  } else {
    friendRaceEngine.startTest();
  }
}

function startSpectatorRace(payload) {
  window.switchTab?.("view-friend");
  document.getElementById("friend-lobby").style.display = "none";
  document.getElementById("friend-race").style.display = "block";
  document.getElementById("arena-friend").style.display = "none";
  enableTabs(true);
  const racers = (payload.players || lobbyPlayers).filter((player) => !player.isSpectator);
  renderRaceLanes("friend-tracks", racers);
  if (payload.startAt && payload.startAt > Date.now()) {
    runCountdown("friend-race-countdown", payload.startAt, () => {});
  }
  notify("Joined as spectator. The current race is already running.");
}

function finishFriendRace(stats) {
  if (friendRaceFinished) return;
  friendRaceFinished = true;

  const progress = friendRaceEngine?.mode === "time" ? getPlayerProgress(lobbyPlayers, myId) : 100;
  const finalStats = {
    wpm: stats.wpm,
    acc: stats.accuracy,
    time: stats.time,
    progress
  };

  const fallbackRank = calculateScoreRank([
    ...lobbyPlayers.map((player) => ({
      id: player.id,
      wpm: player.id === myId ? finalStats.wpm : player.wpm || 0,
      acc: player.id === myId ? finalStats.acc : player.acc || 0,
      progress: player.id === myId ? finalStats.progress : player.percentage || 0,
      time: player.id === myId ? finalStats.time : player.time || 0
    }))
  ], myId);

  pendingFriendResult = {
    stats,
    finalStats,
    fallbackRank,
    shown: false
  };

  if (!multiplayerSocket?.connected || !lobbyCode) {
    showPendingFriendResult(fallbackRank);
    return;
  }

  multiplayerSocket.timeout(5000).emit("race:finished", {
    code: lobbyCode,
    stats: finalStats
  }, (error, response) => {
    if (!error && response?.ok && response.final && response.rank) {
      showPendingFriendResult(response.rank);
      return;
    }

    if (error || !response?.ok) {
      showPendingFriendResult(fallbackRank);
      return;
    }

    if (pendingFriendRankTimer) clearTimeout(pendingFriendRankTimer);
    pendingFriendRankTimer = setTimeout(() => {
      showPendingFriendResult(fallbackRank);
    }, 6500);
  });
}

function handleFriendRankings(payload) {
  const rankings = Array.isArray(payload?.rankings) ? payload.rankings : [];
  if (rankings.length === 0) return;

  applyRankingsToPlayers(lobbyPlayers, rankings);
  friendRaceCompleted = true;

  const myRanking = rankings.find((item) => item.playerId === myId);
  if (myRanking) {
    if (!pendingFriendResult && friendRaceEngine && !friendRaceEngine.isFinished) {
      friendRaceEngine.finishTest();
    }
    showPendingFriendResult(myRanking.rank);
  }
}

function showPendingFriendResult(rank) {
  if (!pendingFriendResult || pendingFriendResult.shown) return;

  pendingFriendResult.shown = true;
  friendRaceCompleted = true;
  if (pendingFriendRankTimer) {
    clearTimeout(pendingFriendRankTimer);
    pendingFriendRankTimer = null;
  }

  markPlayerFinished(myId, {
    ...pendingFriendResult.finalStats,
    rank
  }, { silent: true });

  const resultStats = pendingFriendResult.stats;
  pendingFriendResult = null;

  setTimeout(() => {
    enableTabs(true);
    window.showResults(resultStats, "friend", rank);
  }, 800);
}

function renderRaceLanes(containerId, racers) {
  const container = document.getElementById(containerId);
  container.innerHTML = "";

  racers.forEach((racer) => {
    const lane = document.createElement("div");
    lane.className = "race-lane";
    lane.id = `lane-${racer.id}`;

    const label = document.createElement("div");
    label.className = "lane-player-name";
    label.textContent = racer.name + (racer.id === myId ? " (You)" : "");

    const track = document.createElement("div");
    track.className = "lane-track";

    const progress = document.createElement("div");
    progress.className = "lane-progress-bar";
    progress.id = `progress-bar-${racer.id}`;

    const runner = document.createElement("div");
    runner.className = "lane-runner";
    runner.id = `runner-${racer.id}`;
    runner.textContent = racer.emoji || ">";

    const wpmLabel = document.createElement("div");
    wpmLabel.className = "lane-wpm";
    wpmLabel.id = `wpm-label-${racer.id}`;
    wpmLabel.textContent = "0 WPM";

    track.appendChild(progress);
    track.appendChild(runner);
    lane.appendChild(label);
    lane.appendChild(track);
    lane.appendChild(wpmLabel);
    container.appendChild(lane);
  });
}

function updatePlayerRaceState(playerId, percentage, wpm) {
  updateRaceLaneUI(playerId, percentage, wpm);

  const player = lobbyPlayers.find((item) => item.id === playerId);
  if (player) {
    player.percentage = percentage;
    player.wpm = wpm;
  }
}

function updateRaceLaneUI(playerId, percentage, wpm) {
  const safePercentage = Math.max(0, Math.min(100, Number(percentage) || 0));
  const pBar = document.getElementById(`progress-bar-${playerId}`);
  const runner = document.getElementById(`runner-${playerId}`);
  const wLabel = document.getElementById(`wpm-label-${playerId}`);

  if (pBar) pBar.style.width = `${safePercentage}%`;
  if (runner) runner.style.left = `${safePercentage}%`;
  if (wLabel) wLabel.textContent = `${Math.round(Number(wpm) || 0)} WPM`;
}

function markPlayerFinished(playerId, stats, options = {}) {
  const player = lobbyPlayers.find((item) => item.id === playerId);
  if (player) {
    player.finished = true;
    player.wpm = stats?.wpm || player.wpm || 0;
    player.acc = stats?.acc || player.acc || 0;
    player.time = stats?.time || player.time || 0;
    player.percentage = Math.max(player.percentage || 0, stats?.progress || 0);
    player.rank = stats?.rank || player.rank;
  }

  markLaneFinished(playerId, stats);

  if (!options.silent && player) {
    notify(`${player.name} finished with ${stats?.wpm || 0} WPM.`);
  }
}

function markLaneFinished(playerId, stats) {
  const wLabel = document.getElementById(`wpm-label-${playerId}`);
  if (wLabel) {
    const isInactive = (stats?.wpm || 0) === 0 && (stats?.progress || 0) === 0;
    wLabel.textContent = isInactive ? "Inactive" : `Fin: ${stats?.wpm || 0} WPM`;
    wLabel.style.color = isInactive ? "var(--error)" : "var(--correct)";
  }

  if (Number.isFinite(Number(stats?.progress))) {
    updateRaceLaneUI(playerId, stats.progress, stats?.wpm || 0);
  }
}

// ----------------------------------------------------
// PUBLIC MULTIPLAYER MATCH (LIVE QUEUE + FALLBACK RACERS)
// ----------------------------------------------------
class BotRacer {
  constructor(id, name, targetWpm, marker) {
    this.id = id;
    this.name = name;
    this.targetWpm = targetWpm;
    this.emoji = marker;
    this.percentage = 0;
    this.wpm = 0;
    this.finished = false;
    this.totalTypedChars = 0;
    this.loopInterval = null;
  }

  start(totalTestChars, timeLimit, onTick, onFinish) {
    this.percentage = 0;
    this.wpm = 0;
    this.finished = false;
    this.totalTypedChars = 0;

    const charsPerSec = (this.targetWpm * 5) / 60;
    let timeElapsed = 0;

    this.loopInterval = setInterval(() => {
      if (this.finished) return;

      timeElapsed += 0.2;

      if (Math.random() > 0.08) {
        const variance = (Math.random() * 0.4) - 0.2;
        const charsTyped = (0.2 * charsPerSec) * (1 + variance);
        this.totalTypedChars += charsTyped;

        this.percentage = Math.min(100, Math.round((this.totalTypedChars / totalTestChars) * 100));
        const mins = timeElapsed / 60;
        this.wpm = mins > 0 ? Math.round((this.totalTypedChars / 5) / mins) : this.targetWpm;
        this.wpm = Math.max(Math.round(this.targetWpm * 0.6), Math.min(Math.round(this.targetWpm * 1.4), this.wpm));

        onTick(this.id, this.percentage, this.wpm);
      }

      if (this.percentage >= 100) {
        this.percentage = 100;
        this.finished = true;
        clearInterval(this.loopInterval);
        onFinish(this.id, this.wpm);
      }
    }, 200);
  }

  stop() {
    if (this.loopInterval) clearInterval(this.loopInterval);
  }
}

function initRandomMatchmakerEvents() {
  const btnStartMatch = document.getElementById("btn-start-matchmaking");
  const btnCancelMatch = document.getElementById("btn-cancel-matchmaking");
  const mobileFocusBtn = document.getElementById("mobile-focus-random");

  btnStartMatch.addEventListener("click", () => {
    const name = document.getElementById("random-player-name").value.trim();
    if (!name) {
      notify("Please enter a username to start.");
      return;
    }

    myName = name;
    localStorage.setItem("aerotype-username", myName);
    startMatchmaking();
  });

  btnCancelMatch.addEventListener("click", () => {
    cancelMatchmaking();
  });

  mobileFocusBtn?.addEventListener("click", () => {
    randomRaceEngine?.focus();
  });
}

function startMatchmaking() {
  cleanupRandomRaceState();

  if (!myId) {
    myId = `player-${Math.random().toString(36).slice(2, 11)}`;
  }

  document.getElementById("random-menu").style.display = "none";
  document.getElementById("random-searching").style.display = "block";
  clearMatchmakingLogs();
  setMatchmakingStatus("Searching", "Matching you with active players globally...");

  const socket = ensureMultiplayerSocket({ silent: true });
  if (!socket) {
    schedulePracticeFallback("Live queue is unavailable. Practice racers will start after the live-search window.");
    return;
  }

  const settings = getCurrentRaceSettings();
  matchmakingSettingsCache = settings;
  const words = window.getRandomWords(120, settings.difficulty, settings.punctuation, {
    numbers: settings.numbers,
    caps: settings.caps,
    pack: settings.pack
  });

  addMatchmakingLog("Connecting to live queue...");

  socket.timeout(5000).emit("public:join", {
    name: myName,
    token: multiplayerSessionToken,
    difficulty: settings.difficulty,
    timeLimit: 30,
    pack: settings.pack,
    words
  }, (error, response) => {
    if (error || !response?.ok) {
      schedulePracticeFallback("Live queue is unavailable. Practice racers will start after the live-search window.");
      return;
    }

    myId = response.playerId || socket.id || myId;
    publicQueued = Boolean(response.queued);

    if (publicQueued) {
      setMatchmakingStatus("Searching", "Waiting up to 30 seconds for an online player...");
      addMatchmakingLog("Waiting up to 30 seconds for another live player...", true);
      publicQueueFallbackTimeout = setTimeout(() => {
        publicQueued = false;
        socket.emit("public:cancel");
        setMatchmakingStatus("Fallback", "No live player found. Filling the room with practice racers...");
        addMatchmakingLog("No live player found in 30 seconds. Filling room with practice racers.");
        startFallbackMatchmakingSequence(700);
      }, PUBLIC_LIVE_WAIT_MS);
    }
  });
}

function schedulePracticeFallback(message) {
  setMatchmakingStatus("Fallback", message);
  addMatchmakingLog(message);
  clearQueueFallback();
  publicQueueFallbackTimeout = setTimeout(() => {
    addMatchmakingLog("Starting practice racers.");
    startFallbackMatchmakingSequence(700);
  }, PUBLIC_LIVE_WAIT_MS);
}

function startFallbackMatchmakingSequence(initialDelay = 0) {
  clearQueueFallback();
  setMatchmakingStatus("Fallback", "No live player yet. Building a practice race instead.");

  matchmakingTimeout = setTimeout(() => {
    addMatchmakingLog("Searching for available rooms...");
  }, initialDelay + 700);

  const timeout2 = setTimeout(() => {
    addMatchmakingLog("Practice racer KeyNinja99 joined.", true);
  }, initialDelay + 1600);

  const timeout3 = setTimeout(() => {
    addMatchmakingLog("Practice racer TypoTracer joined.", true);
  }, initialDelay + 2700);

  const timeout4 = setTimeout(() => {
    addMatchmakingLog("Starting race in 3... 2... 1...");
  }, initialDelay + 3900);

  const startTimeout = setTimeout(() => {
    startRandomRace();
  }, initialDelay + 5200);

  window.queueTokens = [matchmakingTimeout, timeout2, timeout3, timeout4, startTimeout];
}

function cancelMatchmaking() {
  if (publicQueued && multiplayerSocket?.connected) {
    multiplayerSocket.emit("public:cancel");
  }

  publicQueued = false;
  clearQueueFallback();
  clearQueueTokens();
  showRandomMenu();
}

function handlePublicMatch(payload) {
  if (!payload?.matchId || !Array.isArray(payload.players)) return;

  clearQueueFallback();
  clearQueueTokens();

  publicQueued = false;
  publicOnlineMode = true;
  publicMatchId = payload.matchId;
  publicRacePlayers = payload.players;
  myId = multiplayerSocket?.id || myId;

  const rival = payload.players.find((player) => player.id !== myId);
  setMatchmakingStatus("Matched", rival ? `${rival.name} is ready. Syncing start...` : "Live player found. Syncing start...", true);
  window.playUiSound?.("match");
  addMatchmakingLog(rival ? `Matched with ${rival.name}.` : "Matched with a live player.", true);
  addMatchmakingLog("Starting live race...");

  setTimeout(() => {
    startRandomRace(payload);
  }, 900);
}

function startRandomRace(matchPayload = null) {
  window.switchTab?.("view-random");
  document.getElementById("random-searching").style.display = "none";
  document.getElementById("random-race").style.display = "block";
  enableTabs(false);

  const settings = getCurrentRaceSettings();
  const isOnlineMatch = Boolean(matchPayload?.matchId);

  publicOnlineMode = isOnlineMatch;
  publicMatchId = matchPayload?.matchId || "";
  pendingPublicResult = null;
  if (pendingPublicRankTimer) {
    clearTimeout(pendingPublicRankTimer);
    pendingPublicRankTimer = null;
  }

  botRacers.forEach((bot) => bot.stop());
  botRacers = [];

  let racersList;
  let sharedWords;
  let timeLimit;
  let difficulty;

  if (isOnlineMatch) {
    publicRacePlayers = matchPayload.players || [];
    racersList = publicRacePlayers;
    sharedWords = matchPayload.words || [];
    timeLimit = matchPayload.timeLimit || 30;
    difficulty = matchPayload.difficulty || settings.difficulty;
  } else {
    difficulty = settings.difficulty;
    const botSpeeds = getBotSpeeds(difficulty);
    botRacers = [
      new BotRacer("bot1", "KeyNinja99 (Practice)", botSpeeds.fast, getRunnerMarker(1)),
      new BotRacer("bot2", "TypoTracer (Practice)", botSpeeds.steady, getRunnerMarker(2))
    ];

    racersList = [
      { id: myId, name: myName, emoji: getRunnerMarker(0) },
      { id: botRacers[0].id, name: botRacers[0].name, emoji: botRacers[0].emoji },
      { id: botRacers[1].id, name: botRacers[1].name, emoji: botRacers[1].emoji }
    ];

    sharedWords = window.getRandomWords(120, difficulty, settings.punctuation, {
      numbers: settings.numbers,
      caps: settings.caps,
      pack: settings.pack
    });
    timeLimit = 30;
  }

  renderRaceLanes("random-tracks", racersList);

  let totalChars = 0;
  sharedWords.forEach((word) => {
    totalChars += word.word.length + 1;
  });

  randomRaceEngine = new window.TypingEngine({
    containerId: "words-container-random",
    caretId: "caret-random",
    inputId: "typing-input-random",
    focusOverlayId: "focus-overlay-random",
    timerId: "hud-timer-random",
    wpmId: "hud-wpm-random",
    accId: "hud-acc-random",
    tooltipContainerId: "tooltip-random",
    tooltipWordId: "tooltip-word-random",
    tooltipTextId: "tooltip-text-random",
    onProgress: (percentage, wpm) => {
      updateRaceLaneUI(myId, percentage, wpm);
      if (publicOnlineMode && multiplayerSocket?.connected && publicMatchId) {
        multiplayerSocket.emit("public:progress", {
          matchId: publicMatchId,
          percentage,
          wpm
        });
      }
    },
    onComplete: (stats) => {
      finishRandomRace(stats);
    }
  });

  randomRaceEngine.init(sharedWords, timeLimit, "time", difficulty);
  if (matchPayload?.startAt && matchPayload.startAt > Date.now()) {
    runCountdown("random-race-countdown", matchPayload.startAt, () => {
      randomRaceEngine?.startTest();
    });
  } else {
    randomRaceEngine.startTest();
  }

  if (!isOnlineMatch) {
    botRacers.forEach((bot) => {
      bot.start(totalChars, timeLimit,
        (botId, percentage, wpm) => updateRaceLaneUI(botId, percentage, wpm),
        (botId, finalWpm) => markLaneFinished(botId, { wpm: finalWpm })
      );
    });
  }

}

function finishRandomRace(stats) {
  if (publicOnlineMode && multiplayerSocket?.connected && publicMatchId) {
    const progress = getPlayerProgress(publicRacePlayers, myId);
    const finalStats = {
      wpm: stats.wpm,
      acc: stats.accuracy,
      time: stats.time,
      progress
    };
    const fallbackRank = calculateScoreRank(publicRacePlayers.map((player) => ({
      id: player.id,
      wpm: player.id === myId ? finalStats.wpm : player.wpm || 0,
      acc: player.id === myId ? finalStats.acc : player.acc || 0,
      progress: player.id === myId ? finalStats.progress : player.percentage || 0,
      time: player.id === myId ? finalStats.time : player.time || 0
    })), myId);

    pendingPublicResult = {
      stats,
      finalStats,
      fallbackRank,
      shown: false
    };

    multiplayerSocket.timeout(5000).emit("public:finished", {
      matchId: publicMatchId,
      stats: finalStats
    }, (error, response) => {
      if (!error && response?.ok && response.final && response.rank) {
        showPendingPublicResult(response.rank);
        return;
      }

      if (error || !response?.ok) {
        showPendingPublicResult(fallbackRank);
        return;
      }

      if (pendingPublicRankTimer) clearTimeout(pendingPublicRankTimer);
      pendingPublicRankTimer = setTimeout(() => {
        showPendingPublicResult(fallbackRank);
      }, 6500);
    });
    return;
  }

  const myRank = calculatePracticeRank(stats);
  botRacers.forEach((bot) => bot.stop());

  setTimeout(() => {
    enableTabs(true);
    window.showResults(stats, "random", myRank);
  }, 800);
}

function handlePublicRankings(payload) {
  if (payload?.matchId && payload.matchId !== publicMatchId) return;

  const rankings = Array.isArray(payload?.rankings) ? payload.rankings : [];
  if (rankings.length === 0) return;

  applyRankingsToPlayers(publicRacePlayers, rankings);

  const myRanking = rankings.find((item) => item.playerId === myId);
  if (myRanking) {
    showPendingPublicResult(myRanking.rank);
  }
}

function showPendingPublicResult(rank) {
  if (!pendingPublicResult || pendingPublicResult.shown) return;

  pendingPublicResult.shown = true;
  if (pendingPublicRankTimer) {
    clearTimeout(pendingPublicRankTimer);
    pendingPublicRankTimer = null;
  }

  markPublicPlayerFinished(myId, {
    ...pendingPublicResult.finalStats,
    rank
  }, { silent: true });

  const resultStats = pendingPublicResult.stats;
  pendingPublicResult = null;

  setTimeout(() => {
    enableTabs(true);
    window.showResults(resultStats, "random", rank);
  }, 800);
}

function calculatePracticeRank(stats) {
  const racers = [
    {
      id: myId,
      wpm: stats.wpm || 0,
      acc: stats.accuracy || 0,
      progress: getLaneProgress(myId),
      time: stats.time || 0
    },
    ...botRacers.map((bot) => ({
      id: bot.id,
      wpm: bot.wpm || 0,
      acc: 100,
      progress: bot.percentage || 0,
      time: stats.time || 0
    }))
  ];

  return calculateScoreRank(racers, myId);
}

function markPublicPlayerFinished(playerId, stats, options = {}) {
  const player = publicRacePlayers.find((item) => item.id === playerId);
  if (player) {
    player.finished = true;
    player.wpm = stats?.wpm || player.wpm || 0;
    player.acc = stats?.acc || player.acc || 0;
    player.time = stats?.time || player.time || 0;
    player.percentage = Math.max(player.percentage || 0, stats?.progress || 0);
    player.rank = stats?.rank || player.rank;
  }

  markLaneFinished(playerId, stats);

  if (!options.silent && player) {
    notify(`${player.name} finished with ${stats?.wpm || 0} WPM.`);
  }
}

function applyRankingsToPlayers(players, rankings) {
  rankings.forEach((ranking) => {
    const player = players.find((item) => item.id === ranking.playerId);
    if (!player) return;

    player.rank = ranking.rank;
    player.wpm = ranking.wpm || player.wpm || 0;
    player.acc = ranking.acc || player.acc || 0;
    player.percentage = Math.max(player.percentage || 0, ranking.progress || 0);
    player.time = ranking.time || player.time || 0;
  });
}

function getPlayerProgress(players, playerId) {
  const player = players.find((item) => item.id === playerId);
  return player?.percentage || getLaneProgress(playerId);
}

function getLaneProgress(playerId) {
  const bar = document.getElementById(`progress-bar-${playerId}`);
  if (!bar) return 0;

  const width = parseFloat(bar.style.width);
  return Number.isFinite(width) ? Math.max(0, Math.min(100, width)) : 0;
}

function calculateScoreRank(racers, playerId) {
  const sorted = [...racers].sort((a, b) => {
    const aWpm = Number(a.wpm) || 0;
    const bWpm = Number(b.wpm) || 0;
    if (bWpm !== aWpm) return bWpm - aWpm;

    const aAcc = Number(a.acc) || 0;
    const bAcc = Number(b.acc) || 0;
    if (bAcc !== aAcc) return bAcc - aAcc;

    const aProgress = Number(a.progress) || 0;
    const bProgress = Number(b.progress) || 0;
    if (bProgress !== aProgress) return bProgress - aProgress;

    const aTime = Number(a.time) || 0;
    const bTime = Number(b.time) || 0;
    return aTime - bTime;
  });

  return Math.max(1, sorted.findIndex((item) => item.id === playerId) + 1);
}

function getBotSpeeds(difficulty) {
  if (difficulty === "easy") {
    return {
      fast: Math.floor(35 + Math.random() * 8),
      steady: Math.floor(24 + Math.random() * 6)
    };
  }

  if (difficulty === "hard") {
    return {
      fast: Math.floor(82 + Math.random() * 12),
      steady: Math.floor(66 + Math.random() * 10)
    };
  }

  return {
    fast: Math.floor(60 + Math.random() * 10),
    steady: Math.floor(40 + Math.random() * 8)
  };
}

function getFriendRaceSettings() {
  const activeModeBtn = document.querySelector("[data-friend-mode].active");
  const mode = activeModeBtn ? activeModeBtn.dataset.friendMode : "time";
  const activeValueBtn = document.querySelector(`#friend-${mode}-options [data-friend-value].active`);
  const activeDiffBtn = document.querySelector("#friend-difficulty-options [data-friend-value].active");
  const puncBtn = document.getElementById("friend-punc-toggle");
  const numbersBtn = document.getElementById("friend-numbers-toggle");
  const capsBtn = document.getElementById("friend-caps-toggle");
  const spectatorBtn = document.getElementById("friend-spectators-toggle");
  const quoteCategoryBtn = document.querySelector("#friend-quote-category-options [data-friend-quote-category].active");
  const privacyBtn = document.querySelector("[data-friend-privacy].active");

  return {
    mode,
    value: activeValueBtn ? activeValueBtn.dataset.friendValue : (mode === "time" ? "30" : "25"),
    difficulty: activeDiffBtn ? activeDiffBtn.dataset.friendValue : "medium",
    pack: getSelectedFriendWordPack(),
    punctuation: puncBtn ? puncBtn.dataset.value === "on" : false,
    numbers: numbersBtn ? numbersBtn.dataset.value === "on" : false,
    caps: capsBtn ? capsBtn.dataset.value === "on" : false,
    quoteCategory: quoteCategoryBtn ? quoteCategoryBtn.dataset.friendQuoteCategory : "all",
    privacy: privacyBtn ? privacyBtn.dataset.friendPrivacy : "open",
    allowSpectators: spectatorBtn ? spectatorBtn.dataset.value === "on" : true
  };
}

function buildFriendRacePayload(settings) {
  if (settings.mode === "quote") {
    const words = window.getRandomQuoteWords(settings.value, settings.quoteCategory || "all");
    return {
      mode: "quote",
      limit: words.length,
      words
    };
  }

  if (settings.mode === "words") {
    const count = parseInt(settings.value, 10) || 25;
    return {
      mode: "words",
      limit: count,
      words: window.getRandomWords(count, settings.difficulty, settings.punctuation, {
        numbers: settings.numbers,
        caps: settings.caps,
        pack: settings.pack
      })
    };
  }

  const timeLimit = parseInt(settings.value, 10) || 30;
  return {
    mode: "time",
    limit: timeLimit,
    words: window.getRandomWords(180, settings.difficulty, settings.punctuation, {
      numbers: settings.numbers,
      caps: settings.caps,
      pack: settings.pack
    })
  };
}

function getCurrentRaceSettings() {
  const activeDiffBtn = document.querySelector("#config-difficulty-group .config-btn.active");
  const puncBtn = document.getElementById("punc-toggle");
  const numbersBtn = document.getElementById("numbers-toggle");
  const capsBtn = document.getElementById("caps-toggle");

  return {
    difficulty: activeDiffBtn ? activeDiffBtn.dataset.value : "medium",
    pack: getCurrentWordPack(),
    punctuation: puncBtn ? puncBtn.dataset.value === "on" : false,
    numbers: numbersBtn ? numbersBtn.dataset.value === "on" : false,
    caps: capsBtn ? capsBtn.dataset.value === "on" : false
  };
}

function getCurrentWordPack() {
  const activePack = document.querySelector("#config-pack-group .config-btn.active")?.dataset.pack || "standard";
  if (activePack === "multilang") return document.querySelector("#config-language-group .config-btn.active")?.dataset.languagePack || "lang-hinglish";
  if (activePack !== "programming") return activePack;
  return document.querySelector("#config-code-language-group .config-btn.active")?.dataset.codePack || "code-js";
}

function clearMatchmakingLogs() {
  const logsContainer = document.getElementById("matchmaker-logs");
  if (logsContainer) logsContainer.innerHTML = "";
}

function addMatchmakingLog(text, highlight = false) {
  const logsContainer = document.getElementById("matchmaker-logs");
  if (!logsContainer) return;

  const li = document.createElement("li");
  li.className = "match-list-item";
  li.innerHTML = `<span>${text}</span>` + (highlight ? `<span class="joined">Ready</span>` : "");
  logsContainer.appendChild(li);
}

function clearQueueTokens() {
  if (window.queueTokens) {
    window.queueTokens.forEach((token) => clearTimeout(token));
    window.queueTokens = [];
  }
}

function clearQueueFallback() {
  if (publicQueueFallbackTimeout) {
    clearTimeout(publicQueueFallbackTimeout);
    publicQueueFallbackTimeout = null;
  }
}

function cleanupRandomRaceState() {
  if (randomRaceEngine) {
    randomRaceEngine.stopTimer();
    randomRaceEngine = null;
  }

  clearQueueTokens();
  clearQueueFallback();
  botRacers.forEach((bot) => bot.stop());
  botRacers = [];
  publicOnlineMode = false;
  publicMatchId = "";
  publicRacePlayers = [];
  pendingPublicResult = null;
  clearCountdown("random-race-countdown");
  if (pendingPublicRankTimer) {
    clearTimeout(pendingPublicRankTimer);
    pendingPublicRankTimer = null;
  }
}

function showRandomMenu() {
  document.getElementById("random-menu").style.display = "block";
  document.getElementById("random-searching").style.display = "none";
  document.getElementById("random-race").style.display = "none";
  setMatchmakingStatus("Searching", "Matching you with active players globally...");
}

function requestMultiplayerRematch(gameType) {
  if (gameType === "friend") {
    window.switchTab?.("view-friend");
    if (!lobbyCode) return;

    if (!isHost) {
      notify("The host can start the rematch once everyone is back in the lobby.");
      return;
    }

    const settings = friendLobbySettings || getFriendRaceSettings();
    const racePayload = buildFriendRacePayload(settings);
    emitWithAck("lobby:rematch", {
      code: lobbyCode,
      words: racePayload.words,
      timeLimit: racePayload.limit,
      limit: racePayload.limit,
      mode: racePayload.mode,
      difficulty: settings.difficulty
    });
    return;
  }

  window.switchTab?.("view-random");
  document.getElementById("random-player-name").value = myName || localStorage.getItem("aerotype-username") || "";
  startMatchmaking();
}

// Export initialization functions to window scope for switching views
window.initFriendLobby = () => {
  if (!lobbyCode) {
    resetFriendLobbyScreen();
    return;
  }

  if (!friendRaceEngine || friendRaceEngine.isFinished) {
    if (friendRaceEngine) {
      friendRaceEngine.stopTimer();
      friendRaceEngine = null;
    }

    enableTabs(true);
    showLobbyView();
  }
};

window.initRandomMatchmaker = () => {
  if (publicQueued && multiplayerSocket?.connected) {
    multiplayerSocket.emit("public:cancel");
  }

  publicQueued = false;
  cleanupRandomRaceState();
  enableTabs(true);
  showRandomMenu();

  document.getElementById("random-player-name").value = localStorage.getItem("aerotype-username") || "";
};
window.requestMultiplayerRematch = requestMultiplayerRematch;
