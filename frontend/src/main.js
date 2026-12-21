import './styles/main.css';
import { createPhaserGame } from './game/GameConfig.js';
import { roomManager } from './multiplayer/RoomManager.js';
import { createModals } from './ui/components/Modals.js';
import { createGameHudScreen } from './ui/screens/GameHudScreen.js';
import { createLobbyScreen } from './ui/screens/LobbyScreen.js';
import { createMenuScreen } from './ui/screens/MenuScreen.js';
import { createResultScreen } from './ui/screens/ResultScreen.js';

const uiRoot = document.getElementById('ui-root');
const phaserRoot = document.getElementById('phaser-root');
const game = createPhaserGame('phaser-root');

let activeScreen = 'menu';
let lastPhase = '';

const modals = createModals(uiRoot);

const menuScreen = createMenuScreen(uiRoot, {
  onCreateRoom: async name => {
    await roomManager.createRoom(name);
    switchToLobby();
  },
  onJoinRoom: async (code, name) => {
    await roomManager.joinRoom(code, name);
    switchToLobby();
  },
  onPlayOffline: name => {
    roomManager.startOfflineMatch(name, 'win');
  },
  onOpenHow: () => modals.openHow(),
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
  onTeleport: () => roomManager.sendTeleport(),
  onCycleSpectate: step => {
    pickSpectateTarget(step);
    if (roomManager.room?.state) {
      hudScreen.render(roomManager.room.state, roomManager.room.sessionId, roomManager.spectateTargetId);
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

  if (name === 'menu') menuScreen.show();
  else if (name === 'lobby') lobbyScreen.show();
  else if (name === 'hud') hudScreen.show();
  else if (name === 'result') resultScreen.show();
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
    hudScreen.showPowerUpToast(msg.kind);
  }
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

// Battery optimization: sleep Phaser render loop when phone screen locks or tab is backgrounded
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    game.loop?.sleep();
  } else {
    game.loop?.wake();
  }
});
