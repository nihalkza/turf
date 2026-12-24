const POWERUP_META = {
  SPEED: { color: 0xfacc15, icon: '⚡' },
  SHIELD: { color: 0x38bdf8, icon: '🛡️' },
  TELEPORT: { color: 0xc084fc, icon: '🌀' },
  DOUBLE_CAPTURE: { color: 0x22c55e, icon: '2X' },
  RADAR: { color: 0xf43f5e, icon: '📡' },
  ZOOM_OUT: { color: 0x0ea5e9, icon: '🔭' },
  AREA_BLAST: { color: 0xf97316, icon: '💥' },
  MAGNET: { color: 0xf43f5e, icon: '🧲' },
  GHOST: { color: 0xe2e8f0, icon: '👻' },
  FREEZE: { color: 0x38bdf8, icon: '❄️' }
};

export class PowerUpEntity {
  constructor(scene, item) {
    this.id = item.id;
    const meta = POWERUP_META[item.kind] || POWERUP_META.SPEED;

    this.container = scene.add.container(item.x, item.y).setDepth(6);
    this.ring = scene.add.circle(0, 0, 22, meta.color, 0.36);
    this.ring.setStrokeStyle(3, meta.color, 0.95);
    this.label = scene.add
      .text(0, 0, meta.icon, {
        fontFamily: 'Inter, sans-serif',
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#0f172a',
        strokeThickness: 4
      })
      .setOrigin(0.5);

    this.container.add([this.ring, this.label]);

    this.tween = scene.tweens.add({
      targets: this.container,
      scale: { from: 0.92, to: 1.12 },
      yoyo: true,
      repeat: -1,
      duration: 700,
      ease: 'Sine.easeInOut'
    });
  }

  destroy() {
    this.tween?.stop();
    this.container.destroy();
  }
}
