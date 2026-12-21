import { soundManager } from '../../systems/SoundManager.js';

export function createModals(root) {
  const wrap = document.createElement('div');
  wrap.innerHTML = `
    <div id="how-modal" class="modal-backdrop hidden">
      <div class="glass-card stack">
        <h2 style="margin:0;font-family:Orbitron,sans-serif;color:#00d4ff;">HOW TO PLAY</h2>
        <div style="font-size:0.9rem;line-height:1.5;color:#cbd5e1;">
          <p style="margin:0 0 8px;"><strong>1. Capture Territory:</strong> Leave your zone to draw a glowing trail, then return to enclose and claim the area inside.</p>
          <p style="margin:0 0 8px;"><strong>2. Slice &amp; Eliminate:</strong> Cross your opponent's exposed trail to eliminate them immediately and win the match!</p>
          <p style="margin:0 0 8px;"><strong>3. Controls:</strong> Desktop uses <strong>WASD / Arrows</strong> (Space = Teleport). Mobile uses <strong>Touch Joystick / Swipe</strong> + Teleport button.</p>
          <p style="margin:0;"><strong>4. Power-Ups:</strong> ⚡ Speed (+45% for 5s), 🛡️ Shield (blocks 1 trail cut), 🌀 Teleport (warp home safely), 2X Double Points (8s), 📡 Radar (reveals enemies 6s), 🔭 Zoom Out (wider view 8s), 💥 2x2 Blast (captures expanding circle around you).</p>
        </div>
        <button id="close-how-btn" class="btn btn-primary">GOT IT</button>
      </div>
    </div>

    <div id="settings-modal" class="modal-backdrop hidden">
      <div class="glass-card stack">
        <h2 style="margin:0;font-family:Orbitron,sans-serif;color:#a855f7;">SETTINGS</h2>
        <div class="toggle-row">
          <span>Sound Effects (SFX)</span>
          <button id="toggle-sfx-btn" class="btn btn-ghost" style="padding:8px 14px;">OFF</button>
        </div>
        <div class="toggle-row">
          <span>Background Music</span>
          <button id="toggle-music-btn" class="btn btn-ghost" style="padding:8px 14px;">OFF</button>
        </div>
        <button id="close-settings-btn" class="btn btn-primary">DONE</button>
      </div>
    </div>

    <div id="pause-modal" class="modal-backdrop hidden">
      <div class="glass-card stack">
        <h2 style="margin:0;font-family:Orbitron,sans-serif;text-align:center;">MATCH PAUSED</h2>
        <p style="margin:0;font-size:0.86rem;color:#94a3b8;text-align:center;">
          Note: The online 1v1 simulation continues on the server in real time.
        </p>
        <button id="resume-match-btn" class="btn btn-primary">RESUME</button>
        <button id="leave-match-btn" class="btn btn-danger">LEAVE MATCH</button>
      </div>
    </div>
  `;
  root.appendChild(wrap);

  const howModal = wrap.querySelector('#how-modal');
  const settingsModal = wrap.querySelector('#settings-modal');
  const pauseModal = wrap.querySelector('#pause-modal');
  const sfxBtn = wrap.querySelector('#toggle-sfx-btn');
  const musicBtn = wrap.querySelector('#toggle-music-btn');

  const syncAudioButtons = () => {
    sfxBtn.textContent = soundManager.sfxEnabled ? 'ON' : 'OFF';
    sfxBtn.style.borderColor = soundManager.sfxEnabled ? '#00d4ff' : 'rgba(255,255,255,0.12)';
    musicBtn.textContent = soundManager.musicEnabled ? 'ON' : 'OFF';
    musicBtn.style.borderColor = soundManager.musicEnabled ? '#a855f7' : 'rgba(255,255,255,0.12)';
  };

  wrap.querySelector('#close-how-btn').onclick = () => {
    soundManager.playClick();
    howModal.classList.add('hidden');
  };
  wrap.querySelector('#close-settings-btn').onclick = () => {
    soundManager.playClick();
    settingsModal.classList.add('hidden');
  };
  wrap.querySelector('#resume-match-btn').onclick = () => {
    soundManager.playClick();
    pauseModal.classList.add('hidden');
  };

  sfxBtn.onclick = () => {
    soundManager.setSfxEnabled(!soundManager.sfxEnabled);
    soundManager.playClick();
    syncAudioButtons();
  };
  musicBtn.onclick = () => {
    soundManager.setMusicEnabled(!soundManager.musicEnabled);
    soundManager.playClick();
    syncAudioButtons();
  };

  return {
    openHow: () => howModal.classList.remove('hidden'),
    openSettings: () => {
      syncAudioButtons();
      settingsModal.classList.remove('hidden');
    },
    openPause: () => pauseModal.classList.remove('hidden'),
    closePause: () => pauseModal.classList.add('hidden'),
    onLeaveMatch: fn => {
      wrap.querySelector('#leave-match-btn').onclick = () => {
        soundManager.playClick();
        pauseModal.classList.add('hidden');
        fn();
      };
    },
    syncAudioButtons
  };
}
