import Phaser from 'phaser';
import { soundManager } from '../systems/SoundManager.js';

export class ResultScene extends Phaser.Scene {
  constructor() {
    super('ResultScene');
  }

  create() {
    soundManager.playVictory();
    const { width, height } = this.scale;
    const emitter = this.add.particles(width * 0.5, height * 0.28, 'spark', {
      speed: { min: 80, max: 300 },
      angle: { min: 0, max: 360 },
      scale: { start: 0.85, end: 0 },
      alpha: { start: 1, end: 0 },
      tint: [0x00d4ff, 0xa855f7, 0xfacc15, 0x22c55e],
      lifespan: 1200,
      frequency: 120,
      quantity: 4
    });
    emitter.setDepth(3);
  }
}
