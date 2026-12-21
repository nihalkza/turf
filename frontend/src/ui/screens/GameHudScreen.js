import { soundManager } from '../../systems/SoundManager.js';

export function createGameHudScreen(root, actions) {
  const el = document.createElement('section');
  el.id = 'hud-screen';
  el.className = 'screen hidden';
  el.innerHTML = `
    <div class="hud-top">
      <div class="hud-player">
        <div class="hud-pname">
          <span id="hud-p1-dot" class="color-swatch" style="width:11px;height:11px;background:#00d4ff;"></span>
          <span id="hud-p1-name">Player 1</span>
        </div>
        <div id="hud-p1-pct" class="hud-pct" style="color:#00d4ff;">0.0%</div>
        <div id="hud-p1-score" class="hud-score">0 pts</div>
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
          <span id="hud-p2-name">Player 2</span>
          <span id="hud-p2-dot" class="color-swatch" style="width:11px;height:11px;background:#a855f7;"></span>
        </div>
        <div id="hud-p2-pct" class="hud-pct" style="color:#c084fc;">0.0%</div>
        <div id="hud-p2-score" class="hud-score">0 pts</div>
      </div>
    </div>

    <div id="countdown-banner" class="countdown-banner hidden">3</div>

    <div class="hud-bottom">
      <div id="powerup-bar" class="powerup-bar"></div>
      <div class="hud-actions">
        <button id="teleport-btn" class="teleport-btn hidden">🌀 TELEPORT</button>
        <button id="pause-btn" class="btn btn-ghost" style="padding:10px 14px;">❚❚</button>
      </div>
    </div>
  `;
  root.appendChild(el);

  const p1Name = el.querySelector('#hud-p1-name');
  const p1Pct = el.querySelector('#hud-p1-pct');
  const p1Score = el.querySelector('#hud-p1-score');
  const p2Name = el.querySelector('#hud-p2-name');
  const p2Pct = el.querySelector('#hud-p2-pct');
  const p2Score = el.querySelector('#hud-p2-score');
  const timerEl = el.querySelector('#hud-timer');
  const connPill = el.querySelector('#hud-conn');
  const connText = el.querySelector('#hud-conn-text');
  const puBar = el.querySelector('#powerup-bar');
  const teleportBtn = el.querySelector('#teleport-btn');
  const countdownEl = el.querySelector('#countdown-banner');

  el.querySelector('#pause-btn').onclick = () => {
    soundManager.playClick();
    actions.onPause();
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

  const render = (state, mySessionId) => {
    if (!state) return;
    timerEl.textContent = formatTimer(state.timeLeft);

    const list = [];
    state.players.forEach(p => list.push(p));
    const p1 = list.find(p => p.playerIndex === 1);
    const p2 = list.find(p => p.playerIndex === 2);

    if (p1) {
      p1Name.textContent = `${p1.name}${p1.sessionId === mySessionId ? ' (You)' : ''}`;
      p1Pct.textContent = `${p1.territoryPct.toFixed(1)}%`;
      p1Score.textContent = `${p1.score} pts`;
    }
    if (p2) {
      p2Name.textContent = `${p2.name}${p2.sessionId === mySessionId ? ' (You)' : ''}`;
      p2Pct.textContent = `${p2.territoryPct.toFixed(1)}%`;
      p2Score.textContent = `${p2.score} pts`;
    }

    if (state.phase === 'countdown') {
      countdownEl.textContent = state.countdown > 0 ? String(state.countdown) : 'GO!';
      countdownEl.classList.remove('hidden');
    } else {
      countdownEl.classList.add('hidden');
    }

    const me = mySessionId ? state.players.get(mySessionId) : null;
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
      if (me.speedUntil > now) addPill(`⚡ SPEED ${((me.speedUntil - now) / 1000).toFixed(1)}s`, '#facc15');
      if (me.shieldUntil > now) addPill(`🛡️ SHIELD ${((me.shieldUntil - now) / 1000).toFixed(1)}s`, '#38bdf8');
      if (me.doubleUntil > now) addPill(`2X CAPTURE ${((me.doubleUntil - now) / 1000).toFixed(1)}s`, '#22c55e');
      if (me.radarUntil > now) addPill(`📡 RADAR ${((me.radarUntil - now) / 1000).toFixed(1)}s`, '#f43f5e');

      const canTeleport = me.hasTeleport && now >= me.teleportCooldownUntil && state.phase === 'playing';
      teleportBtn.classList.toggle('hidden', !canTeleport);
    } else {
      teleportBtn.classList.add('hidden');
    }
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
    }
  };
}
