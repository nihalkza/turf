import { getArenaBoundaryPoints, parseArenaParams } from '../../game/ArenaShape.js';
import { roomManager } from '../../multiplayer/RoomManager.js';
import { soundManager } from '../../systems/SoundManager.js';

const COLOR_BY_INDEX = {
  1: '#00d4ff',
  2: '#a855f7',
  3: '#22c55e',
  4: '#f59e0b',
  5: '#f43f5e',
  6: '#38bdf8'
};

function hexToAbgr(hex) {
  const num = parseInt((hex || '#00d4ff').replace('#', ''), 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return ((0xff << 24) | (b << 16) | (g << 8) | r) >>> 0;
}

export function createGameHudScreen(root, actions) {
  const el = document.createElement('section');
  el.id = 'hud-screen';
  el.className = 'screen hidden';
  el.innerHTML = `
    <div class="hud-top-wrap">
      <div class="hud-top">
        <div class="hud-player">
          <div class="hud-pname">
            <span id="hud-me-dot" class="color-swatch" style="width:11px;height:11px;background:#00d4ff;"></span>
            <span id="hud-me-name">You</span>
          </div>
          <div id="hud-me-pct" class="hud-pct" style="color:#00d4ff;">0.0%</div>
          <div id="hud-me-score" class="hud-score">0 pts</div>
        </div>

        <div class="hud-center">
          <div id="hud-timer" class="hud-timer">03:00</div>
          <div id="hud-conn" class="conn-pill">
            <span class="conn-dot"></span>
            <span id="hud-conn-text">Live</span>
          </div>
        </div>

        <div class="hud-player right">
          <div class="hud-pname">
            <span id="hud-lead-name">Leader</span>
            <span id="hud-lead-dot" class="color-swatch" style="width:11px;height:11px;background:#a855f7;"></span>
          </div>
          <div id="hud-lead-pct" class="hud-pct" style="color:#c084fc;">0.0%</div>
          <div id="hud-alive-count" class="hud-score">2/2 Alive</div>
        </div>
      </div>
      <div id="tug-bar" class="tug-bar" style="justify-content:flex-start;"></div>
      <div id="standings-strip" class="standings-strip"></div>
    </div>

    <div id="pu-toast" class="pu-toast hidden"></div>
    <div id="kill-streak-banner" class="kill-streak-banner hidden" aria-hidden="true"></div>
    <div id="respawn-banner" class="pu-toast hidden" style="top:50%;transform:translate(-50%,-50%);font-size:0.95rem;padding:12px 20px;border-color:#ef4444;"></div>
    <div id="spectate-bar" class="pu-toast hidden" style="top:auto;bottom:78px;pointer-events:auto;display:flex;flex-direction:column;align-items:center;gap:6px;padding:8px 14px;">
      <div style="display:flex;align-items:center;gap:8px;">
        <button id="spec-prev-btn" class="chip-btn" style="padding:4px 9px;">◀</button>
        <span id="spec-label">👁️ SPECTATING</span>
        <button id="spec-next-btn" class="chip-btn" style="padding:4px 9px;">▶</button>
      </div>
      <div style="display:flex;gap:6px;width:100%;">
        <button id="spec-rejoin-btn" class="btn btn-primary" style="flex:1;padding:7px 10px;font-size:0.75rem;border-radius:999px;">🔄 NEW GAME</button>
        <button id="spec-exit-btn" class="btn btn-danger" style="flex:1;padding:7px 10px;font-size:0.75rem;border-radius:999px;">🚪 EXIT</button>
      </div>
    </div>
    <div id="countdown-banner" class="countdown-banner hidden">3</div>

    <div class="minimap-box minimap-top-right">
      <canvas id="hud-minimap" width="140" height="140"></canvas>
    </div>

    <div class="hud-bottom">
      <div style="display:flex;align-items:flex-end;gap:10px;">
        <div id="powerup-bar" class="powerup-bar"></div>
      </div>
      <div class="hud-actions">
        <button id="teleport-btn" class="teleport-btn hidden">🌀 TELEPORT</button>
        <button id="exit-match-btn" class="btn btn-danger" style="padding:10px 12px;font-size:0.76rem;border-radius:14px;">🚪 EXIT</button>
        <button id="pause-btn" class="btn btn-ghost" style="padding:10px 13px;">❚❚</button>
      </div>
    </div>
  `;
  root.appendChild(el);

  const meDot = el.querySelector('#hud-me-dot');
  const meName = el.querySelector('#hud-me-name');
  const mePct = el.querySelector('#hud-me-pct');
  const meScore = el.querySelector('#hud-me-score');

  const leadDot = el.querySelector('#hud-lead-dot');
  const leadName = el.querySelector('#hud-lead-name');
  const leadPct = el.querySelector('#hud-lead-pct');
  const aliveCountEl = el.querySelector('#hud-alive-count');

  const timerEl = el.querySelector('#hud-timer');
  const connPill = el.querySelector('#hud-conn');
  const connText = el.querySelector('#hud-conn-text');
  const puBar = el.querySelector('#powerup-bar');
  const teleportBtn = el.querySelector('#teleport-btn');
  const countdownEl = el.querySelector('#countdown-banner');
  const mmCanvas = el.querySelector('#hud-minimap');
  const mmCtx = mmCanvas.getContext('2d');
  const mmBuf = document.createElement('canvas');
  mmBuf.width = 140;
  mmBuf.height = 140;
  const mmBufCtx = mmBuf.getContext('2d');
  const mmImgData = mmBufCtx.createImageData(140, 140);
  const mmPixels = new Uint32Array(mmImgData.data.buffer);
  const getNeutralMmColor = () =>
    (localStorage.getItem('tt_theme') || 'light') === 'light' ? 0xfff0e8e2 : 0xff20110b;
  // ABGR little-endian packed colors for fast single-pass minimap buffer writes
  const MM_COLORS = new Uint32Array([
    getNeutralMmColor(),
    0xffcca800, // 1: #00a8cc -> R=00, G=a8, B=cc, A=ff => 0xffcca800
    0xffea3393, // 2: #9333ea -> R=93, G=33, B=ea, A=ff => 0xffea3393
    0xff4aa316, // 3: #16a34a -> R=16, G=a3, B=4a, A=ff => 0xff4aa316
    0xff0677d9, // 4: #d97706 -> R=d9, G=77, B=06, A=ff => 0xff0677d9
    0xff481de1, // 5: #e11d48 -> R=e1, G=1d, B=48, A=ff => 0xff481de1
    0xfff8bd38  // 6: #38bdf8
  ]);
  MM_COLORS[0] = getNeutralMmColor();
  let lastMmVersion = -1;
  let lastMmColorKey = '';
  let lastMmShapeKey = '';
  let mmBoundaryPts = null;
  let lastStandingsKey = '';
  const tugBar = el.querySelector('#tug-bar');
  const standingsStrip = el.querySelector('#standings-strip');
  const puToast = el.querySelector('#pu-toast');
  const killStreakEl = el.querySelector('#kill-streak-banner');
  let killStreakTimer = null;

  const getKillStreakWords = kills => {
    if (kills === 1) return ['FIRST', 'KILL!'];
    if (kills === 2) return ['DOUBLE', 'KILL!'];
    if (kills === 3) return ['TRIPLE', 'KILL!'];
    if (kills === 4) return ['QUADRA', 'KILL!'];
    return [`${kills}X MEGA`, 'KILL!'];
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('tt:killStreak', e => {
      if (!killStreakEl || el.classList.contains('hidden')) return;
      const kills = Number(e?.detail?.kills) || 1;
      const [line1, line2] = getKillStreakWords(kills);
      killStreakEl.innerHTML = `<span class="ks-line1">${line1}</span><span class="ks-line2">${line2}</span>`;
      killStreakEl.classList.remove('hidden', 'ks-animate');
      void killStreakEl.offsetWidth;
      killStreakEl.classList.add('ks-animate');
      if (killStreakTimer) clearTimeout(killStreakTimer);
      killStreakTimer = setTimeout(() => {
        killStreakEl.classList.add('hidden');
        killStreakEl.classList.remove('ks-animate');
      }, 1450);
    });
  }
  const respawnBanner = el.querySelector('#respawn-banner');
  const spectateBar = el.querySelector('#spectate-bar');
  const specLabel = el.querySelector('#spec-label');
  let toastTimer = null;

  el.querySelector('#spec-prev-btn').onclick = () => {
    soundManager.playClick();
    actions.onCycleSpectate?.(-1);
  };
  el.querySelector('#spec-next-btn').onclick = () => {
    soundManager.playClick();
    actions.onCycleSpectate?.(1);
  };
  el.querySelector('#spec-rejoin-btn').onclick = () => {
    soundManager.playClick();
    actions.onRejoinNewGame?.();
  };
  el.querySelector('#spec-exit-btn').onclick = () => {
    soundManager.playClick();
    actions.onExitMatch?.();
  };

  const PU_DESCRIPTIONS = {
    SPEED: '⚡ SPEED BOOST — +45% move speed (5s)',
    SHIELD: '🛡️ SHIELD — Blocks 1 trail cut (5s)',
    TELEPORT: '🌀 TELEPORT — Tap button to warp home safely',
    DOUBLE_CAPTURE: '2X DOUBLE — 2x capture points (8s)',
    ZOOM_OUT: '🔭 ZOOM OUT — Wide arena view (8s)',
    AREA_BLAST: '💥 6x6 BLAST — Expands 6x6 turf & eliminates rivals inside!',
    MAGNET: '🧲 MAGNET — Pulls power-ups & widens capture (8s)',
    GHOST: '👻 GHOST — Invulnerable trail phase (5s)',
    FREEZE: '❄️ FREEZE BOMB — Freezes all rivals (3s)'
  };

  el.querySelector('#pause-btn').onclick = () => {
    soundManager.playClick();
    actions.onPause();
  };
  el.querySelector('#exit-match-btn').onclick = () => {
    soundManager.playClick();
    actions.onExitMatch?.();
  };

  teleportBtn.onclick = () => {
    soundManager.playClick();
    actions.onTeleport();
  };

  const formatTimer = sec => {
    const s = Math.max(0, Math.ceil(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  };

  const render = (state, mySessionId, spectateTargetId = null) => {
    if (!state) return;
    if (state.gameMode === 'endless') {
      timerEl.textContent = `♾️ ${formatTimer(state.matchDuration || 0)}`;
    } else {
      timerEl.textContent = formatTimer(state.timeLeft);
    }

    const list = [];
    state.players.forEach(p => list.push(p));
    const sorted = [...list].sort((a, b) => b.territoryPct - a.territoryPct);
    const me = mySessionId ? state.players.get(mySessionId) : sorted[0];
    const leader = sorted[0];
    const aliveCount = list.filter(p => p.alive).length;

    if (me) {
      meDot.style.background = me.color;
      meName.textContent = me.alive ? `${me.name}` : `${me.name} 💀`;
      mePct.style.color = me.color;
      mePct.textContent = `${me.territoryPct.toFixed(1)}%`;
      meScore.textContent = `${me.score} pts`;
    }

    if (leader) {
      leadDot.style.background = leader.color;
      leadName.textContent = `👑 ${leader.name}`;
      leadPct.style.color = leader.color;
      leadPct.textContent = `${leader.territoryPct.toFixed(1)}%`;
    }
    if (state.gameMode === 'team') {
      let t1 = 0;
      let t2 = 0;
      list.forEach(p => {
        if (p.team === 1) t1 += p.territoryPct;
        else if (p.team === 2) t2 += p.territoryPct;
      });
      aliveCountEl.textContent = `🔵 ${t1.toFixed(1)}% vs 🔴 ${t2.toFixed(1)}%`;
    } else {
      aliveCountEl.textContent = `${aliveCount}/${list.length} Alive`;
    }

    // Multi-player territory bar & standings strip (only rebuild DOM when values change)
    const standingsKey = sorted.map(p => `${p.sessionId}:${p.territoryPct.toFixed(1)}:${p.alive ? 1 : 0}`).join('|');
    if (standingsKey !== lastStandingsKey) {
      lastStandingsKey = standingsKey;
      const totalPct = Math.max(0.1, sorted.reduce((acc, p) => acc + Math.max(0, p.territoryPct), 0));
      tugBar.innerHTML = '';
      for (const p of sorted) {
        if (p.territoryPct <= 0) continue;
        const seg = document.createElement('div');
        seg.style.height = '100%';
        seg.style.width = `${(p.territoryPct / totalPct) * 100}%`;
        seg.style.background = p.color;
        seg.style.transition = 'width 0.25s ease';
        tugBar.appendChild(seg);
      }

      standingsStrip.innerHTML = '';
      for (const p of sorted) {
        const pill = document.createElement('span');
        pill.className = `standing-pill${p.alive ? '' : ' dead'}`;
        const dot = document.createElement('span');
        dot.className = 'color-swatch';
        dot.style.width = '8px';
        dot.style.height = '8px';
        dot.style.background = p.color;
        const txt = document.createElement('span');
        txt.textContent = `${p.name.slice(0, 8)} ${p.territoryPct.toFixed(1)}%`;
        pill.appendChild(dot);
        pill.appendChild(txt);
        standingsStrip.appendChild(pill);
      }
    }

    if (state.phase === 'countdown') {
      countdownEl.textContent = state.countdown > 0 ? String(state.countdown) : 'GO!';
      countdownEl.classList.remove('hidden');
    } else {
      countdownEl.classList.add('hidden');
    }

    const now = Date.now();
    puBar.innerHTML = '';

    if (me) {
      const addPill = (txt, col) => {
        const pill = document.createElement('span');
        pill.className = 'pu-pill';
        pill.style.borderColor = col;
        pill.textContent = txt;
        puBar.appendChild(pill);
      };
      if (me.speedUntil > now) addPill(`⚡ ${((me.speedUntil - now) / 1000).toFixed(1)}s`, '#facc15');
      if (me.shieldUntil > now) addPill(`🛡️ ${((me.shieldUntil - now) / 1000).toFixed(1)}s`, '#38bdf8');
      if (me.doubleUntil > now) addPill(`2X ${((me.doubleUntil - now) / 1000).toFixed(1)}s`, '#22c55e');
      if (me.zoomOutUntil > now) addPill(`🔭 ${((me.zoomOutUntil - now) / 1000).toFixed(1)}s`, '#0ea5e9');
      if (me.magnetUntil > now) addPill(`🧲 ${((me.magnetUntil - now) / 1000).toFixed(1)}s`, '#f43f5e');
      if (me.ghostUntil > now) addPill(`👻 ${((me.ghostUntil - now) / 1000).toFixed(1)}s`, '#64748b');
      if (me.iceFreezeUntil > now) addPill(`❄️ ${((me.iceFreezeUntil - now) / 1000).toFixed(1)}s`, '#38bdf8');

      const canTeleport = me.alive && me.hasTeleport && now >= me.teleportCooldownUntil && state.phase === 'playing';
      teleportBtn.classList.toggle('hidden', !canTeleport);

      if (!me.alive && state.phase === 'playing') {
        if ((state.gameMode === 'endless' || state.gameMode === 'fun' || state.gameMode === 'team') && me.respawnAt > now) {
          const secLeft = Math.max(0.1, (me.respawnAt - now) / 1000).toFixed(1);
          respawnBanner.textContent = `💀 ELIMINATED — Respawning in ${secLeft}s...`;
          respawnBanner.classList.remove('hidden');
          spectateBar.classList.add('hidden');
        } else {
          respawnBanner.classList.add('hidden');
          const specPlayer = spectateTargetId ? state.players.get(spectateTargetId) : null;
          specLabel.textContent = specPlayer ? `💀 SPECTATING: ${specPlayer.name}` : '💀 ELIMINATED — SPECTATING';
          spectateBar.classList.remove('hidden');
        }
      } else {
        respawnBanner.classList.add('hidden');
        spectateBar.classList.add('hidden');
      }
    } else {
      teleportBtn.classList.add('hidden');
      respawnBanner.classList.add('hidden');
      spectateBar.classList.add('hidden');
    }

    // Draw 140x140 minimap using cached territory ImageData (only rebuilds when territoryVersion or colors change)
    MM_COLORS[0] = getNeutralMmColor();
    const mmColorKey = list.map(p => `${p.playerIndex}:${p.color}`).join('|') + `|${MM_COLORS[0]}`;
    if (mmColorKey !== lastMmColorKey) {
      lastMmColorKey = mmColorKey;
      for (const p of list) {
        if (p.playerIndex >= 1 && p.playerIndex < MM_COLORS.length && p.color) {
          MM_COLORS[p.playerIndex] = hexToAbgr(p.color);
        }
      }
      lastMmVersion = -1;
    }
    const grid = roomManager.territoryGrid;
    const tv = state.territoryVersion || 0;
    if (grid && tv !== lastMmVersion) {
      lastMmVersion = tv;
      const len = Math.min(19600, grid.length);
      for (let i = 0; i < len; i++) {
        mmPixels[i] = MM_COLORS[grid[i]] || MM_COLORS[0];
      }
      mmBufCtx.putImageData(mmImgData, 0, 0);
    }

    const shape = state.arenaShape || 'circle';
    const paramsJson = state.arenaParams || '';
    const shapeKey = `${shape}|${paramsJson}`;
    if (shapeKey !== lastMmShapeKey) {
      lastMmShapeKey = shapeKey;
      if (shape === 'circle') {
        mmBoundaryPts = null;
      } else {
        const parsed = parseArenaParams(shape, paramsJson);
        mmBoundaryPts = getArenaBoundaryPoints(shape, parsed, 140, 1, 1.5, 120);
      }
    }

    const traceMinimapBoundary = () => {
      mmCtx.beginPath();
      if (!mmBoundaryPts || mmBoundaryPts.length === 0) {
        mmCtx.arc(70, 70, 67.5, 0, Math.PI * 2);
      } else {
        mmCtx.moveTo(mmBoundaryPts[0].x, mmBoundaryPts[0].y);
        for (let i = 1; i < mmBoundaryPts.length; i++) {
          mmCtx.lineTo(mmBoundaryPts[i].x, mmBoundaryPts[i].y);
        }
        mmCtx.closePath();
      }
    };

    mmCtx.clearRect(0, 0, 140, 140);
    mmCtx.save();
    traceMinimapBoundary();
    mmCtx.clip();
    mmCtx.drawImage(mmBuf, 0, 0);
    if (state.powerUps) {
      mmCtx.fillStyle = '#facc15';
      for (let i = 0; i < state.powerUps.length; i++) {
        const pu = state.powerUps[i];
        if (pu) mmCtx.fillRect(pu.gx - 1, pu.gy - 1, 3, 3);
      }
    }
    state.players.forEach(p => {
      if (!p.alive) return;
      const px = Math.max(3, Math.min(136, p.x / 20));
      const py = Math.max(3, Math.min(136, p.y / 20));
      mmCtx.fillStyle = '#ffffff';
      mmCtx.beginPath();
      mmCtx.arc(px, py, 3.8, 0, Math.PI * 2);
      mmCtx.fill();
      mmCtx.fillStyle = p.color || '#00d4ff';
      mmCtx.beginPath();
      mmCtx.arc(px, py, 2.5, 0, Math.PI * 2);
      mmCtx.fill();
    });
    mmCtx.restore();

    // Crisp border matching the exact arena shape
    traceMinimapBoundary();
    mmCtx.lineWidth = 2.8;
    mmCtx.strokeStyle = (localStorage.getItem('tt_theme') || 'light') === 'light' ? 'rgba(2, 132, 199, 0.85)' : 'rgba(0, 212, 255, 0.78)';
    mmCtx.stroke();
  };

  const setConnectionStatus = status => {
    if (status === 'connected') {
      connPill.style.color = '#86efac';
      connText.textContent = 'Live';
    } else if (status === 'reconnecting') {
      connPill.style.color = '#facc15';
      connText.textContent = 'Reconnecting...';
    } else {
      connPill.style.color = '#fca5a5';
      connText.textContent = 'Offline';
    }
  };

  return {
    show: () => el.classList.remove('hidden'),
    hide: () => el.classList.add('hidden'),
    render,
    setConnectionStatus,
    flashGo: () => {
      countdownEl.textContent = 'GO!';
      countdownEl.classList.remove('hidden');
      setTimeout(() => countdownEl.classList.add('hidden'), 750);
    },
    showPowerUpToast: kind => {
      const msg = PU_DESCRIPTIONS[kind];
      if (!msg) return;
      puToast.textContent = msg;
      puToast.classList.remove('hidden');
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => puToast.classList.add('hidden'), 2600);
    }
  };
}
