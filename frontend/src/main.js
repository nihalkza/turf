import './styles/main.css';
import { createPhaserGame } from './game/GameConfig.js';
import { roomManager } from './multiplayer/RoomManager.js';
import { soundManager } from './systems/SoundManager.js';
import { statsManager } from './systems/StatsManager.js';
import { createModals } from './ui/components/Modals.js';
import { createGameHudScreen } from './ui/screens/GameHudScreen.js';
import { createLobbyScreen } from './ui/screens/LobbyScreen.js';
import { createMenuScreen } from './ui/screens/MenuScreen.js';
import { createResultScreen } from './ui/screens/ResultScreen.js';

// Default to crisp Paper.io-style Light Mode, persisted in Settings
const savedTheme = localStorage.getItem('tt_theme') || 'light';
localStorage.setItem('tt_theme', savedTheme);
document.documentElement.setAttribute('data-theme', savedTheme);

const uiRoot = document.getElementById('ui-root');
const phaserRoot = document.getElementById('phaser-root');
const splashEl = document.getElementById('splash-screen');
const game = createPhaserGame('phaser-root');

if (splashEl) {
  let dismissed = false;
  const dismissSplash = () => {
    if (dismissed) return;
    dismissed = true;
    splashEl.classList.add('splash-hide');
    setTimeout(() => splashEl.remove(), 480);
  };
  splashEl.addEventListener('click', dismissSplash);
  setTimeout(dismissSplash, 2250);
}

let activeScreen = 'menu';
let lastPhase = '';

const modals = createModals(uiRoot);
soundManager.setBgTrack('menu');

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

const menuScreen = createMenuScreen(uiRoot, {
  onCreateRoom: async name => {
    await roomManager.createRoom(name);
    switchToLobby();
  },
  onJoinRoom: async (code, name) => {
    await roomManager.joinRoom(code, name);
    switchToLobby();
  },
  onPlayOffline: (name, mode = 'win') => {
    roomManager.startOfflineMatch(name, mode);
  },
  onOpenHow: () => modals.openHow(),
  onOpenStats: () => modals.openStats(),
  onOpenSettings: () => modals.openSettings()
});

const lobbyScreen = createLobbyScreen(uiRoot, {
  onToggleReady: ready => roomManager.sendReady(ready),
  onSelectMode: mode => roomManager.sendGameMode(mode),
  onStartMatch: () => roomManager.sendStartMatch(),
  onLeaveRoom: () => roomManager.leaveRoom(),
  onSendChat: text => roomManager.sendChat(text)
});

function pickSpectateTarget(step = 0) {
  const state = roomManager.room?.state;
  if (!state) return null;
  const aliveList = [];
  state.players.forEach(p => {
    if (p.alive) aliveList.push(p.sessionId);
  });
  if (aliveList.length === 0) {
    roomManager.spectateTargetId = null;
    return null;
  }
  const curIdx = aliveList.indexOf(roomManager.spectateTargetId);
  const nextIdx = curIdx === -1 ? 0 : (curIdx + step + aliveList.length) % aliveList.length;
  roomManager.spectateTargetId = aliveList[nextIdx];
  return roomManager.spectateTargetId;
}

const hudScreen = createGameHudScreen(uiRoot, {
  onPause: () => modals.openPause(),
  onExitMatch: () => roomManager.leaveRoom(),
  onTeleport: () => roomManager.sendTeleport(),
  onCycleSpectate: step => {
    pickSpectateTarget(step);
    if (roomManager.room?.state) {
      hudScreen.render(roomManager.room.state, roomManager.room.sessionId, roomManager.spectateTargetId);
    }
  },
  onRejoinNewGame: async () => {
    const isOffline = !!roomManager.room?.isOffline;
    const mode = roomManager.room?.state?.gameMode || 'win';
    const savedName = localStorage.getItem('tt_player_name') || 'CyberThief';
    if (isOffline) {
      roomManager.startOfflineMatch(savedName, mode);
    } else {
      await roomManager.leaveRoom();
    }
  }
});

const resultScreen = createResultScreen(uiRoot, {
  onRematch: () => roomManager.sendRematch(),
  onExit: () => roomManager.leaveRoom()
});

modals.onLeaveMatch(() => roomManager.leaveRoom());

function startPhaserScene(key) {
  phaserRoot?.classList.toggle('tilt-25d', key === 'GameScene');
  const manager = game.scene;
  for (const s of manager.getScenes(true)) {
    if (s.scene.key !== key) {
      manager.stop(s.scene.key);
    }
  }
  if (!manager.isActive(key)) {
    manager.start(key);
  }
}

function showScreen(name) {
  activeScreen = name;
  menuScreen.hide();
  lobbyScreen.hide();
  hudScreen.hide();
  resultScreen.hide();

  if (name === 'menu') {
    menuScreen.show();
    soundManager.setBgTrack('menu');
  } else if (name === 'lobby') {
    lobbyScreen.show();
    soundManager.setBgTrack('menu');
  } else if (name === 'hud') {
    hudScreen.show();
  } else if (name === 'result') {
    resultScreen.show();
    soundManager.setBgTrack('menu');
  }
}

function switchToLobby() {
  lastPhase = 'lobby';
  lobbyScreen.resetChat();
  showScreen('lobby');
  startPhaserScene('LobbyScene');
  if (roomManager.room?.state) {
    lobbyScreen.render(roomManager.room.state, roomManager.room.sessionId);
  }
}

roomManager.on('stateChange', state => {
  const myId = roomManager.room?.sessionId;
  if (!state) return;

  if (state.phase === 'lobby') {
    if (activeScreen !== 'lobby') {
      showScreen('lobby');
      startPhaserScene('LobbyScene');
    }
    lobbyScreen.render(state, myId);
  } else if (state.phase === 'countdown' || state.phase === 'playing') {
    if (lastPhase !== 'countdown' && lastPhase !== 'playing') {
      statsManager.startMatch();
    }
    soundManager.setBgTrack(state.phase === 'playing' ? 'game' : 'none');
    if (activeScreen !== 'hud') {
      showScreen('hud');
      startPhaserScene('GameScene');
    }
    const me = myId ? state.players.get(myId) : null;
    if (me && !me.alive && state.gameMode === 'win') {
      const curSpec = roomManager.spectateTargetId ? state.players.get(roomManager.spectateTargetId) : null;
      if (!curSpec || !curSpec.alive) pickSpectateTarget(0);
    }
    hudScreen.render(state, myId, roomManager.spectateTargetId);
  } else if (state.phase === 'ended') {
    if (activeScreen !== 'result') {
      modals.closePause();
      showScreen('result');
      startPhaserScene('ResultScene');
    }
    resultScreen.render(state, myId);
  }
  lastPhase = state.phase;
});

roomManager.on('countdownStep', msg => {
  if (msg.value === 0) hudScreen.flashGo();
});

roomManager.on('connection', status => {
  hudScreen.setConnectionStatus(status);
});

roomManager.on('roomError', msg => {
  lobbyScreen.setError(msg?.message || 'Room error.');
});

roomManager.on('chatMessage', msg => {
  lobbyScreen.appendChat(msg);
});

roomManager.on('powerUpPickup', msg => {
  if (msg && msg.sessionId === roomManager.room?.sessionId) {
    statsManager.recordPowerUp();
    hudScreen.showPowerUpToast(msg.kind);
  }
});

roomManager.on('playerEliminated', msg => {
  const myId = roomManager.room?.sessionId;
  if (msg && myId && msg.winnerSessionId === myId) {
    statsManager.recordKill();
    hudScreen.showPowerUpToast('✂️ NICE SLICE! +1 KILL');
  } else if (msg && msg.winnerName) {
    hudScreen.showPowerUpToast(`✂️ ${msg.winnerName} sliced a rival!`);
  }
});

roomManager.on('reconnectPrompt', () => {
  modals.closePause();
  modals.openReconnect(
    () => roomManager.retryReconnect(),
    () => roomManager.leaveRoom()
  );
});

roomManager.on('matchEnd', msg => {
  const myId = roomManager.room?.sessionId;
  const me = myId ? roomManager.room?.state?.players?.get(myId) : null;
  statsManager.recordMatchEnd({
    won: !!myId && msg?.winnerSessionId === myId,
    isDraw: !!msg?.isDraw,
    territoryPct: me ? me.territoryPct : 0
  });
});

roomManager.on('left', ({ consented }) => {
  modals.closePause();
  showScreen('menu');
  startPhaserScene('MenuScene');
  if (!consented) {
    menuScreen.setError('Disconnected from room.');
  }
});

// Keep HUD power-up & respawn countdown timers smooth at 10Hz when tab is visible
setInterval(() => {
  if (!document.hidden && activeScreen === 'hud' && roomManager.room?.state) {
    hudScreen.render(roomManager.room.state, roomManager.room.sessionId, roomManager.spectateTargetId);
  }
}, 100);

// Battery optimization: sleep Phaser, suspend AudioContext, and pause offline match when tab/app is hidden or locked
function handleAppHide() {
  game.loop?.sleep();
  soundManager.suspendForBackground();
  if (roomManager.room?.isOffline) {
    roomManager.room.pause();
  }
}

function handleAppShow() {
  if (document.hidden) return;
  game.loop?.wake();
  soundManager.resumeFromBackground();
  if (roomManager.room?.isOffline) {
    roomManager.room.resume();
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) handleAppHide();
  else handleAppShow();
});
window.addEventListener('pagehide', handleAppHide);
window.addEventListener('pageshow', handleAppShow);
