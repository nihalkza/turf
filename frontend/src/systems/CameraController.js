export class CameraController {
  constructor(scene, arenaSize = 2000) {
    this.scene = scene;
    this.arenaSize = arenaSize;
    this.curX = arenaSize * 0.5;
    this.curY = arenaSize * 0.5;
    this.initialized = false;
  }

  fitArena() {
    const cam = this.scene.cameras.main;
    const vw = this.scene.scale.width;
    const vh = this.scene.scale.height;
    const minDim = Math.min(vw, vh);

    const targetSpan = minDim < 640 ? 620 : 960;
    const zoom = Math.max(0.52, Math.min(1.15, minDim / targetSpan));
    cam.setZoom(zoom);
  }

  follow(targetX, targetY, dt) {
    const cam = this.scene.cameras.main;
    if (!this.initialized) {
      this.curX = targetX;
      this.curY = targetY;
      this.initialized = true;
    } else {
      const alpha = Math.min(1, dt * 8);
      this.curX += (targetX - this.curX) * alpha;
      this.curY += (targetY - this.curY) * alpha;
    }

    const halfW = (this.scene.scale.width * 0.5) / cam.zoom;
    const halfH = (this.scene.scale.height * 0.5) / cam.zoom;
    const pad = 60;

    let cx = this.curX;
    let cy = this.curY;
    if (halfW * 2 < this.arenaSize + pad * 2) {
      cx = Math.max(halfW - pad, Math.min(this.arenaSize - halfW + pad, cx));
    } else {
      cx = this.arenaSize * 0.5;
    }
    if (halfH * 2 < this.arenaSize + pad * 2) {
      cy = Math.max(halfH - pad, Math.min(this.arenaSize - halfH + pad, cy));
    } else {
      cy = this.arenaSize * 0.5;
    }

    cam.centerOn(cx, cy);
  }
}
