export class CameraController {
  constructor(scene, arenaSize = 2000) {
    this.scene = scene;
    this.arenaSize = arenaSize;
  }

  fitArena() {
    const cam = this.scene.cameras.main;
    const vw = this.scene.scale.width;
    const vh = this.scene.scale.height;

    // Reserve breathing room for top scoreboard HUD & bottom power-up bar on mobile
    const topReserve = vw < 600 ? 74 : 84;
    const bottomReserve = vw < 600 ? 64 : 68;
    const availW = Math.max(240, vw - 20);
    const availH = Math.max(240, vh - topReserve - bottomReserve);

    const zoom = Math.min(availW / this.arenaSize, availH / this.arenaSize);
    cam.setZoom(zoom);
    cam.centerOn(this.arenaSize * 0.5, this.arenaSize * 0.5 - (topReserve - bottomReserve) * 0.25 / zoom);
  }
}
