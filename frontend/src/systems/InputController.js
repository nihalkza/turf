export class InputController {
  constructor(targetElement, onDirection, onTeleport) {
    this.target = targetElement;
    this.onDirection = onDirection;
    this.onTeleport = onTeleport;

    this.keys = new Set();
    this.activePointerId = null;
    this.originX = 0;
    this.originY = 0;
    this.knobX = 0;
    this.knobY = 0;
    this.lastSentAt = 0;
    this.lastDx = 0;
    this.lastDy = 0;
    this.sensitivity = 18; // minimum drag radius in px before locking direction
    this.enabled = false;

    this.joystickEl = this.createJoystickOverlay();
    this.bindEvents();
  }

  createJoystickOverlay() {
    const base = document.createElement('div');
    base.style.cssText =
      'position:fixed;width:110px;height:110px;border-radius:50%;border:2px solid rgba(0,212,255,0.55);' +
      'background:rgba(6,9,19,0.45);backdrop-filter:blur(4px);pointer-events:none;z-index:15;display:none;transform:translate(-50%,-50%);';
    const knob = document.createElement('div');
    knob.style.cssText =
      'position:absolute;left:50%;top:50%;width:44px;height:44px;border-radius:50%;' +
      'background:radial-gradient(circle,#00d4ff,#7e22ce);box-shadow:0 0 18px rgba(0,212,255,0.7);transform:translate(-50%,-50%);';
    base.appendChild(knob);
    document.body.appendChild(base);
    return { base, knob };
  }

  setEnabled(flag) {
    this.enabled = !!flag;
    if (!this.enabled) {
      this.keys.clear();
      this.hideJoystick();
    }
  }

  bindEvents() {
    this._onKeyDown = e => {
      if (!this.enabled) return;
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        e.preventDefault();
        this.keys.add(k);
        this.emitKeyboardDir();
      } else if (e.code === 'Space') {
        e.preventDefault();
        this.onTeleport?.();
      }
    };

    this._onKeyUp = e => {
      const k = e.key.toLowerCase();
      if (this.keys.delete(k) && this.enabled) {
        this.emitKeyboardDir();
      }
    };

    this._onPointerDown = e => {
      if (!this.enabled) return;
      if (e.target.closest('button, input, .modal-backdrop')) return;
      if (this.activePointerId !== null) return;
      this.activePointerId = e.pointerId;
      this.originX = e.clientX;
      this.originY = e.clientY;
      this.knobX = e.clientX;
      this.knobY = e.clientY;
      this.showJoystick(this.originX, this.originY, 0, 0);
    };

    this._onPointerMove = e => {
      if (!this.enabled || e.pointerId !== this.activePointerId) return;
      const dx = e.clientX - this.originX;
      const dy = e.clientY - this.originY;
      const dist = Math.hypot(dx, dy);
      const maxR = 45;
      const clamped = Math.min(dist, maxR);
      const ang = Math.atan2(dy, dx);
      this.showJoystick(this.originX, this.originY, Math.cos(ang) * clamped, Math.sin(ang) * clamped);

      if (dist >= this.sensitivity) {
        this.sendThrottled(dx / dist, dy / dist);
      }
    };

    this._onPointerUp = e => {
      if (e.pointerId === this.activePointerId) {
        this.hideJoystick();
      }
    };

    window.addEventListener('keydown', this._onKeyDown, { passive: false });
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onPointerUp);
  }

  emitKeyboardDir() {
    let dx = 0;
    let dy = 0;
    if (this.keys.has('w') || this.keys.has('arrowup')) dy -= 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) dy += 1;
    if (this.keys.has('a') || this.keys.has('arrowleft')) dx -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) dx += 1;
    const len = Math.hypot(dx, dy);
    if (len > 0) {
      this.sendThrottled(dx / len, dy / len);
    }
  }

  sendThrottled(dx, dy) {
    const now = performance.now();
    const dot = dx * this.lastDx + dy * this.lastDy;
    if (now - this.lastSentAt < 40 && dot > 0.992) return;
    this.lastSentAt = now;
    this.lastDx = dx;
    this.lastDy = dy;
    this.onDirection?.(dx, dy);
  }

  showJoystick(ox, oy, kx, ky) {
    this.joystickEl.base.style.display = 'block';
    this.joystickEl.base.style.left = `${ox}px`;
    this.joystickEl.base.style.top = `${oy}px`;
    this.joystickEl.knob.style.transform = `translate(calc(-50% + ${kx}px), calc(-50% + ${ky}px))`;
  }

  hideJoystick() {
    this.activePointerId = null;
    this.joystickEl.base.style.display = 'none';
  }

  destroy() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('pointercancel', this._onPointerUp);
    this.joystickEl.base.remove();
  }
}
