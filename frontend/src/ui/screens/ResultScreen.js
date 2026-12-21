import { soundManager } from '../../systems/SoundManager.js';

export function createResultScreen(root, actions) {
  const el = document.createElement('section');
  el.id = 'result-screen';
  el.className = 'screen hidden';
  el.innerHTML = `
    <div class="glass-card stack">
      <div style="text-align:center;">
        <div id="res-avatar" style="width:48px;height:48px;border-radius:50%;margin:0 auto 10px;border:3px solid #fff;"></div>
        <h2 id="res-title" class="brand-title" style="font-size:1.75rem;">VICTORY!</h2>
        <p id="res-reason" style="margin:6px 0 0;color:#cbd5e1;font-size:0.9rem;"></p>
      </div>

      <div id="res-rows" class="stack" style="gap:8px;"></div>

      <div style="text-align:center;font-size:0.82rem;color:#94a3b8;">
        Match Duration: <strong id="res-duration" style="color:#f8fafc;">00:00</strong>
      </div>

      <div class="stack" style="gap:10px;">
        <button id="res-rematch-btn" class="btn btn-primary">REMATCH</button>
        <button id="res-menu-btn" class="btn btn-ghost">MAIN MENU</button>
      </div>
    </div>
  `;
  root.appendChild(el);

  const avatar = el.querySelector('#res-avatar');
  const titleEl = el.querySelector('#res-title');
  const reasonEl = el.querySelector('#res-reason');
  const rowsEl = el.querySelector('#res-rows');
  const durationEl = el.querySelector('#res-duration');
  const rematchBtn = el.querySelector('#res-rematch-btn');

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
    if (state.isDraw) {
      titleEl.textContent = 'DRAW!';
      avatar.style.background = 'linear-gradient(135deg,#00d4ff,#a855f7)';
    } else if (state.winnerSessionId === mySessionId) {
      titleEl.textContent = 'VICTORY!';
      avatar.style.background = state.winnerColor || '#00d4ff';
    } else {
      titleEl.textContent = 'DEFEAT';
      avatar.style.background = state.winnerColor || '#a855f7';
    }

    reasonEl.textContent = state.winnerReason || 'Match complete!';
    durationEl.textContent = formatDur(state.matchDuration || 0);

    const list = [];
    state.players.forEach(p => list.push(p));
    list.sort((a, b) => b.territoryPct - a.territoryPct);

    rowsEl.innerHTML = '';
    let readyCount = 0;
    let meReady = false;
    for (const p of list) {
      if (p.ready) readyCount++;
      if (p.sessionId === mySessionId && p.ready) meReady = true;

      const row = document.createElement('div');
      row.className = 'result-row';

      const left = document.createElement('div');
      left.style.display = 'flex';
      left.style.alignItems = 'center';
      left.style.gap = '8px';

      const dot = document.createElement('span');
      dot.className = 'color-swatch';
      dot.style.background = p.color;
      dot.style.color = p.color;

      const name = document.createElement('span');
      name.style.fontWeight = '700';
      name.textContent = `${p.name}${p.sessionId === mySessionId ? ' (You)' : ''}`;

      left.appendChild(dot);
      left.appendChild(name);

      const right = document.createElement('div');
      right.style.textAlign = 'right';
      right.innerHTML = `<div style="font-family:Orbitron,sans-serif;font-weight:800;color:${p.color};">${p.territoryPct.toFixed(1)}%</div><div style="font-size:0.75rem;color:#94a3b8;">${p.score} pts</div>`;

      row.appendChild(left);
      row.appendChild(right);
      rowsEl.appendChild(row);
    }

    if (list.length < 2) {
      rematchBtn.disabled = true;
      rematchBtn.textContent = 'WAITING FOR PLAYERS';
    } else {
      rematchBtn.disabled = meReady;
      rematchBtn.textContent = meReady ? `WAITING (${readyCount}/${list.length})` : `REMATCH (${readyCount}/${list.length})`;
    }
  };

  return {
    show: () => el.classList.remove('hidden'),
    hide: () => el.classList.add('hidden'),
    render
  };
}
