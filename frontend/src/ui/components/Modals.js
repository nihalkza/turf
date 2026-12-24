import { soundManager } from '../../systems/SoundManager.js';
import { statsManager } from '../../systems/StatsManager.js';

export function createModals(root) {
  const wrap = document.createElement('div');
  wrap.innerHTML = `
    <div id="how-modal" class="modal-backdrop hidden">
      <div class="glass-card stack">
        <h2 style="margin:0;font-family:Orbitron,sans-serif;color:#00d4ff;">HOW TO PLAY</h2>
        <div style="font-size:0.9rem;line-height:1.5;color:var(--text-muted);">
          <p style="margin:0 0 8px;"><strong>1. Capture Territory:</strong> Leave your zone to draw a glowing trail, then return to enclose and claim the area inside.</p>
          <p style="margin:0 0 8px;"><strong>2. Slice &amp; Eliminate:</strong> Cross your opponent's exposed trail to eliminate them immediately and win the match!</p>
          <p style="margin:0 0 8px;"><strong>3. Controls:</strong> Desktop uses <strong>WASD / Arrows</strong> (Space = Teleport). Mobile uses <strong>Touch Joystick / Swipe</strong> + Teleport button.</p>
          <p style="margin:0;"><strong>4. Power-Ups:</strong> ⚡ Speed (+45% for 5s), 🛡️ Shield (blocks 1 trail cut), 🌀 Teleport (warp home safely), 2X Double Points (8s), 🔭 Zoom Out (wider view 8s), 💥 6x6 Blast (captures 6x6 circle &amp; kills rivals inside), 🧲 Magnet (8s), 👻 Ghost (5s), ❄️ Freeze Bomb (3s).</p>
        </div>
        <button id="close-how-btn" class="btn btn-primary">GOT IT</button>
      </div>
    </div>

    <div id="settings-modal" class="modal-backdrop hidden">
      <div class="glass-card stack">
        <h2 style="margin:0;font-family:Orbitron,sans-serif;color:#a855f7;">SETTINGS</h2>
        <div class="toggle-row">
          <span>Theme Mode</span>
          <button id="toggle-theme-btn" class="btn btn-ghost" style="padding:8px 14px;">☀️ LIGHT</button>
        </div>
        <div class="toggle-row">
          <span>All Audio (SFX &amp; Music)</span>
          <button id="toggle-sfx-btn" class="btn btn-ghost" style="padding:8px 14px;">ON</button>
        </div>
        <div class="toggle-row" style="flex-direction:column;align-items:stretch;gap:8px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span>In-Game BG Volume</span>
            <span id="game-bg-vol-val" style="font-weight:700;color:#00d4ff;">20%</span>
          </div>
          <input id="game-bg-vol-slider" type="range" min="0" max="100" step="1" value="20" style="width:100%;accent-color:#00d4ff;cursor:pointer;" />
        </div>
        <button id="install-app-btn" class="btn btn-purple" style="padding:11px 14px;font-size:0.84rem;">📲 ADD TO HOME SCREEN (INSTALL APP)</button>
        <div id="install-app-hint" style="font-size:0.75rem;color:var(--text-muted);text-align:center;min-height:14px;"></div>
        <button id="close-settings-btn" class="btn btn-primary">DONE</button>
      </div>
    </div>

    <div id="pause-modal" class="modal-backdrop hidden">
      <div class="glass-card stack">
        <h2 style="margin:0;font-family:Orbitron,sans-serif;text-align:center;">MATCH PAUSED</h2>
        <p style="margin:0;font-size:0.86rem;color:var(--text-muted);text-align:center;">
          Note: Online matches continue live on the server while paused.
        </p>
        <button id="resume-match-btn" class="btn btn-primary">RESUME</button>
        <button id="leave-match-btn" class="btn btn-danger">LEAVE MATCH</button>
      </div>
    </div>

    <div id="stats-modal" class="modal-backdrop hidden">
      <div class="glass-card stack" style="max-width:460px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <h2 style="margin:0;font-family:Orbitron,sans-serif;color:#00d4ff;font-size:1.15rem;">📊 COMBAT TELEMETRY</h2>
          <span id="stats-winrate-badge" style="padding:4px 10px;border-radius:999px;font-family:Orbitron,sans-serif;font-size:0.72rem;font-weight:800;background:rgba(34,197,94,0.18);border:1px solid #22c55e;color:#86efac;">0% WIN RATE</span>
        </div>
        <div class="stats-winbar-track"><div id="stats-winbar-fill" class="stats-winbar-fill" style="width:0%;"></div></div>
        <div id="stats-grid" class="stats-tech-grid"></div>
        <div class="btn-row" style="grid-template-columns:1fr 1.6fr;">
          <button id="reset-stats-btn" class="btn btn-ghost" style="padding:10px;font-size:0.78rem;color:#fca5a5;border-color:rgba(239,68,68,0.35);">RESET</button>
          <button id="close-stats-btn" class="btn btn-primary" style="padding:10px;">CLOSE</button>
        </div>
      </div>
    </div>

    <div id="reconnect-modal" class="modal-backdrop hidden">
      <div class="glass-card stack" style="max-width:400px;text-align:center;">
        <h2 style="margin:0;font-family:Orbitron,sans-serif;color:#f59e0b;font-size:1.15rem;">⚠️ CONNECTION LOST</h2>
        <p id="reconnect-msg" style="margin:0;font-size:0.88rem;color:#64748b;">
          Network hiccup detected. Tap Retry to re-enter your live match!
        </p>
        <button id="retry-reconnect-btn" class="btn btn-primary">🔄 RETRY REJOIN</button>
        <button id="abort-reconnect-btn" class="btn btn-danger">🚪 EXIT TO MENU</button>
      </div>
    </div>
  `;
  root.appendChild(wrap);

  const howModal = wrap.querySelector('#how-modal');
  const settingsModal = wrap.querySelector('#settings-modal');
  const pauseModal = wrap.querySelector('#pause-modal');
  const statsModal = wrap.querySelector('#stats-modal');
  const reconnectModal = wrap.querySelector('#reconnect-modal');
  const reconnectMsg = wrap.querySelector('#reconnect-msg');
  const retryReconnectBtn = wrap.querySelector('#retry-reconnect-btn');
  const abortReconnectBtn = wrap.querySelector('#abort-reconnect-btn');
  const themeBtn = wrap.querySelector('#toggle-theme-btn');
  const statsGrid = wrap.querySelector('#stats-grid');
  const statsWinBadge = wrap.querySelector('#stats-winrate-badge');
  const statsWinFill = wrap.querySelector('#stats-winbar-fill');
  const sfxBtn = wrap.querySelector('#toggle-sfx-btn');
  const bgVolSlider = wrap.querySelector('#game-bg-vol-slider');
  const bgVolVal = wrap.querySelector('#game-bg-vol-val');
  const installBtn = wrap.querySelector('#install-app-btn');
  const installHint = wrap.querySelector('#install-app-hint');
  let deferredInstallPrompt = null;

  const isStandalone = () =>
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: fullscreen)').matches ||
    window.navigator.standalone === true;

  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferredInstallPrompt = e;
    installHint.textContent = '';
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    installBtn.textContent = '✅ APP INSTALLED';
    installBtn.disabled = true;
    installHint.textContent = 'Installed on your device!';
  });

  installBtn.onclick = async () => {
    soundManager.playClick();
    if (isStandalone()) {
      installHint.textContent = 'You are already playing the installed app!';
      return;
    }
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      const res = await deferredInstallPrompt.userChoice;
      if (res?.outcome === 'accepted') {
        installHint.textContent = 'Installing Territory Thief...';
      }
      deferredInstallPrompt = null;
      return;
    }
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    installHint.textContent = isIos
      ? 'On iPhone/iPad: tap Share (⎋) → "Add to Home Screen".'
      : 'Open browser menu (⋮) → "Install app" or "Add to Home screen".';
  };

  const syncAudioButtons = () => {
    const audioOn = !soundManager.isMuted();
    sfxBtn.textContent = audioOn ? 'ON' : 'MUTED';
    sfxBtn.style.borderColor = audioOn ? '#00d4ff' : '#ef4444';
    bgVolSlider.value = String(soundManager.gameBgVolumePct);
    bgVolVal.textContent = `${soundManager.gameBgVolumePct}%`;
    const theme = localStorage.getItem('tt_theme') || 'light';
    if (themeBtn) themeBtn.textContent = theme === 'light' ? '☀️ LIGHT' : '🌙 DARK';
  };

  if (themeBtn) {
    themeBtn.onclick = () => {
      const cur = localStorage.getItem('tt_theme') || 'light';
      const next = cur === 'light' ? 'dark' : 'light';
      localStorage.setItem('tt_theme', next);
      document.documentElement.setAttribute('data-theme', next);
      window.dispatchEvent(new CustomEvent('tt-theme-change', { detail: next }));
      soundManager.playClick();
      syncAudioButtons();
    };
  }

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
    soundManager.setMuted(!soundManager.isMuted());
    soundManager.playClick();
    syncAudioButtons();
  };
  bgVolSlider.oninput = () => {
    soundManager.setGameBgVolumePct(bgVolSlider.value);
    bgVolVal.textContent = `${soundManager.gameBgVolumePct}%`;
  };

  const renderStats = () => {
    const s = statsManager.getStats();
    statsWinBadge.textContent = `${s.winRate}% WIN RATE`;
    statsWinFill.style.width = `${s.winRate}%`;
    const cards = [
      { icon: '🏆', label: 'VICTORIES', val: s.wins, col: '#22c55e' },
      { icon: '💀', label: 'DEFEATS', val: s.defeats, col: '#ef4444' },
      { icon: '🔥', label: 'BEST KILLS / MATCH', val: s.bestKillsInMatch, col: '#f97316' },
      { icon: '✂️', label: 'TOTAL KILLS', val: s.totalKills, col: '#00d4ff' },
      { icon: '🗺️', label: 'PEAK TERRITORY', val: `${s.bestTerritoryPct}%`, col: '#a855f7' },
      { icon: '⚡', label: 'BEST WIN STREAK', val: s.bestStreak, col: '#facc15' },
      { icon: '🎮', label: 'MATCHES PLAYED', val: s.matches, col: '#38bdf8' },
      { icon: '💎', label: 'POWER-UPS USED', val: s.powerUpsCollected, col: '#ec4899' }
    ];
    statsGrid.innerHTML = cards
      .map(
        c => `
      <div class="stat-tech-card" style="border-color:${c.col}44;">
        <div class="stat-tech-icon">${c.icon}</div>
        <div class="stat-tech-val" style="color:${c.col};">${c.val}</div>
        <div class="stat-tech-lbl">${c.label}</div>
      </div>`
      )
      .join('');
  };

  wrap.querySelector('#close-stats-btn').onclick = () => {
    soundManager.playClick();
    statsModal.classList.add('hidden');
  };
  wrap.querySelector('#reset-stats-btn').onclick = () => {
    soundManager.playClick();
    statsManager.reset();
    renderStats();
  };

  return {
    openHow: () => howModal.classList.remove('hidden'),
    openStats: () => {
      renderStats();
      statsModal.classList.remove('hidden');
    },
    openSettings: () => {
      syncAudioButtons();
      settingsModal.classList.remove('hidden');
    },
    openPause: () => pauseModal.classList.remove('hidden'),
    closePause: () => pauseModal.classList.add('hidden'),
    openReconnect: (onRetry, onAbort) => {
      reconnectMsg.textContent = 'Network hiccup detected. Tap Retry to re-enter your live match!';
      retryReconnectBtn.disabled = false;
      retryReconnectBtn.textContent = '🔄 RETRY REJOIN';
      retryReconnectBtn.onclick = async () => {
        soundManager.playClick();
        retryReconnectBtn.disabled = true;
        retryReconnectBtn.textContent = 'RECONNECTING...';
        const ok = await onRetry();
        if (ok) {
          reconnectModal.classList.add('hidden');
        } else {
          retryReconnectBtn.disabled = false;
          retryReconnectBtn.textContent = '🔄 RETRY REJOIN';
          reconnectMsg.textContent = 'Still offline — check your internet & tap Retry again!';
        }
      };
      abortReconnectBtn.onclick = () => {
        soundManager.playClick();
        reconnectModal.classList.add('hidden');
        onAbort();
      };
      reconnectModal.classList.remove('hidden');
    },
    closeReconnect: () => reconnectModal.classList.add('hidden'),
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
