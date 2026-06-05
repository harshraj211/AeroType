const express = require("express");
const fs = require("fs");
const http = require("http");
const path = require("path");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const lobbies = new Map();
const publicQueue = [];
const publicMatches = new Map();
const RECONNECT_GRACE_MS = 20000;
const RACE_COUNTDOWN_MS = 3500;
const MAX_CHAT_HISTORY = 80;
const DAILY_BOARD_FILE = path.join(__dirname, "daily-challenge-board.json");
const DAILY_BOARD_LIMIT = 20;
const INDEX_FILE = path.join(__dirname, "index.html");

app.set("trust proxy", true);
app.use(express.json({ limit: "100kb" }));

app.get("/health", (req, res) => {
  res.json({
    ok: true,
    lobbies: lobbies.size,
    publicQueue: publicQueue.length,
    publicMatches: publicMatches.size
  });
});

app.get("/robots.txt", (req, res) => {
  const origin = getRequestOrigin(req);
  res.type("text/plain").send(
    [
      "User-agent: *",
      "Allow: /",
      "",
      `Sitemap: ${origin}/sitemap.xml`
    ].join("\n")
  );
});

app.get("/sitemap.xml", (req, res) => {
  const origin = getRequestOrigin(req);
  const lastModified = fs.statSync(INDEX_FILE).mtime.toISOString();
  const xml = [
    "<?xml version=\"1.0\" encoding=\"UTF-8\"?>",
    "<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">",
    "  <url>",
    `    <loc>${escapeXml(`${origin}/`)}</loc>`,
    `    <lastmod>${lastModified}</lastmod>`,
    "    <changefreq>daily</changefreq>",
    "    <priority>1.0</priority>",
    "  </url>",
    "</urlset>"
  ].join("\n");

  res.type("application/xml").send(xml);
});

app.get(["/", "/index.html"], (req, res) => {
  renderIndex(req, res);
});

app.get("/api/daily-challenge", (req, res) => {
  const key = sanitizeDailyChallengeKey(req.query?.key);
  if (!key) {
    res.status(400).json({ ok: false, error: "Invalid challenge key." });
    return;
  }

  res.set("Cache-Control", "no-store");
  res.json({
    ok: true,
    key,
    entries: getDailyLeaderboardEntries(key)
  });
});

app.post("/api/daily-challenge/submit", (req, res) => {
  const key = sanitizeDailyChallengeKey(req.body?.key);
  if (!key) {
    res.status(400).json({ ok: false, error: "Invalid challenge key." });
    return;
  }

  const entry = sanitizeDailyLeaderboardEntry(req.body);
  if (entry.wpm <= 0) {
    res.status(400).json({ ok: false, error: "Score must be greater than zero." });
    return;
  }

  const entries = upsertDailyLeaderboardEntry(key, entry);
  res.set("Cache-Control", "no-store");
  res.json({
    ok: true,
    key,
    entries
  });
});

app.use(express.static(__dirname, { index: false }));

app.use((req, res) => {
  renderIndex(req, res);
});

io.on("connection", (socket) => {
  socket.on("session:resume", (payload, ack) => {
    const token = cleanToken(payload?.token);
    if (!token) {
      sendAck(ack, { ok: false, error: "Missing session token." });
      return;
    }

    const lobbyResume = resumeLobbyPlayer(socket, token, payload?.lobbyCode, payload?.name);
    if (lobbyResume) {
      sendAck(ack, { ok: true, type: "friend", ...lobbyResume });
      return;
    }

    const publicResume = resumePublicPlayer(socket, token);
    if (publicResume) {
      sendAck(ack, { ok: true, type: "public", match: publicResume });
      return;
    }

    sendAck(ack, { ok: false, error: "No reconnectable session was found." });
  });

  socket.on("lobby:create", (payload, ack) => {
    cleanupPublicState(socket);
    removeFromFriendLobby(socket, { notify: false });

    const code = generateLobbyCode();
    const player = makePlayer(socket.id, cleanName(payload?.name || "Host"), true, 0, cleanToken(payload?.token));
    const lobby = {
      code,
      hostId: socket.id,
      players: new Map([[socket.id, player]]),
      started: false,
      finishedOrder: [],
      rankingsFinalized: false,
      raceTimer: null,
      settings: sanitizeLobbySettings(payload?.settings),
      currentRace: null,
      chatHistory: [],
      createdAt: Date.now()
    };

    lobbies.set(code, lobby);
    socket.join(code);
    socket.data.lobbyCode = code;

    sendAck(ack, {
      ok: true,
      lobbyCode: code,
      playerId: socket.id,
      players: snapshotPlayers(lobby.players),
      settings: lobby.settings,
      chatHistory: lobby.chatHistory
    });
    emitLobbyPlayers(lobby);
  });

  socket.on("lobby:join", (payload, ack) => {
    cleanupPublicState(socket);
    removeFromFriendLobby(socket, { notify: false });

    const code = normalizeCode(payload?.code);
    const lobby = lobbies.get(code);

    if (!lobby) {
      sendAck(ack, { ok: false, error: "Lobby not found. Check the 6-digit code." });
      return;
    }

    if (lobby.settings.privacy === "locked") {
      sendAck(ack, { ok: false, error: "This room is locked by the host." });
      return;
    }

    const player = makePlayer(socket.id, cleanName(payload?.name || "Player"), false, lobby.players.size, cleanToken(payload?.token));
    if (lobby.started) {
      if (lobby.settings.allowSpectators === false) {
        sendAck(ack, { ok: false, error: "This race is already running and spectators are disabled." });
        return;
      }
      player.isSpectator = true;
      player.isReady = true;
    }
    lobby.players.set(socket.id, player);
    socket.join(code);
    socket.data.lobbyCode = code;

    sendAck(ack, {
      ok: true,
      lobbyCode: code,
      playerId: socket.id,
      players: snapshotPlayers(lobby.players),
      settings: lobby.settings,
      spectator: player.isSpectator,
      race: lobby.currentRace,
      chatHistory: lobby.chatHistory
    });

    emitLobbyPlayers(lobby);
    if (player.isSpectator && lobby.currentRace) {
      socket.emit("race:spectate", {
        ...lobby.currentRace,
        players: snapshotPlayers(lobby.players)
      });
    }
    socket.to(code).emit("lobby:notice", { message: `${player.name} joined the lobby.` });
  });

  socket.on("lobby:update-player", (payload, ack) => {
    const lobby = getSocketLobby(socket);
    const player = lobby?.players.get(socket.id);

    if (!lobby || !player) {
      sendAck(ack, { ok: false, error: "You are not in a lobby." });
      return;
    }

    player.name = cleanName(payload?.name || player.name);
    sendAck(ack, { ok: true, player: publicPlayer(player) });
    emitLobbyPlayers(lobby);
  });

  socket.on("lobby:ready", (payload, ack) => {
    const lobby = getSocketLobby(socket);
    const player = lobby?.players.get(socket.id);

    if (!lobby || !player) {
      sendAck(ack, { ok: false, error: "You are not in a lobby." });
      return;
    }

    player.isReady = player.isHost ? true : Boolean(payload?.isReady);
    sendAck(ack, { ok: true, isReady: player.isReady });
    emitLobbyPlayers(lobby);
  });

  socket.on("lobby:update-settings", (payload, ack) => {
    const lobby = getSocketLobby(socket);
    if (!lobby) {
      sendAck(ack, { ok: false, error: "You are not in a lobby." });
      return;
    }

    if (lobby.hostId !== socket.id) {
      sendAck(ack, { ok: false, error: "Only the host can change lobby settings." });
      return;
    }

    lobby.settings = sanitizeLobbySettings({
      ...lobby.settings,
      ...payload?.settings
    });
    sendAck(ack, { ok: true, settings: lobby.settings });
    emitLobbyPlayers(lobby);
  });

  socket.on("lobby:chat", (payload, ack) => {
    const lobby = getSocketLobby(socket);
    const player = lobby?.players.get(socket.id);

    if (!lobby || !player) {
      sendAck(ack, { ok: false, error: "You are not in a lobby." });
      return;
    }

    const message = cleanChatMessage(payload?.message);
    if (!message) {
      sendAck(ack, { ok: false, error: "Message cannot be empty." });
      return;
    }

    const entry = pushLobbyChat(lobby, {
      author: player.name,
      message,
      createdAt: Date.now(),
      system: false
    });
    io.to(lobby.code).emit("lobby:chat", entry);
    sendAck(ack, { ok: true });
  });

  socket.on("lobby:transfer-host", (payload, ack) => {
    const lobby = getSocketLobby(socket);
    if (!lobby) {
      sendAck(ack, { ok: false, error: "You are not in a lobby." });
      return;
    }

    if (lobby.hostId !== socket.id) {
      sendAck(ack, { ok: false, error: "Only the host can transfer host status." });
      return;
    }

    const targetPlayer = lobby.players.get(payload?.targetPlayerId);
    if (!targetPlayer) {
      sendAck(ack, { ok: false, error: "Target player not found." });
      return;
    }

    const currentHost = lobby.players.get(socket.id);
    if (currentHost) currentHost.isHost = false;
    targetPlayer.isHost = true;
    targetPlayer.isReady = true;
    lobby.hostId = targetPlayer.id;
    emitLobbyPlayers(lobby);
    io.to(lobby.code).emit("lobby:notice", { message: `${targetPlayer.name} is now the host.` });
    sendAck(ack, { ok: true });
  });

  socket.on("lobby:kick", (payload, ack) => {
    const lobby = getSocketLobby(socket);
    if (!lobby) {
      sendAck(ack, { ok: false, error: "You are not in a lobby." });
      return;
    }

    if (lobby.hostId !== socket.id) {
      sendAck(ack, { ok: false, error: "Only the host can remove players." });
      return;
    }

    const targetPlayer = lobby.players.get(payload?.targetPlayerId);
    if (!targetPlayer || targetPlayer.isHost) {
      sendAck(ack, { ok: false, error: "Target player could not be removed." });
      return;
    }

    removePlayerById(lobby, targetPlayer.id, { kicked: true, reason: "You were removed from the lobby." });
    sendAck(ack, { ok: true });
  });

  socket.on("lobby:start", (payload, ack) => {
    const lobby = getSocketLobby(socket);

    if (!lobby) {
      sendAck(ack, { ok: false, error: "You are not in a lobby." });
      return;
    }

    if (lobby.hostId !== socket.id) {
      sendAck(ack, { ok: false, error: "Only the host can start the race." });
      return;
    }

    const launched = launchFriendRace(lobby, payload);
    if (!launched.ok) {
      sendAck(ack, launched);
      return;
    }

    sendAck(ack, { ok: true });
  });

  socket.on("lobby:rematch", (payload, ack) => {
    const lobby = getSocketLobby(socket);
    if (!lobby) {
      sendAck(ack, { ok: false, error: "You are not in a lobby." });
      return;
    }

    if (lobby.hostId !== socket.id) {
      sendAck(ack, { ok: false, error: "Only the host can start a rematch." });
      return;
    }

    const launched = launchFriendRace(lobby, payload);
    sendAck(ack, launched.ok ? { ok: true } : launched);
  });

  socket.on("race:progress", (payload) => {
    const lobby = getSocketLobby(socket);
    const player = lobby?.players.get(socket.id);

    if (!lobby || !player || player.isSpectator) return;

    player.percentage = clampNumber(payload?.percentage, 0, 100, 0);
    player.wpm = clampNumber(payload?.wpm, 0, 400, 0);

    socket.to(lobby.code).emit("race:progress", {
      playerId: socket.id,
      percentage: player.percentage,
      wpm: player.wpm
    });
  });

  socket.on("race:finished", (payload, ack) => {
    const lobby = getSocketLobby(socket);
    const player = lobby?.players.get(socket.id);

    if (!lobby || !player || player.isSpectator) {
      sendAck(ack, { ok: false, error: "You are not in a race." });
      return;
    }

    const stats = sanitizeStats(payload?.stats);
    finishPlayer(lobby.finishedOrder, player, stats);

    io.to(lobby.code).emit("race:finished", {
      playerId: socket.id,
      stats: {
        ...stats,
        rank: player.rank
      }
    });

    if ([...lobby.players.values()].filter((p) => !p.isSpectator).every((p) => p.finished)) {
      finalizeFriendRankings(lobby);
    }

    sendAck(ack, {
      ok: true,
      rank: player.rank,
      final: lobby.rankingsFinalized
    });
  });

  socket.on("lobby:leave", (payload, ack) => {
    removeFromFriendLobby(socket, { notify: true });
    sendAck(ack, { ok: true });
  });

  socket.on("public:join", (payload, ack) => {
    removeFromFriendLobby(socket, { notify: false });
    cleanupPublicState(socket);

    const player = {
      id: socket.id,
      name: cleanName(payload?.name || "Player"),
      token: cleanToken(payload?.token),
      words: sanitizeWords(payload?.words),
      timeLimit: clampNumber(payload?.timeLimit, 15, 120, 30),
      difficulty: cleanDifficulty(payload?.difficulty),
      pack: cleanPack(payload?.pack),
      connected: true,
      disconnectTimer: null
    };

    const opponent = shiftWaitingPublicPlayer(socket.id);
    if (!opponent) {
      publicQueue.push(player);
      socket.data.publicQueued = true;
      sendAck(ack, { ok: true, queued: true, playerId: socket.id });
      socket.emit("public:queue", { position: publicQueue.length });
      return;
    }

    const opponentSocket = io.sockets.sockets.get(opponent.id);
    if (!opponentSocket) {
      publicQueue.push(player);
      socket.data.publicQueued = true;
      sendAck(ack, { ok: true, queued: true, playerId: socket.id });
      socket.emit("public:queue", { position: publicQueue.length });
      return;
    }

    const match = createPublicMatch(opponentSocket, opponent, socket, player);
    sendAck(ack, { ok: true, queued: false, playerId: socket.id, matchId: match.id });
  });

  socket.on("public:cancel", (payload, ack) => {
    cleanupPublicState(socket);
    sendAck(ack, { ok: true });
  });

  socket.on("public:progress", (payload) => {
    const match = getPublicMatch(socket, payload?.matchId);
    const player = match?.players.get(socket.id);

    if (!match || !player) return;

    player.percentage = clampNumber(payload?.percentage, 0, 100, 0);
    player.wpm = clampNumber(payload?.wpm, 0, 400, 0);

    socket.to(match.id).emit("public:progress", {
      playerId: socket.id,
      percentage: player.percentage,
      wpm: player.wpm
    });
  });

  socket.on("public:finished", (payload, ack) => {
    const match = getPublicMatch(socket, payload?.matchId);
    const player = match?.players.get(socket.id);

    if (!match || !player) {
      sendAck(ack, { ok: false, error: "Public match not found." });
      return;
    }

    const stats = sanitizeStats(payload?.stats);
    finishPlayer(match.finishedOrder, player, stats);

    io.to(match.id).emit("public:finished", {
      playerId: socket.id,
      stats: {
        ...stats,
        rank: player.rank
      }
    });

    if ([...match.players.values()].every((p) => p.finished)) {
      finalizePublicRankings(match);
    }

    sendAck(ack, {
      ok: true,
      rank: player.rank,
      final: match.rankingsFinalized
    });
  });

  socket.on("disconnect", () => {
    markPublicDisconnected(socket);
    markFriendDisconnected(socket);
  });
});

function makePlayer(id, name, isHost, markerIndex, token = "") {
  return {
    id,
    token,
    name,
    isReady: isHost,
    isHost,
    percentage: 0,
    wpm: 0,
    acc: 0,
    time: 0,
    rank: null,
    finished: false,
    finalStats: null,
    isSpectator: false,
    connected: true,
    disconnectTimer: null,
    emoji: getRunnerMarker(markerIndex)
  };
}

function publicPlayer(player) {
  return {
    id: player.id,
    name: player.name,
    connected: player.connected !== false,
    isReady: Boolean(player.isReady),
    isHost: Boolean(player.isHost),
    percentage: player.percentage || 0,
    wpm: player.wpm || 0,
    rank: player.rank || null,
    finished: Boolean(player.finished),
    isSpectator: Boolean(player.isSpectator),
    emoji: player.emoji || ">"
  };
}

function snapshotPlayers(playersMap) {
  return [...playersMap.values()].map(publicPlayer);
}

function emitLobbyPlayers(lobby) {
  io.to(lobby.code).emit("lobby:players", snapshotPlayers(lobby.players));
  io.to(lobby.code).emit("lobby:settings", lobby.settings);
}

function getSocketLobby(socket) {
  const code = socket.data.lobbyCode;
  return code ? lobbies.get(code) : null;
}

function clearPlayerDisconnectTimer(player) {
  if (player?.disconnectTimer) {
    clearTimeout(player.disconnectTimer);
    player.disconnectTimer = null;
  }
}

function pushLobbyChat(lobby, entry) {
  if (!lobby.chatHistory) {
    lobby.chatHistory = [];
  }
  lobby.chatHistory.push(entry);
  if (lobby.chatHistory.length > MAX_CHAT_HISTORY) {
    lobby.chatHistory = lobby.chatHistory.slice(-MAX_CHAT_HISTORY);
  }
  return entry;
}

function removePlayerById(lobby, playerId, options = {}) {
  if (!lobby) return;

  const leavingPlayer = lobby.players.get(playerId);
  if (!leavingPlayer) return;

  clearPlayerDisconnectTimer(leavingPlayer);
  const wasHost = playerId === lobby.hostId;
  lobby.players.delete(playerId);

  const targetSocket = options.socket || io.sockets.sockets.get(playerId);
  if (targetSocket) {
    targetSocket.leave(lobby.code);
    targetSocket.data.lobbyCode = null;
  }

  if (options.kicked && targetSocket) {
    targetSocket.emit("lobby:closed", { reason: options.reason || "You were removed from the lobby." });
  }

  if (wasHost || lobby.players.size === 0) {
    if (lobby.raceTimer) {
      clearTimeout(lobby.raceTimer);
      lobby.raceTimer = null;
    }

    io.to(lobby.code).emit("lobby:closed", {
      reason: wasHost ? (options.reason || "Host closed the lobby.") : "Lobby closed."
    });

    for (const remainingId of lobby.players.keys()) {
      const otherSocket = io.sockets.sockets.get(remainingId);
      if (otherSocket) {
        otherSocket.leave(lobby.code);
        otherSocket.data.lobbyCode = null;
      }
    }

    lobbies.delete(lobby.code);
    return;
  }

  emitLobbyPlayers(lobby);
  if (options.notify !== false) {
    io.to(lobby.code).emit("lobby:notice", { message: `${leavingPlayer.name} left the lobby.` });
  }
}

function markFriendDisconnected(socket) {
  const lobby = getSocketLobby(socket);
  if (!lobby) return;

  const player = lobby.players.get(socket.id);
  if (!player) return;

  socket.leave(lobby.code);
  socket.data.lobbyCode = null;
  player.connected = false;
  clearPlayerDisconnectTimer(player);
  pushLobbyChat(lobby, {
    author: "Room",
    message: `${player.name} disconnected. Waiting for them to reconnect...`,
    createdAt: Date.now(),
    system: true
  });
  io.to(lobby.code).emit("lobby:chat", lobby.chatHistory[lobby.chatHistory.length - 1]);
  emitLobbyPlayers(lobby);

  player.disconnectTimer = setTimeout(() => {
    removePlayerById(lobby, player.id, {
      notify: true,
      reason: player.isHost ? "Host disconnected." : undefined
    });
  }, RECONNECT_GRACE_MS);
}

function resumeLobbyPlayer(socket, token, requestedCode, requestedName) {
  const normalizedCode = requestedCode ? normalizeCode(requestedCode) : "";
  for (const lobby of lobbies.values()) {
    if (normalizedCode && lobby.code !== normalizedCode) continue;

    const existingEntry = [...lobby.players.entries()].find(([, player]) => player.token === token && player.connected === false);
    if (!existingEntry) continue;

    const [oldId, player] = existingEntry;
    clearPlayerDisconnectTimer(player);
    lobby.players.delete(oldId);
    player.id = socket.id;
    player.name = cleanName(requestedName || player.name);
    player.connected = true;
    lobby.players.set(socket.id, player);

    if (lobby.hostId === oldId) {
      lobby.hostId = socket.id;
    }
    lobby.finishedOrder = lobby.finishedOrder.map((id) => (id === oldId ? socket.id : id));

    socket.join(lobby.code);
    socket.data.lobbyCode = lobby.code;
    emitLobbyPlayers(lobby);

    return {
      lobbyCode: lobby.code,
      playerId: socket.id,
      players: snapshotPlayers(lobby.players),
      settings: lobby.settings,
      spectator: player.isSpectator,
      race: lobby.currentRace,
      chatHistory: lobby.chatHistory || []
    };
  }

  return null;
}

function launchFriendRace(lobby, payload) {
  const racers = [...lobby.players.values()].filter((player) => !player.isSpectator && player.connected !== false);
  if (racers.length < 2) {
    return { ok: false, error: "Waiting for at least one friend to join." };
  }

  const allReady = racers.every((player) => player.isHost || player.isReady);
  if (!allReady) {
    return { ok: false, error: "Waiting for everyone to get ready." };
  }

  const words = sanitizeWords(payload?.words);
  if (words.length === 0) {
    return { ok: false, error: "No race words were sent." };
  }

  const raceMode = cleanRaceMode(payload?.mode);
  const raceLimit = raceMode === "time"
    ? clampNumber(payload?.timeLimit, 15, 120, 30)
    : clampNumber(payload?.limit ?? payload?.timeLimit ?? words.length, 1, 300, words.length);

  lobby.started = true;
  lobby.finishedOrder = [];
  lobby.rankingsFinalized = false;
  resetRacePlayers(lobby.players);

  const race = {
    words,
    timeLimit: raceLimit,
    limit: raceLimit,
    mode: raceMode,
    difficulty: cleanDifficulty(payload?.difficulty),
    startAt: Date.now() + RACE_COUNTDOWN_MS
  };
  lobby.settings = {
    ...lobby.settings,
    mode: race.mode,
    limit: race.limit,
    difficulty: race.difficulty
  };
  lobby.currentRace = race;

  if (lobby.raceTimer) {
    clearTimeout(lobby.raceTimer);
  }

  lobby.raceTimer = setTimeout(() => {
    finalizeFriendRankings(lobby);
  }, RACE_COUNTDOWN_MS + getRaceFinalizeDelay(race.mode, race.timeLimit, race.words.length));

  io.to(lobby.code).emit("race:start", race);
  emitLobbyPlayers(lobby);
  return { ok: true };
}

function removeFromFriendLobby(socket, options = {}) {
  const code = socket.data.lobbyCode;
  if (!code) return;

  const lobby = lobbies.get(code);
  if (!lobby) {
    socket.data.lobbyCode = null;
    return;
  }

  const leavingPlayer = lobby.players.get(socket.id);
  removePlayerById(lobby, socket.id, {
    socket,
    reason: leavingPlayer?.isHost ? "Host closed the lobby." : undefined,
    notify: options.notify
  });
}

function resetRacePlayers(playersMap) {
  for (const player of playersMap.values()) {
    if (player.isSpectator) continue;
    player.percentage = 0;
    player.wpm = 0;
    player.acc = 0;
    player.time = 0;
    player.rank = null;
    player.finished = false;
    player.finalStats = null;
  }
}

function finishPlayer(finishedOrder, player, stats) {
  if (player.isSpectator) return player.rank;
  if (!player.finished) {
    player.finished = true;
    finishedOrder.push(player.id);
  }

  player.wpm = clampNumber(stats.wpm, 0, 400, 0);
  player.acc = clampNumber(stats.acc, 0, 100, 0);
  player.time = clampNumber(stats.time, 0, 3600, 0);
  player.percentage = Math.max(player.percentage || 0, clampNumber(stats.progress, 0, 100, 0));
  player.finalStats = {
    wpm: player.wpm,
    acc: player.acc,
    time: player.time,
    progress: player.percentage
  };

  return player.rank;
}

function finalizeFriendRankings(lobby) {
  if (!lobby || lobby.rankingsFinalized) return [];

  lobby.rankingsFinalized = true;
  lobby.started = false;
  lobby.currentRace = null;

  if (lobby.raceTimer) {
    clearTimeout(lobby.raceTimer);
    lobby.raceTimer = null;
  }

  const rankings = assignScoreRanks(lobby.players);
  io.to(lobby.code).emit("race:rankings", { rankings });
  emitLobbyPlayers(lobby);
  return rankings;
}

function finalizePublicRankings(match) {
  if (!match || match.rankingsFinalized) return [];

  match.rankingsFinalized = true;

  if (match.raceTimer) {
    clearTimeout(match.raceTimer);
    match.raceTimer = null;
  }

  const rankings = assignScoreRanks(match.players);
  io.to(match.id).emit("public:rankings", {
    matchId: match.id,
    rankings
  });

  setTimeout(() => {
    publicMatches.delete(match.id);
  }, 30000);

  return rankings;
}

function assignScoreRanks(playersMap) {
  const sorted = [...playersMap.values()].filter(player => !player.isSpectator).sort(compareRaceScore);

  sorted.forEach((player, index) => {
    player.rank = index + 1;
  });

  return sorted.map((player) => ({
    playerId: player.id,
    rank: player.rank,
    wpm: player.wpm || 0,
    acc: player.acc || 0,
    progress: player.percentage || 0,
    time: player.time || 0
  }));
}

function compareRaceScore(a, b) {
  const aStats = getScoreStats(a);
  const bStats = getScoreStats(b);

  if (bStats.wpm !== aStats.wpm) return bStats.wpm - aStats.wpm;
  if (bStats.acc !== aStats.acc) return bStats.acc - aStats.acc;
  if (bStats.progress !== aStats.progress) return bStats.progress - aStats.progress;
  if (aStats.time !== bStats.time) return aStats.time - bStats.time;
  return a.name.localeCompare(b.name);
}

function getScoreStats(player) {
  const finalStats = player.finalStats || {};
  return {
    wpm: clampNumber(finalStats.wpm ?? player.wpm, 0, 400, 0),
    acc: clampNumber(finalStats.acc ?? player.acc, 0, 100, 0),
    progress: clampNumber(finalStats.progress ?? player.percentage, 0, 100, 0),
    time: clampNumber(finalStats.time ?? player.time, 0, 3600, 0)
  };
}

function shiftWaitingPublicPlayer(currentSocketId) {
  while (publicQueue.length > 0) {
    const opponent = publicQueue.shift();
    if (opponent.id !== currentSocketId && io.sockets.sockets.has(opponent.id)) {
      const opponentSocket = io.sockets.sockets.get(opponent.id);
      if (opponentSocket) opponentSocket.data.publicQueued = false;
      return opponent;
    }
  }

  return null;
}

function createPublicMatch(socketA, playerA, socketB, playerB) {
  const matchId = `public-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const words = playerA.words.length > 0 ? playerA.words : playerB.words;
  const players = new Map([
    [playerA.id, makePublicRacePlayer(playerA, 0)],
    [playerB.id, makePublicRacePlayer(playerB, 1)]
  ]);
  const startAt = Date.now() + RACE_COUNTDOWN_MS;

  const match = {
    id: matchId,
    players,
    finishedOrder: [],
    words,
    timeLimit: playerA.timeLimit || playerB.timeLimit || 30,
    difficulty: playerA.difficulty || playerB.difficulty || "medium",
    startAt,
    rankingsFinalized: false,
    raceTimer: null
  };

  publicMatches.set(matchId, match);
  socketA.join(matchId);
  socketB.join(matchId);
  socketA.data.publicMatchId = matchId;
  socketB.data.publicMatchId = matchId;

  io.to(matchId).emit("public:match", {
    matchId,
    players: snapshotPlayers(players),
    words: match.words,
    timeLimit: match.timeLimit,
    difficulty: match.difficulty,
    startAt: match.startAt
  });

  match.raceTimer = setTimeout(() => {
    finalizePublicRankings(match);
  }, RACE_COUNTDOWN_MS + (match.timeLimit * 1000) + 5000);

  return match;
}

function makePublicRacePlayer(player, markerIndex) {
  return {
    id: player.id,
    token: player.token || "",
    name: player.name,
    isReady: true,
    isHost: false,
    percentage: 0,
    wpm: 0,
    acc: 0,
    time: 0,
    rank: null,
    finished: false,
    finalStats: null,
    connected: true,
    disconnectTimer: null,
    emoji: getRunnerMarker(markerIndex)
  };
}

function getRunnerMarker(index) {
  return index === 0 ? ">" : String(index);
}

function getPublicMatch(socket, requestedMatchId) {
  const matchId = requestedMatchId || socket.data.publicMatchId;
  return matchId ? publicMatches.get(matchId) : null;
}

function cleanupPublicState(socket) {
  if (socket.data.publicQueued) {
    const queuedIndex = publicQueue.findIndex((player) => player.id === socket.id);
    if (queuedIndex !== -1) publicQueue.splice(queuedIndex, 1);
    socket.data.publicQueued = false;
  }

  const matchId = socket.data.publicMatchId;
  if (!matchId) return;

  const match = publicMatches.get(matchId);
  socket.leave(matchId);
  socket.data.publicMatchId = null;

  if (!match) return;

  match.players.delete(socket.id);
  if (match.players.size === 0) {
    if (match.raceTimer) {
      clearTimeout(match.raceTimer);
      match.raceTimer = null;
    }
    publicMatches.delete(matchId);
    return;
  }

  io.to(matchId).emit("public:closed", {
    reason: "The other player left the public match."
  });

  for (const playerId of match.players.keys()) {
    const otherSocket = io.sockets.sockets.get(playerId);
    if (otherSocket) {
      otherSocket.leave(matchId);
      otherSocket.data.publicMatchId = null;
    }
  }

  if (match.raceTimer) {
    clearTimeout(match.raceTimer);
    match.raceTimer = null;
  }

  publicMatches.delete(matchId);
}

function markPublicDisconnected(socket) {
  if (socket.data.publicQueued) {
    const queuedIndex = publicQueue.findIndex((player) => player.id === socket.id);
    if (queuedIndex !== -1) publicQueue.splice(queuedIndex, 1);
    socket.data.publicQueued = false;
  }

  const matchId = socket.data.publicMatchId;
  if (!matchId) return;

  const match = publicMatches.get(matchId);
  socket.data.publicMatchId = null;
  socket.leave(matchId);
  if (!match) return;

  const player = match.players.get(socket.id);
  if (!player) return;

  player.connected = false;
  clearPlayerDisconnectTimer(player);
  player.disconnectTimer = setTimeout(() => {
    const latest = publicMatches.get(matchId);
    if (!latest) return;
    latest.players.delete(player.id);
    io.to(matchId).emit("public:closed", {
      reason: "The other player left the public match."
    });

    for (const otherId of latest.players.keys()) {
      const otherSocket = io.sockets.sockets.get(otherId);
      if (otherSocket) {
        otherSocket.leave(matchId);
        otherSocket.data.publicMatchId = null;
      }
    }

    if (latest.raceTimer) {
      clearTimeout(latest.raceTimer);
      latest.raceTimer = null;
    }
    publicMatches.delete(matchId);
  }, RECONNECT_GRACE_MS);
}

function resumePublicPlayer(socket, token) {
  for (const match of publicMatches.values()) {
    const existingEntry = [...match.players.entries()].find(([, player]) => player.token === token && player.connected === false);
    if (!existingEntry) continue;

    const [oldId, player] = existingEntry;
    clearPlayerDisconnectTimer(player);
    match.players.delete(oldId);
    player.id = socket.id;
    player.connected = true;
    match.players.set(socket.id, player);
    match.finishedOrder = match.finishedOrder.map((id) => (id === oldId ? socket.id : id));

    socket.join(match.id);
    socket.data.publicMatchId = match.id;

    return {
      matchId: match.id,
      players: snapshotPlayers(match.players),
      words: match.words,
      timeLimit: match.timeLimit,
      difficulty: match.difficulty,
      startAt: match.startAt
    };
  }

  return null;
}

function generateLobbyCode() {
  let code = "";
  do {
    code = Math.floor(100000 + Math.random() * 900000).toString();
  } while (lobbies.has(code));
  return code;
}

function normalizeCode(code) {
  return String(code || "").trim();
}

function cleanName(name) {
  const cleaned = String(name || "").trim().replace(/\s+/g, " ");
  return cleaned.slice(0, 15) || "Player";
}

function cleanToken(token) {
  const cleaned = String(token || "").trim().slice(0, 80);
  return cleaned || "";
}

function cleanChatMessage(message) {
  const cleaned = String(message || "").trim().replace(/\s+/g, " ");
  return cleaned.slice(0, 180);
}

function cleanDifficulty(value) {
  return ["easy", "medium", "hard"].includes(value) ? value : "medium";
}

function cleanRaceMode(value) {
  return ["time", "words", "quote"].includes(value) ? value : "time";
}

function cleanPack(value) {
  const pack = String(value || "standard");
  const allowed = ["standard", "common", "symbols", "lang-hinglish", "lang-spanish", "lang-french", "lang-german", "programming", "code-c", "code-csharp", "code-java", "code-python", "code-js", "code-ts", "code-sql"];
  return allowed.includes(pack) ? pack : "standard";
}

function cleanQuoteCategory(value) {
  const category = String(value || "all");
  const allowed = ["all", "motivational", "books", "tech", "movies", "short-sharp", "formal", "comments"];
  return allowed.includes(category) ? category : "all";
}

function cleanPrivacy(value) {
  return value === "locked" ? "locked" : "open";
}

function getRequestOrigin(req) {
  const forwardedProto = String(req.get("x-forwarded-proto") || "").split(",")[0].trim();
  const forwardedHost = String(req.get("x-forwarded-host") || "").split(",")[0].trim();
  const protocol = forwardedProto || req.protocol || "http";
  const host = forwardedHost || req.get("host") || "localhost:3000";
  return `${protocol}://${host}`;
}

function getRequestPageUrl(req) {
  const origin = getRequestOrigin(req);
  if (req.path === "/" || req.path === "/index.html") {
    return `${origin}/`;
  }
  return `${origin}${req.path}`;
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeXml(value) {
  return escapeHtml(value);
}

function renderIndex(req, res) {
  const siteUrl = getRequestOrigin(req);
  const pageUrl = getRequestPageUrl(req);
  let html = fs.readFileSync(INDEX_FILE, "utf8");

  html = html
    .replace(/__SITE_URL__/g, escapeHtml(siteUrl))
    .replace(/__PAGE_URL__/g, escapeHtml(pageUrl));

  res.type("html").send(html);
}

function cleanLeaderboardMode(value) {
  const mode = String(value || "words");
  const allowed = ["time", "words", "quote", "custom", "daily"];
  return allowed.includes(mode) ? mode : "words";
}

function sanitizeDailyChallengeKey(value) {
  const key = String(value || "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(key) ? key : "";
}

function readDailyLeaderboardStore() {
  try {
    const raw = fs.readFileSync(DAILY_BOARD_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeDailyLeaderboardStore(store) {
  fs.writeFileSync(DAILY_BOARD_FILE, JSON.stringify(store, null, 2), "utf8");
}

function sanitizeDailyLeaderboardEntry(payload = {}) {
  return {
    name: cleanName(payload.name || "Player"),
    wpm: clampNumber(payload.wpm, 0, 400, 0),
    accuracy: clampNumber(payload.accuracy, 0, 100, 0),
    rawWpm: clampNumber(payload.rawWpm, 0, 400, 0),
    pack: cleanPack(payload.pack),
    mode: cleanLeaderboardMode(payload.mode),
    submittedAt: typeof payload.submittedAt === "string" && payload.submittedAt
      ? payload.submittedAt
      : new Date().toISOString()
  };
}

function compareDailyLeaderboardEntries(left, right) {
  if (right.wpm !== left.wpm) return right.wpm - left.wpm;
  if (right.accuracy !== left.accuracy) return right.accuracy - left.accuracy;
  if (right.rawWpm !== left.rawWpm) return right.rawWpm - left.rawWpm;
  return String(left.submittedAt || "").localeCompare(String(right.submittedAt || ""));
}

function isBetterDailyLeaderboardEntry(candidate, existing) {
  return compareDailyLeaderboardEntries(candidate, existing) < 0;
}

function getDailyLeaderboardEntries(key) {
  const store = readDailyLeaderboardStore();
  const entries = Array.isArray(store[key]?.entries) ? store[key].entries : [];
  return entries
    .map((entry) => sanitizeDailyLeaderboardEntry(entry))
    .sort(compareDailyLeaderboardEntries)
    .slice(0, DAILY_BOARD_LIMIT);
}

function upsertDailyLeaderboardEntry(key, entry) {
  const store = readDailyLeaderboardStore();
  const currentEntries = Array.isArray(store[key]?.entries) ? [...store[key].entries] : [];
  const existingIndex = currentEntries.findIndex((item) => item.name.toLowerCase() === entry.name.toLowerCase());

  if (existingIndex === -1) {
    currentEntries.push(entry);
  } else if (isBetterDailyLeaderboardEntry(entry, currentEntries[existingIndex])) {
    currentEntries[existingIndex] = {
      ...currentEntries[existingIndex],
      ...entry
    };
  }

  const nextEntries = currentEntries
    .map((item) => sanitizeDailyLeaderboardEntry(item))
    .sort(compareDailyLeaderboardEntries)
    .slice(0, DAILY_BOARD_LIMIT);

  store[key] = {
    updatedAt: new Date().toISOString(),
    entries: nextEntries
  };
  writeDailyLeaderboardStore(store);
  return nextEntries;
}

function sanitizeLobbySettings(settings = {}) {
  const mode = cleanRaceMode(settings.mode);
  return {
    mode,
    limit: clampNumber(settings.limit, 1, 300, mode === "time" ? 30 : 25),
    difficulty: cleanDifficulty(settings.difficulty),
    pack: cleanPack(settings.pack),
    quoteCategory: cleanQuoteCategory(settings.quoteCategory),
    privacy: cleanPrivacy(settings.privacy),
    allowSpectators: settings.allowSpectators !== false,
    punctuation: Boolean(settings.punctuation),
    numbers: Boolean(settings.numbers),
    caps: Boolean(settings.caps)
  };
}

function getRaceFinalizeDelay(mode, limit, wordsLength) {
  if (mode === "time") {
    return (clampNumber(limit, 15, 120, 30) * 1000) + 5000;
  }

  const estimatedByWords = Math.max(60000, Math.min(300000, (wordsLength || limit || 25) * 2500));
  return estimatedByWords;
}

function clampNumber(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function sanitizeWords(words) {
  if (!Array.isArray(words)) return [];

  return words
    .slice(0, 300)
    .map((item) => ({
      word: String(item?.word || "").slice(0, 60),
      definition: String(item?.definition || "Race word.").slice(0, 220)
    }))
    .filter((item) => item.word.length > 0);
}

function sanitizeStats(stats) {
  return {
    wpm: clampNumber(stats?.wpm, 0, 400, 0),
    acc: clampNumber(stats?.acc ?? stats?.accuracy, 0, 100, 0),
    time: clampNumber(stats?.time, 0, 3600, 0),
    progress: clampNumber(stats?.progress ?? stats?.percentage, 0, 100, 0)
  };
}

function sendAck(ack, payload) {
  if (typeof ack === "function") {
    ack(payload);
  }
}

let currentPort = Number(process.env.PORT) || 3000;
const maxPort = process.env.PORT ? currentPort : currentPort + 20;

server.on("listening", () => {
  const address = server.address();
  console.log(`AeroType running at http://localhost:${address.port}`);
});

server.on("error", (error) => {
  if (error.code === "EADDRINUSE" && currentPort < maxPort) {
    currentPort += 1;
    server.listen(currentPort);
    return;
  }

  console.error(error);
  process.exit(1);
});

server.listen(currentPort);
