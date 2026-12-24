import { soundManager } from '../../systems/SoundManager.js';

const QUICK_PHRASES = [
  'Ready up! ⚡',
  'Start now! 🚀',
  'Wait 10s ⏳',
  "Let's go! 🔥",
  'Anyone left? 👀'
];

export function createLobbyScreen(root, actions) {
  const el = document.createElement('section');
  el.id = 'lobby-screen';
  el.className = 'screen hidden';
  el.innerHTML = `
    <img class="menu-bg-img" src="./lobby-bg.jpg" alt="" />
    <div class="menu-bg-overlay"></div>
    <div class="glass-card stack lobby-card">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <h2 style="margin:0;font-family:Orbitron,sans-serif;font-size:1.05rem;color:var(--text-main);">ARENA LOBBY</h2>
        <span id="lobby-count-badge" class="badge badge-wait">1 / 5 PLAYERS</span>
      </div>

      <div class="room-code-box" style="padding:9px 12px;">
        <div>
          <div class="field-label" style="margin-bottom:1px;">Room Code</div>
          <div id="lobby-code-val" class="room-code-val" style="font-size:1.35rem;">------</div>
        </div>
        <button id="copy-code-btn" class="btn btn-ghost" style="padding:8px 12px;font-size:0.82rem;">COPY</button>
      </div>

      <div id="lobby-mode-box" style="background:rgba(6,9,19,0.72);border:1px solid rgba(168,85,247,0.32);border-radius:18px;padding:9px 12px;display:flex;flex-direction:column;gap:6px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <span class="field-label" style="margin:0;">Match Mode</span>
          <div id="mode-host-controls" class="btn-row" style="gap:5px;width:auto;flex-wrap:wrap;justify-content:flex-end;">
            <button id="mode-win-btn" type="button" class="chip-btn" style="padding:5px 9px;">🏆 Win</button>
            <button id="mode-endless-btn" type="button" class="chip-btn" style="padding:5px 9px;">♾️ Endless</button>
            <button id="mode-fun-btn" type="button" class="chip-btn" style="padding:5px 9px;">🔥 Fun</button>
            <button id="mode-team-btn" type="button" class="chip-btn" style="padding:5px 9px;">🤝 Team</button>
            <button id="mode-fog-btn" type="button" class="chip-btn hidden" style="padding:5px 9px;">🌑 Fog</button>
          </div>
          <span id="mode-guest-badge" class="badge badge-ready hidden">WIN MODE</span>
        </div>
        <div id="mode-desc" style="font-size:0.75rem;color:var(--text-muted);line-height:1.25;">
          Cut all rivals or control the most territory (or 100%) to win!
        </div>
      </div>

      <div id="lobby-players" class="lobby-players-grid"></div>

      <div id="lobby-wait-msg" style="text-align:center;font-size:0.78rem;color:var(--text-muted);">
        Waiting for players (min 2 to start)...
      </div>

      <div id="lobby-error" class="error-banner" style="min-height:16px;"></div>

      <div class="btn-row">
        <button id="lobby-ready-btn" class="btn btn-purple" style="padding:10px;font-size:0.86rem;">READY UP</button>
        <button id="lobby-leave-btn" class="btn btn-danger" style="padding:10px;font-size:0.86rem;">LEAVE</button>
      </div>
      <button id="lobby-start-btn" class="btn btn-success hidden" style="padding:11px;">START MATCH</button>
    </div>

    <div id="lobby-chat-dock" class="lobby-chat-dock">
      <div id="lobby-chat-msgs" class="chat-messages">
        <div class="chat-line" style="color:#64748b;">Group chat — tap a quick message or type below.</div>
      </div>
      <div id="lobby-quick-chips" class="quick-chips"></div>
      <div class="chat-input-row">
        <input id="lobby-chat-input" class="neon-input" type="text" maxlength="120" placeholder="Type message..." style="padding:9px 12px;font-size:0.88rem;border-radius:999px;" />
        <button id="lobby-chat-send" class="btn btn-primary" style="width:auto;padding:9px 16px;font-size:0.82rem;border-radius:999px;">SEND</button>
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
  const chatDock = el.querySelector('#lobby-chat-dock');
  const chatMsgs = el.querySelector('#lobby-chat-msgs');
  const quickChipsEl = el.querySelector('#lobby-quick-chips');
  const chatInput = el.querySelector('#lobby-chat-input');
  const chatSend = el.querySelector('#lobby-chat-send');
  const modeHostControls = el.querySelector('#mode-host-controls');
  const modeWinBtn = el.querySelector('#mode-win-btn');
  const modeEndlessBtn = el.querySelector('#mode-endless-btn');
  const modeFunBtn = el.querySelector('#mode-fun-btn');
  const modeTeamBtn = el.querySelector('#mode-team-btn');
  const modeFogBtn = el.querySelector('#mode-fog-btn');
  const modeGuestBadge = el.querySelector('#mode-guest-badge');
  const modeDesc = el.querySelector('#mode-desc');

  modeWinBtn.onclick = () => {
    soundManager.playClick();
    actions.onSelectMode('win');
  };
  modeEndlessBtn.onclick = () => {
    soundManager.playClick();
    actions.onSelectMode('endless');
  };
  modeFunBtn.onclick = () => {
    soundManager.playClick();
    actions.onSelectMode('fun');
  };
  modeTeamBtn.onclick = () => {
    soundManager.playClick();
    actions.onSelectMode('team');
  };
  modeFogBtn.onclick = () => {
    soundManager.playClick();
    actions.onSelectMode('fog');
  };

  let currentCode = '';
  let myReady = false;
  let lastPlayerNames = [];
  let lastUnreadyCount = 0;
  let lastIsHost = false;
  let lastChatAt = Date.now();
  let systemMsgIdx = 0;

  const SYSTEM_TIPS = [
    '💡 PRO TIP: Arena boundary ke paas +24% extra speed milti hai — fast escape ke liye use karo!',
    '💥 POWER SECRET: 6x6 Blast har 10s me spawn hota hai — touch karte hi huge area capture + rivals eliminated!',
    '🛡️ DEFENSE: Shield active ho to 1 baar tail cut hone se bach sakte ho!',
    '🔭 TACTIC: Zoom Out 8s ke liye poora battleground dikhata hai — hidden enemies spot karo!',
    '✂️ CONQUEST: Opponent ka poora base gher lo — bina tail kate bhi wo eliminate ho jayega!'
  ];

  const streamChatMessage = ({ senderName, senderColor, text, typingMs = 950, wordMs = 80 }) => {
    const row = document.createElement('div');
    row.className = 'chat-line';
    const sender = document.createElement('strong');
    sender.style.color = senderColor || '#00d4ff';
    sender.textContent = `${senderName}: `;

    const body = document.createElement('span');
    body.className = 'typing-dots';
    body.textContent = 'typing...';

    row.appendChild(sender);
    row.appendChild(body);
    chatMsgs.appendChild(row);
    while (chatMsgs.children.length > 40) {
      chatMsgs.removeChild(chatMsgs.firstChild);
    }
    chatMsgs.scrollTop = chatMsgs.scrollHeight;

    const words = String(text).split(/\s+/).filter(Boolean);
    setTimeout(() => {
      if (!row.isConnected) return;
      body.className = '';
      body.textContent = '';
      let idx = 0;
      const timer = setInterval(() => {
        if (!row.isConnected || idx >= words.length) {
          clearInterval(timer);
          return;
        }
        body.textContent += (idx === 0 ? '' : ' ') + words[idx];
        idx++;
        chatMsgs.scrollTop = chatMsgs.scrollHeight;
      }, wordMs);
    }, typingMs);
  };

  const appendSystemMsg = text => {
    streamChatMessage({
      senderName: '👑 GAME MASTER',
      senderColor: '#facc15',
      text,
      typingMs: 1100,
      wordMs: 85
    });
  };

  setInterval(() => {
    if (el.classList.contains('hidden') || document.hidden) return;
    if (Date.now() - lastChatAt < 5000) return;

    let msg = '';
    const step = systemMsgIdx % 4;
    systemMsgIdx++;

    if (step === 0 && lastUnreadyCount > 0) {
      msg = `⚡ ${lastUnreadyCount} player(s) abhi ready nahi hain — jaldi READY UP tap karo!`;
    } else if (step === 1 && lastPlayerNames.length >= 2) {
      msg = lastIsHost
        ? '👑 Room Owner: Feel free to tap START MATCH anytime!'
        : '👑 Room Owner kisi bhi waqt START MATCH kar sakte hain — stay sharp!';
    } else if (step === 2 && lastPlayerNames.length >= 2) {
      const pair = lastPlayerNames.slice(0, 3).join(' vs ');
      msg = `🏆 Aaj ka crown kaun jeetega — ${pair}? Fast turns & smart loops hi jeetenge!`;
    } else {
      msg = SYSTEM_TIPS[Math.floor(Math.random() * SYSTEM_TIPS.length)];
    }

    appendSystemMsg(msg);
    lastChatAt = Date.now();
  }, 5500);

  // Keep bottom rounded chatbox cleanly above mobile virtual keyboard
  const syncViewportForKeyboard = () => {
    if (el.classList.contains('hidden')) return;
    const vv = window.visualViewport;
    if (!vv) return;
    el.style.height = `${vv.height}px`;
    el.style.top = `${vv.offsetTop}px`;
    chatMsgs.scrollTop = chatMsgs.scrollHeight;
  };

  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', syncViewportForKeyboard);
    window.visualViewport.addEventListener('scroll', syncViewportForKeyboard);
  }
  chatInput.addEventListener('focus', () => {
    setTimeout(() => {
      syncViewportForKeyboard();
      chatDock.scrollIntoView({ block: 'end', behavior: 'smooth' });
    }, 120);
  });
  chatInput.addEventListener('blur', () => {
    setTimeout(() => {
      el.style.height = '';
      el.style.top = '';
    }, 100);
  });

  for (const phrase of QUICK_PHRASES) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip-btn';
    chip.textContent = phrase;
    chip.onclick = () => {
      soundManager.playClick();
      actions.onSendChat(phrase);
    };
    quickChipsEl.appendChild(chip);
  }

  const submitChat = () => {
    const txt = chatInput.value.trim();
    if (!txt) return;
    soundManager.playClick();
    actions.onSendChat(txt);
    chatInput.value = '';
  };

  chatSend.onclick = submitChat;
  chatInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submitChat();
    }
  });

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
      copyBtn.textContent = 'COPY';
    }, 1500);
  };

  readyBtn.onclick = () => {
    soundManager.playClick();
    actions.onToggleReady(!myReady);
  };

  startBtn.onclick = () => {
    soundManager.playClick();
    errEl.textContent = '';
    startBtn.disabled = true;
    startBtn.textContent = 'STARTING...';
    actions.onStartMatch();
    setTimeout(() => {
      if (!el.classList.contains('hidden')) {
        startBtn.textContent = 'START MATCH';
        startBtn.disabled = false;
      }
    }, 1500);
  };

  leaveBtn.onclick = () => {
    soundManager.playClick();
    actions.onLeaveRoom();
  };

  const appendChat = msg => {
    if (!msg || !msg.text) return;
    lastChatAt = Date.now();
    streamChatMessage({
      senderName: msg.name || 'Player',
      senderColor: msg.color || '#00d4ff',
      text: msg.text,
      typingMs: 320,
      wordMs: 65
    });
  };

  const render = (state, mySessionId) => {
    if (!state) return;
    currentCode = state.roomCode || '';
    codeVal.textContent = currentCode || '------';

    const list = [];
    state.players.forEach(p => list.push(p));
    list.sort((a, b) => a.playerIndex - b.playerIndex);

    countBadge.textContent = `${list.length} / 6 PLAYERS`;
    playersBox.innerHTML = '';

    myReady = false;
    for (const p of list) {
      const card = document.createElement('div');
      card.className = 'player-card';
      card.style.padding = '7px 10px';

      const isMe = p.sessionId === mySessionId;
      if (isMe) myReady = !!p.ready;
      const isHost = p.sessionId === state.hostSessionId;

      const info = document.createElement('div');
      info.className = 'player-info';

      const swatch = document.createElement('span');
      swatch.className = 'color-swatch';
      swatch.style.width = '11px';
      swatch.style.height = '11px';
      swatch.style.background = p.color;
      swatch.style.color = p.color;

      const nameSpan = document.createElement('span');
      nameSpan.style.fontWeight = '700';
      nameSpan.style.fontSize = '0.84rem';
      nameSpan.textContent = `${p.name}${isMe ? ' (You)' : ''}${isHost ? ' 👑' : ''}`;

      info.appendChild(swatch);
      info.appendChild(nameSpan);

      const badge = document.createElement('span');
      badge.className = `badge ${p.ready ? 'badge-ready' : 'badge-wait'}`;
      badge.textContent = p.ready ? 'READY' : 'JOINED';

      card.appendChild(info);
      card.appendChild(badge);
      playersBox.appendChild(card);
    }

    readyBtn.textContent = myReady ? 'UNREADY' : 'READY UP';
    readyBtn.className = myReady ? 'btn btn-ghost' : 'btn btn-purple';

    const amHost = state.hostSessionId === mySessionId;
    const validModes = ['win', 'endless', 'fun', 'team', 'fog'];
    const mode = validModes.includes(state.gameMode) ? state.gameMode : 'win';
    modeHostControls.classList.toggle('hidden', !amHost);
    modeGuestBadge.classList.toggle('hidden', amHost);
    modeGuestBadge.textContent =
      mode === 'endless'
        ? '♾️ ENDLESS 100%'
        : mode === 'fun'
          ? '🔥 FUN MODE'
          : mode === 'team'
            ? '🤝 TEAM BATTLE'
            : mode === 'fog'
              ? '🌑 FOG OF WAR'
              : '🏆 WIN MODE';
    modeWinBtn.style.background = mode === 'win' ? 'rgba(0, 212, 255, 0.35)' : 'rgba(255, 255, 255, 0.06)';
    modeWinBtn.style.borderColor = mode === 'win' ? '#00d4ff' : 'rgba(148, 163, 184, 0.25)';
    modeEndlessBtn.style.background = mode === 'endless' ? 'rgba(168, 85, 247, 0.38)' : 'rgba(255, 255, 255, 0.06)';
    modeEndlessBtn.style.borderColor = mode === 'endless' ? '#a855f7' : 'rgba(148, 163, 184, 0.25)';
    modeFunBtn.style.background = mode === 'fun' ? 'rgba(249, 115, 22, 0.38)' : 'rgba(255, 255, 255, 0.06)';
    modeFunBtn.style.borderColor = mode === 'fun' ? '#f97316' : 'rgba(148, 163, 184, 0.25)';
    modeTeamBtn.style.background = mode === 'team' ? 'rgba(34, 197, 94, 0.35)' : 'rgba(255, 255, 255, 0.06)';
    modeTeamBtn.style.borderColor = mode === 'team' ? '#22c55e' : 'rgba(148, 163, 184, 0.25)';
    modeFogBtn.style.background = mode === 'fog' ? 'rgba(99, 102, 241, 0.38)' : 'rgba(255, 255, 255, 0.06)';
    modeFogBtn.style.borderColor = mode === 'fog' ? '#6366f1' : 'rgba(148, 163, 184, 0.25)';
    modeDesc.textContent =
      mode === 'endless'
        ? 'First player to reach 100% wins — killed players respawn after 3s at 0%!'
        : mode === 'fun'
          ? "Slice a rival's tail to claim everything from the cut point back to their base — front trail vanishes!"
          : mode === 'team'
            ? 'Team Alpha 🔵 vs Team Bravo 🔴 — teammates cannot cut each other; highest combined % wins!'
            : mode === 'fog'
              ? 'Dark Arena! Only a torchlight circle around your snake is visible — watch out for ambushes!'
              : 'Cut all rivals or hold the most territory (or 100%) to win!';

    const canStart = list.length >= 2;
    lastPlayerNames = list.map(p => p.name);
    lastUnreadyCount = list.filter(p => !p.ready).length;
    lastIsHost = amHost;
    startBtn.classList.toggle('hidden', !amHost);
    startBtn.disabled = !canStart;

    if (list.length < 2) {
      waitMsg.textContent = 'Share code — need min 2 players to start (max 5).';
    } else if (amHost) {
      waitMsg.textContent = `${list.length} players in room — press Start Match anytime!`;
    } else {
      waitMsg.textContent = `${list.length} players in room — waiting for host...`;
    }
  };

  return {
    show: () => {
      errEl.textContent = '';
      el.style.height = '';
      el.style.top = '';
      lastChatAt = 0;
      el.classList.remove('hidden');
    },
    hide: () => {
      el.style.height = '';
      el.style.top = '';
      el.classList.add('hidden');
    },
    render,
    appendChat,
    resetChat: () => {
      chatMsgs.innerHTML = '<div class="chat-line" style="color:#64748b;">Group chat — tap a quick message or type below.</div>';
    },
    setError: msg => {
      errEl.textContent = msg || '';
    }
  };
}
