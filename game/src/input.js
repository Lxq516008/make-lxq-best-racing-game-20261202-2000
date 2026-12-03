// Keyboard and mouse: arrows/WASD to drive, P to pause, M to mute, R to
// restart, and clicks on the title and results buttons.

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.clicks = [];
    this.paused = false;
    this.muted = false;
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.key.toLowerCase());
      if (e.key.toLowerCase() === 'p' || e.key === 'Escape') this.paused = !this.paused;
      if (e.key.toLowerCase() === 'm') this.muted = !this.muted;
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    canvas.addEventListener('mousedown', (e) => {
      this.clicks.push({ x: e.clientX, y: e.clientY });
    });
    window.addEventListener('blur', () => this.keys.clear());
  }

  down(...names) {
    return names.some((n) => this.keys.has(n));
  }

  /** Driving input for this frame: throttle, brake, steer. */
  drive() {
    const throttle = this.down('arrowup', 'w') ? 1 : 0;
    const brake = this.down('arrowdown', 's') ? 1 : 0;
    const steer = (this.down('arrowleft', 'a') ? -1 : 0) + (this.down('arrowright', 'd') ? 1 : 0);
    return { throttle, brake, steer };
  }

  takeClicks() {
    const out = this.clicks;
    this.clicks = [];
    return out;
  }

  hit(click, rect) {
    return click.x >= rect.x && click.x <= rect.x + rect.w && click.y >= rect.y && click.y <= rect.y + rect.h;
  }
}
