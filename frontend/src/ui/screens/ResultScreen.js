import { soundManager } from '../../systems/SoundManager.js';

const CONFETTI_COLORS = ['#00d4ff', '#a855f7', '#facc15', '#22c55e', '#f43f5e', '#ffffff'];

export function createResultScreen(root, actions) {
  const el = document.createElement('section');
  el.id = 'result-screen';
  el.className = 'screen hidden';
  el.innerHTML = `
    <div class="result-shell">
      <div id="res-sunburst" class="res-sunburst"></div>
      <div id="res-confetti" class="res-confetti"></div>

      <div class="result-content">
        <div class="res-hero">
          <div class="res-crown" id="res-crown">👑</div>
          <div class="res-avatar-wrap">
            <div class="res-avatar-ring"></div>
            <div id="res-avatar" class="res-avatar"></div>
          </div>
          <h2 id="res-title" class="res-title">VICTORY!</h2>
          <div id="res-tagline" class="res-tagline">CROWN CLAIMED! ALL TURF IS YOURS!</div>
          <p id="res-reason" class="res-reason"></p>
        </div>

        <div id="res-rows" class="res-rows-list"></div>

        <div class="res-meta-bar">
          <span>⏱️ Match Duration: <strong id="res-duration" style="color:var(--text-main);">00:00</strong></span>
        </div>

        <div class="res-actions-dock">
          <button id="res-rematch-btn" class="btn btn-primary" style="padding:14px 16px;font-size:0.95rem;">⚔️ REMATCH</button>
          <button id="res-menu-btn" class="btn btn-ghost" style="padding:12px 16px;">🏠 MAIN MENU</button>
        </div>
      </div>
    </div>
  `;
  root.appendChild(el);

  const sunburst = el.querySelector('#res-sunburst');
  const confettiBox = el.querySelector('#res-confetti');
  const crownEl = el.querySelector('#res-crown');
  const avatar = el.querySelector('#res-avatar');
  const titleEl = el.querySelector('#res-title');
  const taglineEl = el.querySelector('#res-tagline');
  const reasonEl = el.querySelector('#res-reason');
  const rowsEl = el.querySelector('#res-rows');
  const durationEl = el.querySelector('#res-duration');
  const rematchBtn = el.querySelector('#res-rematch-btn');

  let confettiSpawned = false;
  const spawnConfetti = () => {
    if (confettiSpawned) return;
    confettiSpawned = true;
    confettiBox.innerHTML = '';
    for (let i = 0; i < 28; i++) {
      const p = document.createElement('span');
      p.className = 'confetti-piece';
      p.style.left = `${Math.random() * 100}%`;
      p.style.background = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
      p.style.animationDelay = `${(Math.random() * 1.4).toFixed(2)}s`;
      p.style.animationDuration = `${(2.4 + Math.random() * 1.6).toFixed(2)}s`;
      confettiBox.appendChild(p);
    }
  };

  rematchBtn.onclick = () => {
    soundManager.playClick();
    actions.onRematch();
  };

  el.querySelector('#res-menu-btn').onclick = () => {
    soundManager.playClick();
    actions.onExit();
  };

  const formatDur = sec => {
    const s = Math.max(0, Math.round(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  };

  const render = (state, mySessionId) => {
    if (!state) return;
    const isWin = !state.isDraw && state.winnerSessionId === mySessionId;
    sunburst.classList.toggle('res-sunburst-win', isWin);

    if (state.isDraw) {
      crownEl.textContent = '⚖️';
      titleEl.textContent = 'DRAW!';
      titleEl.className = 'res-title res-title-draw';
      taglineEl.textContent = 'DEADLOCK! TWO LEGENDS, ONE ARENA!';
      taglineEl.className = 'res-tagline res-tagline-draw';
      avatar.style.background = 'linear-gradient(135deg,#00d4ff,#a855f7)';
      confettiBox.innerHTML = '';
    } else if (isWin) {
      crownEl.textContent = '👑';
      titleEl.textContent = 'TURF DOMINATOR!';
      titleEl.className = 'res-title res-title-win';
      taglineEl.textContent = '👑 CROWN CLAIMED! ALL TURF IS YOURS!';
      taglineEl.className = 'res-tagline res-tagline-win';
      avatar.style.background = state.winnerColor || '#00d4ff';
      spawnConfetti();
    } else {
      crownEl.textContent = '💀';
      titleEl.textContent = 'DEFEAT';
      titleEl.className = 'res-title res-title-loss';
      taglineEl.textContent = 'TRAIL SHATTERED! RISE AGAIN, WARRIOR!';
      taglineEl.className = 'res-tagline res-tagline-loss';
      avatar.style.background = state.winnerColor || '#a855f7';
      confettiBox.innerHTML = '';
    }

    reasonEl.textContent = state.winnerReason || 'Match complete!';
    durationEl.textContent = formatDur(state.matchDuration || 0);

    const list = [];
    state.players.forEach(p => list.push(p));
    list.sort((a, b) => b.territoryPct - a.territoryPct);

    const medals = ['🥇', '🥈', '🥉'];
    rowsEl.innerHTML = '';
    let readyCount = 0;
    let meReady = false;
    list.forEach((p, idx) => {
      if (p.ready) readyCount++;
      if (p.sessionId === mySessionId && p.ready) meReady = true;

      const row = document.createElement('div');
      row.className = `result-row result-row-anim${p.sessionId === state.winnerSessionId ? ' result-row-winner' : ''}`;
      row.style.animationDelay = `${idx * 0.07}s`;

      const left = document.createElement('div');
      left.style.cssText = 'display:flex;align-items:center;gap:10px;min-width:0;';

      const medal = document.createElement('span');
      medal.style.cssText = 'font-size:1.15rem;flex-shrink:0;';
      medal.textContent = medals[idx] || `#${idx + 1}`;

      const dot = document.createElement('span');
      dot.className = 'color-swatch';
      dot.style.background = p.color;
      dot.style.color = p.color;

      const nameWrap = document.createElement('div');
      nameWrap.style.cssText = 'display:flex;flex-direction:column;min-width:0;';
      const name = document.createElement('span');
      name.style.cssText = 'font-weight:700;font-size:0.88rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
      name.textContent = `${p.name}${p.sessionId === mySessionId ? ' (You)' : ''}`;
      const kills = document.createElement('span');
      kills.style.cssText = 'font-size:0.72rem;color:var(--text-muted);';
      kills.textContent = `✂️ ${p.kills || 0} Kill${p.kills === 1 ? '' : 's'} • ${p.score} pts`;
      nameWrap.appendChild(name);
      nameWrap.appendChild(kills);

      left.appendChild(medal);
      left.appendChild(dot);
      left.appendChild(nameWrap);

      const right = document.createElement('div');
      right.style.cssText = 'text-align:right;flex-shrink:0;';
      right.innerHTML = `<div style="font-family:Orbitron,sans-serif;font-weight:900;font-size:1rem;color:${p.color};">${p.territoryPct.toFixed(1)}%</div>`;

      row.appendChild(left);
      row.appendChild(right);
      rowsEl.appendChild(row);
    });

    if (list.length < 2) {
      rematchBtn.disabled = true;
      rematchBtn.textContent = 'WAITING FOR PLAYERS';
    } else {
      rematchBtn.disabled = meReady;
      rematchBtn.textContent = meReady ? `⏳ WAITING (${readyCount}/${list.length})` : `⚔️ REMATCH (${readyCount}/${list.length})`;
    }
  };

  return {
    show: () => {
      confettiSpawned = false;
      el.classList.remove('hidden');
    },
    hide: () => {
      confettiBox.innerHTML = '';
      el.classList.add('hidden');
    },
    render
  };
}
