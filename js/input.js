/**
 * BOMB SWEEP — Keyboard Input Manager
 * Handles WASD + Arrow keys with held-key priority stack and directional input buffering
 * for ultra-responsive, zero-stutter grid movement.
 */
(function (root) {
  const BombSweep = (root.BombSweep = root.BombSweep || {});

  class InputManager {
    constructor(options = {}) {
      this.onMove = options.onMove || (() => {});
      this.onStart = options.onStart || (() => {});
      this.onDeploy = options.onDeploy || (() => {});
      this.onPause = options.onPause || (() => {});
      this.onToggleMusic = options.onToggleMusic || (() => {});
      this.onRestart = options.onRestart || (() => {});
      this.onNextLevel = options.onNextLevel || (() => {});
      this.onMenu = options.onMenu || (() => {});

      this.heldStack = []; // Most recently pressed movement key sits at the end
      this.bufferedMove = null;
      this.bufferAge = 0;
      this.enabled = false;
      this.mode = BombSweep.GameState.MENU;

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

    setMode(mode) {
      this.mode = mode;
    }

    clearHeldKeys() {
      this.heldStack.length = 0;
      this.bufferedMove = null;
      this.bufferAge = 0;
    }

    /**
     * Returns the currently prioritized held direction, or null if none are held.
     */
    getActiveDirection() {
      if (!this.enabled || this.heldStack.length === 0) return null;
      const activeCode = this.heldStack[this.heldStack.length - 1];
      return BombSweep.Config.KEYS[activeCode] || null;
    }

    /**
     * Buffers a direction tap when the player is mid-step so corner turns execute
     * on the exact frame the current step completes.
     */
    queueMove(move) {
      if (!move) return;
      this.bufferedMove = { dx: move.dx, dy: move.dy, dir: move.dir };
      this.bufferAge = 0;
    }

    consumeBufferedMove() {
      if (!this.bufferedMove) return null;
      const move = this.bufferedMove;
      this.bufferedMove = null;
      this.bufferAge = 0;
      return move;
    }

    update(dt) {
      if (!this.bufferedMove) return;
      this.bufferAge += dt;
      if (this.bufferAge > BombSweep.Config.PLAYER.inputBufferWindow) {
        this.bufferedMove = null;
        this.bufferAge = 0;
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
        if (!event.repeat) {
          if (this.mode === BombSweep.GameState.PLAYING || this.mode === BombSweep.GameState.PAUSED) {
            this.onPause();
          } else {
            this.onMenu();
          }
        }
        return;
      }

      if (code === "KeyP" && !event.repeat) {
        if (this.mode === BombSweep.GameState.PLAYING || this.mode === BombSweep.GameState.PAUSED) {
          this.onPause();
        }
        return;
      }

      if (code === "KeyM" && !event.repeat) {
        this.onToggleMusic();
        return;
      }

      if (
        code === "KeyR" &&
        !event.repeat &&
        this.mode !== BombSweep.GameState.MENU &&
        this.mode !== BombSweep.GameState.LEVEL_SELECT
      ) {
        this.onRestart();
        return;
      }

      if (!this.enabled) {
        if (this.mode === BombSweep.GameState.PAUSED) {
          if (!event.repeat && (code === "Enter" || code === "Space")) {
            this.onPause();
          }
          return;
        }
        if (this.mode === BombSweep.GameState.BRIEFING) {
          if (
            !event.repeat &&
            (code === "Enter" || code === "Space" || Boolean(BombSweep.Config.KEYS[code]))
          ) {
            this.onDeploy();
          }
          return;
        }
        if ((code === "Enter" || code === "Space") && !event.repeat) {
          if (this.mode === BombSweep.GameState.LEVEL_COMPLETE) {
            this.onNextLevel();
          } else if (
            this.mode === BombSweep.GameState.GAME_OVER ||
            this.mode === BombSweep.GameState.VICTORY
          ) {
            this.onRestart();
          } else if (this.mode === BombSweep.GameState.MENU) {
            this.onStart();
          }
        }
        return;
      }

      const move = BombSweep.Config.KEYS[code];
      if (!move || event.repeat) return;

      // Maintain key priority stack so releasing a newer key gracefully resumes an older held key
      const existingIndex = this.heldStack.indexOf(code);
      if (existingIndex !== -1) {
        this.heldStack.splice(existingIndex, 1);
      }
      this.heldStack.push(code);

      // Trigger immediate step attempt (or buffer if currently moving)
      this.onMove(move.dx, move.dy, move.dir, true);
    }

    _handleKeyUp(event) {
      const index = this.heldStack.indexOf(event.code);
      if (index !== -1) {
        this.heldStack.splice(index, 1);
      }
    }

    _handleBlur() {
      this.clearHeldKeys();
    }
  }

  BombSweep.InputManager = InputManager;
})(window);
