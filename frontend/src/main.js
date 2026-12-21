import './styles/main.css';
import { createPhaserGame } from './game/GameConfig.js';
import { roomManager } from './multiplayer/RoomManager.js';
import { createModals } from './ui/components/Modals.js';
import { createGameHudScreen } from './ui/screens/GameHudScreen.js';
import { createLobbyScreen } from './ui/screens/LobbyScreen.js';
import { createMenuScreen } from './ui/screens/MenuScreen.js';
import { createResultScreen } from './ui/screens/ResultScreen.js';

const uiRoot = document.getElementById('ui-root');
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
  onOpenHow: () => modals.openHow(),
  onOpenSettings: () => modals.openSettings()
});

const lobbyScreen = createLobbyScreen(uiRoot, {
  onToggleReady: ready => roomManager.sendReady(ready),
  onStartMatch: () => roomManager.sendStartMatch(),
  onLeaveRoom: () => roomManager.leaveRoom()
});

const hudScreen = createGameHudScreen(uiRoot, {
  onPause: () => modals.openPause(),
  onTeleport: () => roomManager.sendTeleport()
});

const resultScreen = createResultScreen(uiRoot, {
  onRematch: () => roomManager.sendRematch(),
  onExit: () => roomManager.leaveRoom()
});

modals.onLeaveMatch(() => roomManager.leaveRoom());

function startPhaserScene(key) {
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
    hudScreen.render(state, myId);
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

roomManager.on('left', ({ consented }) => {
  modals.closePause();
  showScreen('menu');
  startPhaserScene('MenuScene');
  if (!consented) {
    menuScreen.setError('Disconnected from room.');
  }
});

// Keep HUD power-up countdown timers smooth at 10Hz during active match
setInterval(() => {
  if (activeScreen === 'hud' && roomManager.room?.state) {
    hudScreen.render(roomManager.room.state, roomManager.room.sessionId);
  }
}, 100);
