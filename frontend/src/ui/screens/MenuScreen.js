import { soundManager } from '../../systems/SoundManager.js';

export function createMenuScreen(root, actions) {
  const el = document.createElement('section');
  el.id = 'menu-screen';
  el.className = 'screen';
  el.innerHTML = `
    <div class="glass-card stack">
      <div>
        <h1 class="brand-title">TERRITORY THIEF</h1>
        <p class="brand-sub">NO MERCY 1v1</p>
      </div>

      <div>
        <label class="field-label" for="nickname-input">Your Callsign</label>
        <input id="nickname-input" class="neon-input" type="text" maxlength="16" placeholder="Enter nickname..." value="CyberThief" />
      </div>

      <button id="play-online-btn" class="btn btn-primary">PLAY ONLINE (CREATE ROOM)</button>

      <div class="divider">OR JOIN WITH CODE</div>

      <div class="stack" style="gap:8px;">
        <input id="join-code-input" class="neon-input code-input" type="text" maxlength="6" placeholder="6-CHAR CODE" />
        <button id="join-room-btn" class="btn btn-purple">JOIN PRIVATE ROOM</button>
      </div>

      <div id="menu-error" class="error-banner"></div>

      <div class="btn-row" style="grid-template-columns:1fr 1fr 1fr;">
        <button id="how-btn" class="btn btn-ghost" style="padding:10px 8px;font-size:0.82rem;">How to Play</button>
        <button id="settings-btn" class="btn btn-ghost" style="padding:10px 8px;font-size:0.82rem;">Settings</button>
        <button id="sound-quick-btn" class="btn btn-ghost" style="padding:10px 8px;font-size:0.82rem;">Sound: OFF</button>
      </div>
    </div>
  `;
  root.appendChild(el);

  const nameInput = el.querySelector('#nickname-input');
  const codeInput = el.querySelector('#join-code-input');
  const errEl = el.querySelector('#menu-error');
  const createBtn = el.querySelector('#play-online-btn');
  const joinBtn = el.querySelector('#join-room-btn');
  const soundQuickBtn = el.querySelector('#sound-quick-btn');

  const syncSoundLabel = () => {
    soundQuickBtn.textContent = `Sound: ${soundManager.sfxEnabled ? 'ON' : 'OFF'}`;
  };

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

  joinBtn.onclick = async () => {
    soundManager.playClick();
    errEl.textContent = '';
    createBtn.disabled = true;
    joinBtn.disabled = true;
    try {
      await actions.onJoinRoom(codeInput.value.trim(), nameInput.value.trim() || 'Player 2');
    } catch (err) {
      errEl.textContent = err?.message || 'Failed to join room.';
    } finally {
      createBtn.disabled = false;
      joinBtn.disabled = false;
    }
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
    },
    hide: () => el.classList.add('hidden'),
    setError: msg => {
      errEl.textContent = msg || '';
    }
  };
}
