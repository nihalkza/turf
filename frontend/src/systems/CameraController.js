export class CameraController {
  constructor(scene, arenaSize = 2000) {
    this.scene = scene;
    this.arenaSize = arenaSize;
    this.curX = arenaSize * 0.5;
    this.curY = arenaSize * 0.5;
    this.initialized = false;
    this.baseZoom = 1;
    this.dramaZoom = false;
    this.zoomOutActive = false;
  }

  fitArena() {
    const cam = this.scene?.cameras?.main;
    if (!cam) return;
    const vw = this.scene.scale.width;
    const vh = this.scene.scale.height;
    const minDim = Math.min(vw, vh);

    // Zoom in for comfortable mobile & desktop readability (~620 world units visible across narrow mobile edge)
    const targetSpan = minDim < 640 ? 620 : 960;
    const zoom = Math.max(0.52, Math.min(1.15, minDim / targetSpan));
    this.baseZoom = zoom;
    if (!this.dramaZoom && !this.zoomOutActive) {
      cam.setZoom(zoom);
    }
  }

  setDramaZoom(active) {
    this.dramaZoom = !!active;
  }

  setZoomOut(active) {
    this.zoomOutActive = !!active;
  }

  follow(targetX, targetY, dt) {
    const cam = this.scene?.cameras?.main;
    if (!cam) return;
    const targetZoom = this.dramaZoom
      ? Math.min(1.45, this.baseZoom * 1.24)
      : this.zoomOutActive
        ? Math.max(0.42, this.baseZoom * 0.68)
        : this.baseZoom;
    if (Math.abs(cam.zoom - targetZoom) > 0.001) {
      const zoomRate = this.dramaZoom ? 8 : 4.5;
      cam.setZoom(cam.zoom + (targetZoom - cam.zoom) * (1 - Math.exp(-zoomRate * dt)));
    }

    if (!this.initialized) {
      this.curX = targetX;
      this.curY = targetY;
      this.initialized = true;
    } else {
      // Frame-rate independent exponential smoothing (locks cleanly onto player at 60-120Hz)
      const alpha = 1 - Math.exp(-15 * dt);
      this.curX += (targetX - this.curX) * alpha;
      this.curY += (targetY - this.curY) * alpha;
    }

    const halfW = (this.scene.scale.width * 0.5) / cam.zoom;
    const halfH = (this.scene.scale.height * 0.5) / cam.zoom;
    const pad = 160;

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
