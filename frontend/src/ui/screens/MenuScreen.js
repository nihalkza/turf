import { colyseusClient } from '../../multiplayer/ColyseusClient.js';
import { soundManager } from '../../systems/SoundManager.js';
import { statsManager } from '../../systems/StatsManager.js';

const NEWS_ITEMS = [
  '🔥 PRO TIP: Arena boundary ke paas chalne par +24% extra speed milti hai — fast escape ke liye use karo!',
  '💥 POWER SECRET: 4x4 Blast har 10s me spawn hota hai — touch karte hi huge circle capture!',
  '✂️ SLICE RULE: Enemy ki tail katne par unka poora territory area turant neutralize ho jata hai!',
  '🛡️ DEFENSE HACK: Shield active ho to 1 baar tail cut hone se bach sakte ho — risky loop ke liye best!',
  '🔭 TACTIC: Zoom Out 8s ke liye poora battleground dikhata hai — hidden enemies spot karo!',
  '🌀 ESCAPE: Teleport button dabate hi aap turant apne safe base me wapas aa jaoge!',
  '🏆 CONQUEST: Opponent ka poora base gher lo — bina tail kate bhi wo eliminate ho jayega!',
  '⚔️ SHADOW REALM: Bina internet ke bhi 4 smart rivals ke saath practice karke apni skills sharp karo!',
  '⚡ SPEED BOOST: +45% turbo speed for 5 seconds — chase down any exposed trail!',
  '💎 ARENA NEWS: Instant 180° reverse steering active — up jaate hue turant down turn maaro!'
];

function buildShuffledNewsText() {
  const copy = [...NEWS_ITEMS];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.join('   •   ') + '   •   ';
}

export function createMenuScreen(root, actions) {
  const el = document.createElement('section');
  el.id = 'menu-screen';
  el.className = 'screen';
  el.innerHTML = `
    <div class="menu-app-shell">
      <img class="menu-bg-img" src="./home-bg.jpg" alt="" />
      <div class="menu-bg-overlay"></div>
      <div class="ambient-orb ambient-orb-1"></div>
      <div class="ambient-orb ambient-orb-2"></div>

      <div class="news-ribbon">
        <span class="news-badge">LIVE</span>
        <div class="news-marquee-viewport">
          <div id="news-marquee-track" class="news-marquee-track"></div>
        </div>
      </div>

      <div class="menu-carousel-viewport">
        <div id="menu-pages-track" class="menu-pages-track" style="transform:translateX(-40%);">
          <!-- PANEL 0: GUIDE -->
          <div class="menu-page" data-page="0">
            <div class="menu-page-inner">
              <div class="page-head-row">
                <h2 class="page-head-title" style="color:#00d4ff;">❓ BATTLE GUIDE</h2>
                <button type="button" class="chip-btn page-back-home">✕ HOME</button>
              </div>
              <div class="guide-cards-stack">
                <div class="guide-card" style="border-color:rgba(0,212,255,0.4);">
                  <div class="guide-card-icon">🎨</div>
                  <div class="guide-card-body">
                    <strong>DRAW &amp; ENCLOSE</strong>
                    <span>Leave your zone to draw a glowing trail, then return home to claim everything inside!</span>
                  </div>
                </div>
                <div class="guide-card" style="border-color:rgba(244,63,94,0.45);">
                  <div class="guide-card-icon">✂️</div>
                  <div class="guide-card-body">
                    <strong>SLICE &amp; CONQUER</strong>
                    <span>Cross an enemy's exposed trail to Thanos-snap them &amp; erase their turf!</span>
                  </div>
                </div>
                <div class="guide-card" style="border-color:rgba(168,85,247,0.45);">
                  <div class="guide-card-icon">🏰</div>
                  <div class="guide-card-body">
                    <strong>BASE SWALLOW RULE</strong>
                    <span>Surround a rival's entire territory to eliminate them even without cutting their tail!</span>
                  </div>
                </div>
                <div class="guide-card" style="border-color:rgba(34,197,94,0.45);">
                  <div class="guide-card-icon">🕹️</div>
                  <div class="guide-card-body">
                    <strong>INSTANT CONTROLS</strong>
                    <span>Mobile: Swipe / Virtual Joystick + Teleport. Desktop: WASD / Arrows + Space. Instant 180° turns!</span>
                  </div>
                </div>
                <div class="guide-card" style="border-color:rgba(250,204,21,0.45);">
                  <div class="guide-card-icon">🔥</div>
                  <div class="guide-card-body">
                    <strong>EDGE SPEED BOOST</strong>
                    <span>Ride near the outer neon arena wall for +24% extra speed to outrun hunters!</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- PANEL 1: STATS -->
          <div class="menu-page" data-page="1">
            <div class="menu-page-inner">
              <div class="page-head-row">
                <h2 class="page-head-title" style="color:#38bdf8;">📊 COMBAT TELEMETRY</h2>
                <button type="button" class="chip-btn page-back-home">✕ HOME</button>
              </div>
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                <span style="font-size:0.76rem;color:#94a3b8;font-weight:700;">CAREER WIN RATE</span>
                <span id="home-stats-winrate" style="padding:4px 10px;border-radius:999px;font-family:Orbitron,sans-serif;font-size:0.72rem;font-weight:800;background:rgba(34,197,94,0.18);border:1px solid #22c55e;color:#86efac;">0% WIN RATE</span>
              </div>
              <div class="stats-winbar-track"><div id="home-stats-winbar" class="stats-winbar-fill" style="width:0%;"></div></div>
              <div id="home-stats-grid" class="stats-tech-grid"></div>
              <button id="home-reset-stats-btn" type="button" class="btn btn-ghost" style="padding:10px;font-size:0.78rem;color:#fca5a5;border-color:rgba(239,68,68,0.35);">RESET CAREER STATS</button>
            </div>
          </div>

          <!-- PANEL 2: HOME (CENTER DEFAULT) -->
          <div class="menu-page" data-page="2">
            <div class="menu-page-inner menu-home-inner">
              <div class="menu-top-bar">
                <div style="text-align:left;">
                  <h1 class="brand-title" style="text-align:left;font-size:clamp(1.45rem,5vw,2rem);">TERRITORY THIEF</h1>
                  <p class="brand-sub" style="text-align:left;margin:2px 0 0;font-size:0.7rem;">CAPTURE • SLICE • CONQUER</p>
                </div>
              </div>

              <div>
                <label class="field-label" for="nickname-input">Player Name</label>
                <input id="nickname-input" class="neon-input" type="text" maxlength="16" placeholder="Enter your name..." value="CyberThief" />
              </div>

              <div class="open-rooms-box">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <span class="field-label" style="margin:0;">Open Rooms</span>
                  <button id="refresh-rooms-btn" type="button" class="chip-btn" style="padding:4px 10px;">↻ Refresh</button>
                </div>
                <div id="open-rooms-list" class="open-rooms-list">
                  <div style="font-size:0.78rem;color:#64748b;text-align:center;padding:4px 0;">Checking open rooms...</div>
                </div>
              </div>

              <div class="chat-input-row">
                <input id="join-code-input" class="neon-input code-input" type="text" maxlength="6" placeholder="ENTER 6-CHAR CODE" style="padding:11px 12px;font-size:0.9rem;" />
                <button id="join-room-btn" class="btn btn-purple" style="width:auto;padding:11px 18px;font-size:0.86rem;flex-shrink:0;">JOIN</button>
              </div>

              <div id="menu-error" class="error-banner" style="min-height:16px;"></div>
            </div>
          </div>

          <!-- PANEL 3: POWERS -->
          <div class="menu-page" data-page="3">
            <div class="menu-page-inner">
              <div class="page-head-row">
                <h2 class="page-head-title" style="color:#facc15;">⚡ ARENA POWERS</h2>
                <button type="button" class="chip-btn page-back-home">✕ HOME</button>
              </div>
              <div class="guide-cards-stack">
                <div class="guide-card" style="border-color:rgba(249,115,22,0.55);">
                  <div class="guide-card-icon">💥</div>
                  <div class="guide-card-body">
                    <strong>6x6 BLAST <span class="pu-dur">Every 10s</span></strong>
                    <span>Pauses briefly &amp; expands a massive 6x6 circular wave — eliminates rivals caught inside!</span>
                  </div>
                </div>
                <div class="guide-card" style="border-color:rgba(244,63,94,0.5);">
                  <div class="guide-card-icon">🧲</div>
                  <div class="guide-card-body">
                    <strong>MAGNET <span class="pu-dur">8s</span></strong>
                    <span>Pulls nearby power-ups toward you &amp; widens every capture with a magnetic halo!</span>
                  </div>
                </div>
                <div class="guide-card" style="border-color:rgba(226,232,240,0.5);">
                  <div class="guide-card-icon">👻</div>
                  <div class="guide-card-body">
                    <strong>GHOST MODE <span class="pu-dur">5s</span></strong>
                    <span>Phase through enemies — nobody can cut your tail while Ghost is active!</span>
                  </div>
                </div>
                <div class="guide-card" style="border-color:rgba(56,189,248,0.55);">
                  <div class="guide-card-icon">❄️</div>
                  <div class="guide-card-body">
                    <strong>FREEZE BOMB <span class="pu-dur">3s</span></strong>
                    <span>Freezes all enemy players in place for 3 seconds — slice their exposed tails!</span>
                  </div>
                </div>
                <div class="guide-card" style="border-color:rgba(14,165,233,0.5);">
                  <div class="guide-card-icon">🔭</div>
                  <div class="guide-card-body">
                    <strong>ZOOM OUT <span class="pu-dur">8s</span></strong>
                    <span>Smoothly zooms out your camera so you see a huge chunk of the arena!</span>
                  </div>
                </div>
                <div class="guide-card" style="border-color:rgba(250,204,21,0.5);">
                  <div class="guide-card-icon">⚡</div>
                  <div class="guide-card-body">
                    <strong>TURBO SPEED <span class="pu-dur">5s</span></strong>
                    <span>+45% movement speed to hunt down exposed rival trails!</span>
                  </div>
                </div>
                <div class="guide-card" style="border-color:rgba(56,189,248,0.5);">
                  <div class="guide-card-icon">🛡️</div>
                  <div class="guide-card-body">
                    <strong>TRAIL SHIELD <span class="pu-dur">5s</span></strong>
                    <span>Blocks 1 enemy trail cut so you can carve risky loops safely!</span>
                  </div>
                </div>
                <div class="guide-card" style="border-color:rgba(192,132,252,0.5);">
                  <div class="guide-card-icon">🌀</div>
                  <div class="guide-card-body">
                    <strong>TELEPORT <span class="pu-dur">1-Use</span></strong>
                    <span>Tap Teleport anytime to instantly warp back inside your safe territory!</span>
                  </div>
                </div>
                <div class="guide-card" style="border-color:rgba(34,197,94,0.5);">
                  <div class="guide-card-icon">2X</div>
                  <div class="guide-card-body">
                    <strong>DOUBLE POINTS <span class="pu-dur">8s</span></strong>
                    <span>Earn 2x score bonus on every territory cell you capture!</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- PANEL 4: SETTINGS -->
          <div class="menu-page" data-page="4">
            <div class="menu-page-inner">
              <div class="page-head-row">
                <h2 class="page-head-title" style="color:#c084fc;">⚙️ SETTINGS</h2>
                <button type="button" class="chip-btn page-back-home">✕ HOME</button>
              </div>
              <div class="guide-cards-stack">
                <div class="toggle-row" style="padding:14px;">
                  <span>🎨 Theme Mode</span>
                  <button id="home-toggle-theme-btn" type="button" class="btn btn-ghost" style="width:auto;padding:8px 16px;">☀️ LIGHT</button>
                </div>
                <div class="toggle-row" style="padding:14px;">
                  <span>🔊 All Audio (SFX &amp; Music)</span>
                  <button id="home-toggle-audio-btn" type="button" class="btn btn-ghost" style="width:auto;padding:8px 16px;">ON</button>
                </div>
                <div class="toggle-row" style="flex-direction:column;align-items:stretch;gap:10px;padding:14px;">
                  <div style="display:flex;justify-content:space-between;align-items:center;">
                    <span>🎵 In-Game BG Volume</span>
                    <span id="home-bg-vol-val" style="font-weight:700;color:#00d4ff;">20%</span>
                  </div>
                  <input id="home-bg-vol-slider" type="range" min="0" max="100" step="1" value="20" style="width:100%;accent-color:#00d4ff;cursor:pointer;" />
                </div>
                <button id="home-install-btn" type="button" class="btn btn-purple" style="padding:13px 16px;font-size:0.86rem;">📲 ADD TO HOME SCREEN (INSTALL APP)</button>
                <div id="home-install-hint" style="font-size:0.76rem;color:#94a3b8;text-align:center;min-height:16px;"></div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div id="play-mode-popover" class="play-mode-popover hidden" role="dialog" aria-label="Choose Battle Mode">
        <div class="popover-title">CHOOSE YOUR REALM</div>
        <div class="offline-mode-block">
          <div class="offline-mode-tabs" role="group" aria-label="Shadow Realm Rules" style="flex-wrap:wrap;">
            <button id="off-mode-win" type="button" class="off-mode-tab active">🏆 Win</button>
            <button id="off-mode-endless" type="button" class="off-mode-tab">♾️ Endless</button>
            <button id="off-mode-fun" type="button" class="off-mode-tab">🔥 Fun</button>
            <button id="off-mode-team" type="button" class="off-mode-tab">🤝 Team</button>
            <button id="off-mode-fog" type="button" class="off-mode-tab hidden">🌑 Fog</button>
          </div>
          <button id="play-offline-btn" type="button" class="mode-choice-btn mode-shadow">
            <span class="mode-choice-icon">⚔️</span>
            <span class="mode-choice-text">
              <strong>SHADOW REALM</strong>
              <small id="off-mode-desc">5P Win Mode • Cut all rivals or hit 100%</small>
            </span>
          </button>
        </div>
        <button id="play-online-btn" type="button" class="mode-choice-btn mode-cyber">
          <span class="mode-choice-icon">⚡</span>
          <span class="mode-choice-text">
            <strong>CYBER ARENA</strong>
            <small>Online • Create Room &amp; Battle Friends</small>
          </span>
        </button>
      </div>

      <nav class="menu-thumb-dock" aria-label="Game Actions">
        <button id="how-btn" type="button" class="dock-btn" data-tab="0">
          <span class="dock-icon">❓</span>
          <span class="dock-label">GUIDE</span>
        </button>

        <button id="stats-btn" type="button" class="dock-btn" data-tab="1">
          <span class="dock-icon">📊</span>
          <span class="dock-label">STATS</span>
        </button>

        <button id="play-mode-btn" type="button" class="dock-play-center" title="Choose Battle Mode">
          <span class="dock-play-ring"></span>
          <svg class="dock-play-svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M8 5.14v14l11-7-11-7z"/>
          </svg>
          <span class="dock-play-text">PLAY</span>
        </button>

        <button id="powers-dock-btn" type="button" class="dock-btn" data-tab="3">
          <span class="dock-icon">⚡</span>
          <span class="dock-label">POWERS</span>
        </button>

        <button id="settings-btn" type="button" class="dock-btn" data-tab="4">
          <span class="dock-icon">⚙️</span>
          <span class="dock-label">SETTINGS</span>
        </button>
      </nav>
    </div>
  `;
  root.appendChild(el);

  const pagesTrack = el.querySelector('#menu-pages-track');
  const menuPages = el.querySelectorAll('.menu-page');
  const dockBtns = el.querySelectorAll('.dock-btn[data-tab]');
  let activePage = 2; // 2 = Home

  const renderHomeStats = () => {
    const s = statsManager.getStats();
    el.querySelector('#home-stats-winrate').textContent = `${s.winRate}% WIN RATE`;
    el.querySelector('#home-stats-winbar').style.width = `${s.winRate}%`;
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
    el.querySelector('#home-stats-grid').innerHTML = cards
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

  const audioToggleBtn = el.querySelector('#home-toggle-audio-btn');
  const themeToggleBtn = el.querySelector('#home-toggle-theme-btn');
  const bgVolSlider = el.querySelector('#home-bg-vol-slider');
  const bgVolVal = el.querySelector('#home-bg-vol-val');
  const installBtn = el.querySelector('#home-install-btn');
  const installHint = el.querySelector('#home-install-hint');
  let deferredInstallPrompt = null;

  const syncHomeSettings = () => {
    const on = !soundManager.isMuted();
    audioToggleBtn.textContent = on ? 'ON' : 'MUTED';
    audioToggleBtn.style.borderColor = on ? '#00d4ff' : '#ef4444';
    const theme = localStorage.getItem('tt_theme') || 'light';
    if (themeToggleBtn) {
      themeToggleBtn.textContent = theme === 'light' ? '☀️ LIGHT' : '🌙 DARK';
    }
    bgVolSlider.value = String(soundManager.gameBgVolumePct);
    bgVolVal.textContent = `${soundManager.gameBgVolumePct}%`;
  };

  if (themeToggleBtn) {
    themeToggleBtn.onclick = () => {
      const cur = localStorage.getItem('tt_theme') || 'light';
      const next = cur === 'light' ? 'dark' : 'light';
      localStorage.setItem('tt_theme', next);
      document.documentElement.setAttribute('data-theme', next);
      window.dispatchEvent(new CustomEvent('tt-theme-change', { detail: next }));
      soundManager.playClick();
      syncHomeSettings();
    };
  }
  window.addEventListener('tt-theme-change', syncHomeSettings);

  audioToggleBtn.onclick = () => {
    soundManager.setMuted(!soundManager.isMuted());
    soundManager.playClick();
    syncHomeSettings();
  };

  bgVolSlider.oninput = () => {
    soundManager.setGameBgVolumePct(bgVolSlider.value);
    bgVolVal.textContent = `${soundManager.gameBgVolumePct}%`;
  };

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
    const standalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      window.matchMedia?.('(display-mode: fullscreen)').matches ||
      window.navigator.standalone === true;
    if (standalone) {
      installHint.textContent = 'You are already playing the installed app!';
      return;
    }
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      const res = await deferredInstallPrompt.userChoice;
      if (res?.outcome === 'accepted') installHint.textContent = 'Installing Territory Thief...';
      deferredInstallPrompt = null;
      return;
    }
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    installHint.textContent = isIos
      ? 'On iPhone/iPad: tap Share (⎋) → "Add to Home Screen".'
      : 'Open browser menu (⋮) → "Install app" or "Add to Home screen".';
  };

  const setActivePage = pageIdx => {
    activePage = pageIdx;
    pagesTrack.style.transform = `translateX(-${pageIdx * 20}%)`;
    menuPages.forEach((pg, idx) => {
      pg.classList.remove('page-active');
      if (idx === pageIdx) {
        void pg.offsetWidth;
        pg.classList.add('page-active');
      }
    });
    dockBtns.forEach(btn => {
      btn.classList.toggle('dock-btn-active', Number(btn.dataset.tab) === pageIdx);
    });
    if (pageIdx === 1) renderHomeStats();
    if (pageIdx === 4) syncHomeSettings();
  };

  el.querySelectorAll('.page-back-home').forEach(btn => {
    btn.onclick = () => {
      soundManager.playClick();
      setActivePage(2);
    };
  });

  el.querySelector('#home-reset-stats-btn').onclick = () => {
    soundManager.playClick();
    statsManager.reset();
    renderHomeStats();
  };

  const nameInput = el.querySelector('#nickname-input');
  const savedName = localStorage.getItem('tt_player_name');
  if (savedName) nameInput.value = savedName;
  nameInput.addEventListener('input', () => {
    const val = nameInput.value.trim();
    if (val) localStorage.setItem('tt_player_name', val);
  });
  const getSavedName = (fallback = 'CyberThief') => {
    const val = nameInput.value.trim() || fallback;
    localStorage.setItem('tt_player_name', val);
    return val;
  };

  const codeInput = el.querySelector('#join-code-input');
  const errEl = el.querySelector('#menu-error');
  const playModeBtn = el.querySelector('#play-mode-btn');
  const playPopover = el.querySelector('#play-mode-popover');
  const offModeWinBtn = el.querySelector('#off-mode-win');
  const offModeEndlessBtn = el.querySelector('#off-mode-endless');
  const offModeFunBtn = el.querySelector('#off-mode-fun');
  const offModeTeamBtn = el.querySelector('#off-mode-team');
  const offModeFogBtn = el.querySelector('#off-mode-fog');
  const offModeDesc = el.querySelector('#off-mode-desc');
  const createBtn = el.querySelector('#play-online-btn');
  const offlineBtn = el.querySelector('#play-offline-btn');

  const savedOffMode = localStorage.getItem('tt_offline_mode');
  const validOffModes = ['win', 'endless', 'fun', 'team'];
  let offlineMode = validOffModes.includes(savedOffMode) ? savedOffMode : 'win';
  const syncOfflineModeUi = () => {
    offModeWinBtn.classList.toggle('active', offlineMode === 'win');
    offModeEndlessBtn.classList.toggle('active', offlineMode === 'endless');
    offModeFunBtn.classList.toggle('active', offlineMode === 'fun');
    offModeTeamBtn.classList.toggle('active', offlineMode === 'team');
    offModeFogBtn.classList.toggle('active', offlineMode === 'fog');
    offModeDesc.textContent =
      offlineMode === 'endless'
        ? '1v1 Endless • Pro Rival (8/10), race to 100%'
        : offlineMode === 'fun'
          ? '5P Fun • Slice tail to claim cut-to-base turf!'
          : offlineMode === 'team'
            ? '3v3 Team Battle • Alpha 🔵 vs Bravo 🔴 (teammates safe!)'
            : offlineMode === 'fog'
              ? '5P Fog of War • Dark arena with torchlight around you!'
              : '5P Win Mode • Cut all rivals or hit 100%';
  };
  syncOfflineModeUi();

  const setOffMode = m => {
    soundManager.playClick();
    offlineMode = m;
    localStorage.setItem('tt_offline_mode', m);
    syncOfflineModeUi();
  };
  offModeWinBtn.onclick = e => { e.stopPropagation(); setOffMode('win'); };
  offModeEndlessBtn.onclick = e => { e.stopPropagation(); setOffMode('endless'); };
  offModeFunBtn.onclick = e => { e.stopPropagation(); setOffMode('fun'); };
  offModeTeamBtn.onclick = e => { e.stopPropagation(); setOffMode('team'); };
  offModeFogBtn.onclick = e => { e.stopPropagation(); setOffMode('fog'); };

  const joinBtn = el.querySelector('#join-room-btn');
  const openRoomsList = el.querySelector('#open-rooms-list');
  const refreshRoomsBtn = el.querySelector('#refresh-rooms-btn');
  const newsTrack = el.querySelector('#news-marquee-track');

  const refreshNewsRibbon = () => {
    const text = buildShuffledNewsText();
    newsTrack.textContent = `${text}${text}`;
  };
  refreshNewsRibbon();

  const closePopover = () => playPopover.classList.add('hidden');

  const joinWithCode = async code => {
    errEl.textContent = '';
    createBtn.disabled = true;
    joinBtn.disabled = true;
    try {
      await actions.onJoinRoom(code, getSavedName('Player'));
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
          '<div style="font-size:0.78rem;color:#64748b;text-align:center;padding:4px 0;">No open rooms right now — tap ▶ PLAY below!</div>';
        return;
      }

      for (const r of rooms) {
        const row = document.createElement('div');
        row.className = 'open-room-row';

        const left = document.createElement('div');
        left.style.cssText = 'display:flex;flex-direction:column;gap:2px;min-width:0;';

        const top = document.createElement('div');
        top.style.cssText = 'font-size:0.82rem;font-weight:700;color:var(--text-main);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
        top.textContent = `👑 ${r.hostName} • ${r.gameMode === 'endless' ? '♾️ Endless' : r.gameMode === 'fun' ? '🔥 Fun' : r.gameMode === 'team' ? '🤝 Team' : '🏆 Win'}`;

        const sub = document.createElement('div');
        sub.style.cssText = 'font-size:0.72rem;color:var(--text-muted);';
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

  playModeBtn.onclick = e => {
    e.stopPropagation();
    soundManager.playClick();
    if (activePage !== 2) setActivePage(2);
    playPopover.classList.toggle('hidden');
  };

  el.addEventListener('click', e => {
    if (!playPopover.classList.contains('hidden') && !playPopover.contains(e.target) && !playModeBtn.contains(e.target)) {
      closePopover();
    }
  });

  createBtn.onclick = async () => {
    soundManager.playClick();
    closePopover();
    errEl.textContent = '';
    createBtn.disabled = true;
    joinBtn.disabled = true;
    try {
      await actions.onCreateRoom(getSavedName('Player 1'));
    } catch (err) {
      errEl.textContent = err?.message || 'Failed to create room.';
    } finally {
      createBtn.disabled = false;
      joinBtn.disabled = false;
    }
  };

  joinBtn.onclick = () => {
    soundManager.playClick();
    closePopover();
    joinWithCode(codeInput.value.trim());
  };

  offlineBtn.onclick = () => {
    soundManager.playClick();
    closePopover();
    actions.onPlayOffline?.(getSavedName('CyberThief'), offlineMode);
  };

  dockBtns.forEach(btn => {
    btn.onclick = () => {
      soundManager.playClick();
      closePopover();
      const tab = Number(btn.dataset.tab);
      setActivePage(activePage === tab ? 2 : tab);
    };
  });

  return {
    show: () => {
      errEl.textContent = '';
      closePopover();
      refreshNewsRibbon();
      setActivePage(2);
      el.classList.remove('hidden');
      loadOpenRooms();
    },
    hide: () => {
      closePopover();
      el.classList.add('hidden');
    },
    setError: msg => {
      errEl.textContent = msg || '';
    }
  };
}
