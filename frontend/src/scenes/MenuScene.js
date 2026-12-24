import Phaser from 'phaser';
import { PlayerEntity } from '../entities/Player.js';
import { PowerUpEntity } from '../entities/PowerUp.js';
import { Territory } from '../entities/Territory.js';
import { OfflineMatchEngine } from '../offline/OfflineMatchEngine.js';
import { CameraController } from '../systems/CameraController.js';

/**
 * Live 3-bot background arena in a random shape behind the Home screen,
 * using the real game's OfflineMatchEngine, Territory, PlayerEntity, and PowerUpEntity.
 */
export class MenuScene extends Phaser.Scene {
  constructor() {
    super('MenuScene');
    this.territory = null;
    this.cameraCtrl = null;
    this.demoEngine = null;
    this.playerEntities = new Map();
    this.powerUpEntities = new Map();
  }

  create() {
    const isLight = (localStorage.getItem('tt_theme') || 'light') === 'light';
    this.cameras.main.setBackgroundColor(isLight ? '#eef3fa' : '#060913');

    const bgKeys = ['arena-bg-1', 'arena-bg-2', 'arena-bg-3'].filter(k => this.textures.exists(k));
    if (bgKeys.length > 0) {
      const chosenBg = bgKeys[Math.floor(Math.random() * bgKeys.length)];
      this.bgImage = this.add.image(1400, 1400, chosenBg).setDepth(0);
      const scale = Math.max(3000 / this.bgImage.width, 3000 / this.bgImage.height);
      this.bgImage.setScale(scale).setAlpha(isLight ? 0.55 : 0.16);
    }

    this.onThemeChange = e => {
      const light = (e?.detail || localStorage.getItem('tt_theme') || 'light') === 'light';
      this.cameras.main.setBackgroundColor(light ? '#eef3fa' : '#060913');
      if (this.bgImage) this.bgImage.setAlpha(light ? 0.55 : 0.16);
      if (this.territory) {
        const shape = this.territory.arenaShape;
        const params = this.territory.arenaParams;
        this.territory.arenaShapeKey = '';
        this.territory.setArenaShape(shape, params);
      }
    };
    window.addEventListener('tt-theme-change', this.onThemeChange);

    this.territory = new Territory(this);
    this.frameArena();

    this.demoEngine = new OfflineMatchEngine('Demo', 'endless', {
      demoBotsOnly: true,
      botCount: 3
    });

    this.demoEngine.onMessage('territorySync', msg => {
      this.territory?.applyRle(msg.rle);
    });
    this.demoEngine.onMessage('territoryDelta', msg => {
      this.territory?.applyDelta(msg.ownerIndex, msg.cells, msg.clearedCells);
    });
    this.demoEngine.onStateChange(state => this.syncFromState(state));
    this.demoEngine.start();
    this.demoEngine.send('requestSync');

    this.onResize = () => {
      this.frameArena();
    };
    this.scale.on('resize', this.onResize);

    this.events.once('shutdown', () => this.cleanupDemo());
    this.events.once('destroy', () => this.cleanupDemo());
  }

  syncFromState(state) {
    if (!state || !this.territory) return;
    if (state.arenaShape) {
      this.territory.setArenaShape(state.arenaShape, state.arenaParams || '');
    }
    this.territory.setOwnerColors(state.players);

    const nowApprox = Date.now();
    let leaderId = '';
    let leaderPct = -1;
    state.players.forEach((p, sid) => {
      if (p.alive && p.territoryPct > leaderPct) {
        leaderPct = p.territoryPct;
        leaderId = sid;
      }
    });

    const activeIds = new Set();
    state.players.forEach((p, sid) => {
      activeIds.add(sid);
      let ent = this.playerEntities.get(sid);
      if (!ent) {
        ent = new PlayerEntity(this, p, false);
        this.playerEntities.set(sid, ent);
      }
      ent.syncFromState(p, nowApprox, false, sid === leaderId && leaderPct > 0);
    });
    for (const [sid, ent] of this.playerEntities.entries()) {
      if (!activeIds.has(sid)) {
        ent.destroy();
        this.playerEntities.delete(sid);
      }
    }

    const activePuIds = new Set();
    if (Array.isArray(state.powerUps)) {
      for (const pu of state.powerUps) {
        if (!pu) continue;
        activePuIds.add(pu.id);
        let ent = this.powerUpEntities.get(pu.id);
        if (!ent) {
          ent = new PowerUpEntity(this, pu);
          this.powerUpEntities.set(pu.id, ent);
        } else {
          ent.container.setPosition(pu.x, pu.y);
        }
      }
    }
    for (const [id, ent] of this.powerUpEntities.entries()) {
      if (!activePuIds.has(id)) {
        ent.destroy();
        this.powerUpEntities.delete(id);
      }
    }
  }

  frameArena() {
    const cam = this.cameras?.main;
    if (!cam) return;
    const vw = this.scale.width || 800;
    const vh = this.scale.height || 800;
    // Frame the full 2800x2800 random-shaped arena cleanly in the center of Home
    const zoom = Math.max(0.18, Math.min(0.45, Math.min(vw, vh) / 2600));
    cam.setZoom(zoom);
    cam.centerOn(1400, 1400);
  }

  update(_time, delta) {
    const dt = Math.min(0.05, delta / 1000);
    for (const ent of this.playerEntities.values()) ent.updateInterpolation(dt);
  }

  cleanupDemo() {
    if (this.onThemeChange) {
      window.removeEventListener('tt-theme-change', this.onThemeChange);
      this.onThemeChange = null;
    }
    if (this.onResize) {
      this.scale?.off('resize', this.onResize);
      this.onResize = null;
    }
    if (this.demoEngine) {
      this.demoEngine.stop();
      this.demoEngine = null;
    }
    for (const ent of this.playerEntities.values()) ent.destroy();
    this.playerEntities.clear();
    for (const ent of this.powerUpEntities.values()) ent.destroy();
    this.powerUpEntities.clear();
    this.territory?.destroy?.();
    this.territory = null;
  }
}
