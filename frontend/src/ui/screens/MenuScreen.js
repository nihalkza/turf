import { colyseusClient } from '../../multiplayer/ColyseusClient.js';
import { soundManager } from '../../systems/SoundManager.js';

export function createMenuScreen(root, actions) {
  const el = document.createElement('section');
  el.id = 'menu-screen';
  el.className = 'screen';
  el.innerHTML = `
    <div class="glass-card stack menu-card">
      <div>
        <h1 class="brand-title">TERRITORY THIEF</h1>
        <p class="brand-sub" style="margin:4px 0 10px;">CAPTURE • SLICE • CONQUER</p>
      </div>

      <div>
        <label class="field-label" for="nickname-input">Player Name</label>
        <input id="nickname-input" class="neon-input" type="text" maxlength="16" placeholder="Enter your name..." value="CyberThief" />
      </div>

      <button id="play-online-btn" class="btn btn-primary" style="padding:11px 16px;">🌐 PLAY ONLINE (CREATE ROOM)</button>
      <button id="play-offline-btn" class="btn btn-purple" style="padding:10px 16px;font-size:0.86rem;">⚔️ SOLO BLITZ (PLAY OFFLINE)</button>

      <div class="open-rooms-box">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <span class="field-label" style="margin:0;">Open Rooms</span>
          <button id="refresh-rooms-btn" type="button" class="chip-btn" style="padding:3px 10px;">↻ Refresh</button>
        </div>
        <div id="open-rooms-list" class="open-rooms-list">
          <div style="font-size:0.78rem;color:#64748b;text-align:center;padding:4px 0;">Checking open rooms...</div>
        </div>
      </div>

      <div class="divider">OR JOIN WITH CODE</div>

      <div class="chat-input-row">
        <input id="join-code-input" class="neon-input code-input" type="text" maxlength="6" placeholder="6-CHAR CODE" style="padding:10px 12px;font-size:0.9rem;" />
        <button id="join-room-btn" class="btn btn-purple" style="width:auto;padding:10px 16px;font-size:0.86rem;flex-shrink:0;">JOIN</button>
      </div>

      <div id="menu-error" class="error-banner" style="min-height:16px;"></div>

      <div class="powerup-guide">
        <div class="pu-guide-item"><span>⚡</span><span><strong>Speed:</strong> +45% speed (5s)</span></div>
        <div class="pu-guide-item"><span>🛡️</span><span><strong>Shield:</strong> Blocks trail cut (5s)</span></div>
        <div class="pu-guide-item"><span>🌀</span><span><strong>Teleport:</strong> Warp home safely</span></div>
        <div class="pu-guide-item"><span>2X</span><span><strong>Double:</strong> 2x capture pts (8s)</span></div>
        <div class="pu-guide-item"><span>📡</span><span><strong>Radar:</strong> Reveals enemies (6s)</span></div>
        <div class="pu-guide-item"><span>🔭</span><span><strong>Zoom Out:</strong> See wider arena (8s)</span></div>
        <div class="pu-guide-item" style="grid-column:span 2;"><span>💥</span><span><strong>2x2 Blast:</strong> Pauses &amp; captures expanding circle around you</span></div>
      </div>

      <div class="btn-row" style="grid-template-columns:1fr 1fr 1fr;">
        <button id="how-btn" class="btn btn-ghost" style="padding:9px 8px;font-size:0.8rem;">How to Play</button>
        <button id="settings-btn" class="btn btn-ghost" style="padding:9px 8px;font-size:0.8rem;">Settings</button>
        <button id="sound-quick-btn" class="btn btn-ghost" style="padding:9px 8px;font-size:0.8rem;">Sound: OFF</button>
      </div>
    </div>
  `;
  root.appendChild(el);

  const nameInput = el.querySelector('#nickname-input');
  const codeInput = el.querySelector('#join-code-input');
  const errEl = el.querySelector('#menu-error');
  const createBtn = el.querySelector('#play-online-btn');
  const offlineBtn = el.querySelector('#play-offline-btn');
  const joinBtn = el.querySelector('#join-room-btn');
  const soundQuickBtn = el.querySelector('#sound-quick-btn');
  const openRoomsList = el.querySelector('#open-rooms-list');
  const refreshRoomsBtn = el.querySelector('#refresh-rooms-btn');

  const syncSoundLabel = () => {
    soundQuickBtn.textContent = `Sound: ${soundManager.sfxEnabled ? 'ON' : 'OFF'}`;
  };

  const joinWithCode = async code => {
    errEl.textContent = '';
    createBtn.disabled = true;
    joinBtn.disabled = true;
    try {
      await actions.onJoinRoom(code, nameInput.value.trim() || 'Player');
    } catch (err) {
      errEl.textContent = err?.message || 'Failed to join room.';
    } finally {
      createBtn.disabled = false;
      joinBtn.disabled = false;
    }
  };

  const loadOpenRooms = async () => {
    if (el.classList.contains('hidden') || document.hidden) return;
    try {
      const rooms = await colyseusClient.fetchOpenRooms();
      openRoomsList.innerHTML = '';
      if (rooms.length === 0) {
        openRoomsList.innerHTML =
          '<div style="font-size:0.78rem;color:#64748b;text-align:center;padding:4px 0;">No open rooms right now — create one above!</div>';
        return;
      }

      for (const r of rooms) {
        const row = document.createElement('div');
        row.className = 'open-room-row';

        const left = document.createElement('div');
        left.style.cssText = 'display:flex;flex-direction:column;gap:2px;min-width:0;';

        const top = document.createElement('div');
        top.style.cssText = 'font-size:0.82rem;font-weight:700;color:#f8fafc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
        top.textContent = `👑 ${r.hostName} • ${r.gameMode === 'endless' ? '♾️ Endless' : '🏆 Win'}`;

        const sub = document.createElement('div');
        sub.style.cssText = 'font-size:0.72rem;color:#94a3b8;';
        sub.textContent = `Players: ${r.players}/${r.maxPlayers} • Code: ${r.roomCode}`;

        left.appendChild(top);
        left.appendChild(sub);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-primary';
        btn.style.cssText = 'width:auto;padding:6px 13px;font-size:0.78rem;flex-shrink:0;';
        btn.textContent = 'JOIN';
        btn.onclick = () => {
          soundManager.playClick();
          joinWithCode(r.roomCode);
        };

        row.appendChild(left);
        row.appendChild(btn);
        openRoomsList.appendChild(row);
      }
    } catch {
      // ignore transient network errors on background poll
    }
  };

  refreshRoomsBtn.onclick = () => {
    soundManager.playClick();
    loadOpenRooms();
  };

  setInterval(() => {
    loadOpenRooms();
  }, 3500);
  loadOpenRooms();

  createBtn.onclick = async () => {
    soundManager.playClick();
    errEl.textContent = '';
    createBtn.disabled = true;
    joinBtn.disabled = true;
    try {
      await actions.onCreateRoom(nameInput.value.trim() || 'Player 1');
    } catch (err) {
      errEl.textContent = err?.message || 'Failed to create room.';
    } finally {
      createBtn.disabled = false;
      joinBtn.disabled = false;
    }
  };

  joinBtn.onclick = () => {
    soundManager.playClick();
    joinWithCode(codeInput.value.trim());
  };

  offlineBtn.onclick = () => {
    soundManager.playClick();
    actions.onPlayOffline?.(nameInput.value.trim() || 'CyberThief');
  };

  el.querySelector('#how-btn').onclick = () => {
    soundManager.playClick();
    actions.onOpenHow();
  };

  el.querySelector('#settings-btn').onclick = () => {
    soundManager.playClick();
    actions.onOpenSettings();
  };

  soundQuickBtn.onclick = () => {
    const next = !soundManager.sfxEnabled;
    soundManager.setSfxEnabled(next);
    soundManager.setMusicEnabled(next);
    soundManager.playClick();
    syncSoundLabel();
  };

  return {
    show: () => {
      errEl.textContent = '';
      syncSoundLabel();
      el.classList.remove('hidden');
      loadOpenRooms();
    },
    hide: () => el.classList.add('hidden'),
    setError: msg => {
      errEl.textContent = msg || '';
    }
  };
}
