/**
 * BOMB SWEEP — Keyboard Input Manager
 * Handles WASD + Arrow keys with snappy initial tap and smooth held-key repeat.
 */
(function (root) {
  const BombSweep = (root.BombSweep = root.BombSweep || {});

  class InputManager {
    constructor(options = {}) {
      this.onMove = options.onMove || (() => {});
      this.onStart = options.onStart || (() => {});
      this.onMenu = options.onMenu || (() => {});

      this.heldStack = []; // Most recently pressed movement key sits at the end
      this.repeatTimer = 0;
      this.hasRepeated = false;
      this.enabled = false;

      this._handleKeyDown = this._handleKeyDown.bind(this);
      this._handleKeyUp = this._handleKeyUp.bind(this);
      this._handleBlur = this._handleBlur.bind(this);
    }

    attach() {
      window.addEventListener("keydown", this._handleKeyDown, { passive: false });
      window.addEventListener("keyup", this._handleKeyUp);
      window.addEventListener("blur", this._handleBlur);
    }

    detach() {
      window.removeEventListener("keydown", this._handleKeyDown);
      window.removeEventListener("keyup", this._handleKeyUp);
      window.removeEventListener("blur", this._handleBlur);
    }

    setMovementEnabled(enabled) {
      this.enabled = Boolean(enabled);
      if (!this.enabled) {
        this.clearHeldKeys();
      }
    }

    clearHeldKeys() {
      this.heldStack.length = 0;
      this.repeatTimer = 0;
      this.hasRepeated = false;
    }

    update(dt) {
      if (!this.enabled || this.heldStack.length === 0) return;

      const { initialRepeatDelay, repeatInterval } = BombSweep.Config.PLAYER;
      this.repeatTimer += dt;
      const threshold = this.hasRepeated ? repeatInterval : initialRepeatDelay;

      if (this.repeatTimer >= threshold) {
        this.repeatTimer -= threshold;
        this.hasRepeated = true;
        const activeCode = this.heldStack[this.heldStack.length - 1];
        const move = BombSweep.Config.KEYS[activeCode];
        if (move) {
          this.onMove(move.dx, move.dy, move.dir);
        }
      }
    }

    _handleKeyDown(event) {
      const code = event.code;

      // Prevent browser scrolling for navigation keys
      if (
        code === "ArrowUp" ||
        code === "ArrowDown" ||
        code === "ArrowLeft" ||
        code === "ArrowRight" ||
        code === "Space"
      ) {
        event.preventDefault();
      }

      if (code === "Escape") {
        if (!event.repeat) this.onMenu();
        return;
      }

      if (!this.enabled) {
        if ((code === "Enter" || code === "Space") && !event.repeat) {
          this.onStart();
        }
        return;
      }

      const move = BombSweep.Config.KEYS[code];
      if (!move || event.repeat) return;

      // Track key stack so releasing one key smoothly falls back to another held key
      const existingIndex = this.heldStack.indexOf(code);
      if (existingIndex !== -1) {
        this.heldStack.splice(existingIndex, 1);
      }
      this.heldStack.push(code);

      this.repeatTimer = 0;
      this.hasRepeated = false;
      this.onMove(move.dx, move.dy, move.dir);
    }

    _handleKeyUp(event) {
      const index = this.heldStack.indexOf(event.code);
      if (index !== -1) {
        this.heldStack.splice(index, 1);
      }
      if (this.heldStack.length === 0) {
        this.repeatTimer = 0;
        this.hasRepeated = false;
      }
    }

    _handleBlur() {
      this.clearHeldKeys();
    }
  }

  BombSweep.InputManager = InputManager;
})(window);
