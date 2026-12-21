import { soundManager } from '../../systems/SoundManager.js';

export function createLobbyScreen(root, actions) {
  const el = document.createElement('section');
  el.id = 'lobby-screen';
  el.className = 'screen hidden';
  el.innerHTML = `
    <div class="glass-card stack">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <h2 style="margin:0;font-family:Orbitron,sans-serif;font-size:1.1rem;color:#f8fafc;">1v1 ARENA LOBBY</h2>
        <span id="lobby-count-badge" class="badge badge-wait">1 / 2 PLAYERS</span>
      </div>

      <div class="room-code-box">
        <div>
          <div class="field-label" style="margin-bottom:2px;">Room Code</div>
          <div id="lobby-code-val" class="room-code-val">------</div>
        </div>
        <button id="copy-code-btn" class="btn btn-ghost" style="padding:10px 14px;">COPY CODE</button>
      </div>

      <div id="lobby-players" class="stack" style="gap:8px;"></div>

      <div id="lobby-wait-msg" style="text-align:center;font-size:0.86rem;color:#94a3b8;padding:4px 0;">
        Waiting for opponent to join...
      </div>

      <div id="lobby-error" class="error-banner"></div>

      <div class="stack" style="gap:10px;">
        <button id="lobby-ready-btn" class="btn btn-purple">READY UP</button>
        <button id="lobby-start-btn" class="btn btn-success hidden">START MATCH</button>
        <button id="lobby-leave-btn" class="btn btn-danger">LEAVE ROOM</button>
      </div>
    </div>
  `;
  root.appendChild(el);

  const codeVal = el.querySelector('#lobby-code-val');
  const copyBtn = el.querySelector('#copy-code-btn');
  const playersBox = el.querySelector('#lobby-players');
  const countBadge = el.querySelector('#lobby-count-badge');
  const waitMsg = el.querySelector('#lobby-wait-msg');
  const errEl = el.querySelector('#lobby-error');
  const readyBtn = el.querySelector('#lobby-ready-btn');
  const startBtn = el.querySelector('#lobby-start-btn');
  const leaveBtn = el.querySelector('#lobby-leave-btn');

  let currentCode = '';
  let myReady = false;

  copyBtn.onclick = async () => {
    soundManager.playClick();
    if (!currentCode) return;
    try {
      await navigator.clipboard.writeText(currentCode);
      copyBtn.textContent = 'COPIED!';
    } catch {
      copyBtn.textContent = currentCode;
    }
    setTimeout(() => {
      copyBtn.textContent = 'COPY CODE';
    }, 1500);
  };

  readyBtn.onclick = () => {
    soundManager.playClick();
    actions.onToggleReady(!myReady);
  };

  startBtn.onclick = () => {
    soundManager.playClick();
    errEl.textContent = '';
    actions.onStartMatch();
  };

  leaveBtn.onclick = () => {
    soundManager.playClick();
    actions.onLeaveRoom();
  };

  const render = (state, mySessionId) => {
    if (!state) return;
    currentCode = state.roomCode || '';
    codeVal.textContent = currentCode || '------';

    const list = [];
    state.players.forEach(p => list.push(p));
    list.sort((a, b) => a.playerIndex - b.playerIndex);

    countBadge.textContent = `${list.length} / 2 PLAYERS`;
    playersBox.innerHTML = '';

    let allReady = list.length === 2;
    myReady = false;

    for (let slot = 1; slot <= 2; slot++) {
      const p = list.find(pl => pl.playerIndex === slot);
      const card = document.createElement('div');
      card.className = 'player-card';

      if (!p) {
        card.innerHTML = `
          <div class="player-info">
            <span class="color-swatch" style="background:#334155;color:#334155;"></span>
            <span style="color:#64748b;font-weight:600;">Player ${slot} — Open Slot</span>
          </div>
          <span class="badge badge-wait">WAITING</span>
        `;
      } else {
        const isMe = p.sessionId === mySessionId;
        if (isMe) myReady = !!p.ready;
        if (!p.ready) allReady = false;
        const isHost = p.sessionId === state.hostSessionId;

        const info = document.createElement('div');
        info.className = 'player-info';

        const swatch = document.createElement('span');
        swatch.className = 'color-swatch';
        swatch.style.background = p.color;
        swatch.style.color = p.color;

        const nameSpan = document.createElement('span');
        nameSpan.style.fontWeight = '700';
        nameSpan.textContent = `${p.name}${isMe ? ' (You)' : ''}${isHost ? ' 👑' : ''}`;

        info.appendChild(swatch);
        info.appendChild(nameSpan);

        const right = document.createElement('div');
        right.style.display = 'flex';
        right.style.alignItems = 'center';
        right.style.gap = '8px';

        const connDot = document.createElement('span');
        connDot.title = p.connected ? 'Connected' : 'Disconnected';
        connDot.style.cssText = `width:8px;height:8px;border-radius:50%;background:${p.connected ? '#22c55e' : '#ef4444'};`;

        const badge = document.createElement('span');
        badge.className = `badge ${p.ready ? 'badge-ready' : 'badge-wait'}`;
        badge.textContent = p.ready ? 'READY' : 'NOT READY';

        right.appendChild(connDot);
        right.appendChild(badge);
        card.appendChild(info);
        card.appendChild(right);
      }

      playersBox.appendChild(card);
    }

    readyBtn.textContent = myReady ? 'CANCEL READY' : 'READY UP';
    readyBtn.className = myReady ? 'btn btn-ghost' : 'btn btn-purple';

    const amHost = state.hostSessionId === mySessionId;
    startBtn.classList.toggle('hidden', !amHost);
    startBtn.disabled = !allReady;

    if (list.length < 2) {
      waitMsg.textContent = 'Share the room code with your friend to join!';
    } else if (!allReady) {
      waitMsg.textContent = 'Both players must click Ready Up before starting.';
    } else if (amHost) {
      waitMsg.textContent = 'Both players ready! Press Start Match.';
    } else {
      waitMsg.textContent = 'Both players ready! Waiting for host to start...';
    }
  };

  return {
    show: () => {
      errEl.textContent = '';
      el.classList.remove('hidden');
    },
    hide: () => el.classList.add('hidden'),
    render,
    setError: msg => {
      errEl.textContent = msg || '';
    }
  };
}
