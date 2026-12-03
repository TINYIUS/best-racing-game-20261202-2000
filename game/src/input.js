// Emberline GP — keyboard and mouse. One clear job: turn keys and clicks
// into the drive inputs the physics reads, and the menu actions the game reads.

export class Input {
  constructor() {
    this.keys = new Set();
    this.pressed = new Set();
    this.mouse = { x: 0, y: 0, clicked: false, clickX: 0, clickY: 0 };
    this.onKeyDown = (event) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
        event.preventDefault();
      }
      if (!event.repeat) this.pressed.add(event.code);
      this.keys.add(event.code);
    };
    this.onKeyUp = (event) => this.keys.delete(event.code);
    this.onMouseMove = (event) => {
      this.mouse.x = event.clientX;
      this.mouse.y = event.clientY;
    };
    this.onMouseDown = (event) => {
      this.mouse.clicked = true;
      this.mouse.clickX = event.clientX;
      this.mouse.clickY = event.clientY;
    };
    this.onBlur = () => this.keys.clear();
  }

  attach() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('blur', this.onBlur);
  }

  /** True only on the frame the key went down; call once per frame per key. */
  wasPressed(code) {
    return this.pressed.has(code);
  }

  /** Clear the per-frame edges; called by the game at the end of each frame. */
  endFrame() {
    this.pressed.clear();
    this.mouse.clicked = false;
  }

  held(...codes) {
    return codes.some((code) => this.keys.has(code));
  }

  /** Steering, throttle, brake and handbrake for the player car. */
  drive() {
    const left = this.held('ArrowLeft', 'KeyA') ? 1 : 0;
    const right = this.held('ArrowRight', 'KeyD') ? 1 : 0;
    const up = this.held('ArrowUp', 'KeyW') ? 1 : 0;
    const down = this.held('ArrowDown', 'KeyS') ? 1 : 0;
    return {
      steer: right - left,
      throttle: up,
      brake: down,
      drift: this.held('Space'),
    };
  }
}
