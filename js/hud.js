/**
 * BOMB SWEEP — HUD & Overlay Controller
 * Keeps DOM updates cleanly decoupled from canvas rendering and game logic.
 */
(function (root) {
  const BombSweep = (root.BombSweep = root.BombSweep || {});

  class HudController {
    constructor() {
      this.scoreEl = document.getElementById("hud-score");
      this.timerEl = document.getElementById("hud-timer");
      this.levelEl = document.getElementById("hud-level");
      this.bombsEl = document.getElementById("hud-bombs");
      this.menuBtn = document.getElementById("menu-btn");
      this.startBtn = document.getElementById("start-btn");
      this.titleOverlay = document.getElementById("title-overlay");
      this.statusDot = document.getElementById("status-dot");
      this.statusText = document.getElementById("status-text");
      this.coordEl = document.getElementById("coord-readout");

      this._lastFormattedTime = "";
      this._lastScore = null;
      this._lastLevel = null;
      this._lastBombs = null;
      this._lastCoord = "";
    }

    bindActions({ onStart, onMenu }) {
      if (this.startBtn) {
        this.startBtn.addEventListener("click", onStart);
      }
      if (this.menuBtn) {
        this.menuBtn.addEventListener("click", onMenu);
      }
    }

    setScreen(gameState) {
      const isPlaying = gameState === BombSweep.GameState.PLAYING;

      if (this.titleOverlay) {
        this.titleOverlay.classList.toggle("is-hidden", isPlaying);
      }
      if (this.menuBtn) {
        this.menuBtn.hidden = !isPlaying;
      }
      if (this.statusDot) {
        this.statusDot.classList.toggle("is-active", isPlaying);
      }
      if (this.statusText) {
        this.statusText.textContent = isPlaying ? "ACTIVE" : "STANDBY";
      }
    }

    update({ score, elapsedSeconds, level, bombsRemaining, sectorLabel }) {
      if (score !== this._lastScore && this.scoreEl) {
        this._lastScore = score;
        this.scoreEl.textContent = String(Math.max(0, Math.floor(score))).padStart(6, "0");
      }

      const formattedTime = this._formatTime(elapsedSeconds);
      if (formattedTime !== this._lastFormattedTime && this.timerEl) {
        this._lastFormattedTime = formattedTime;
        this.timerEl.textContent = formattedTime;
      }

      if (level !== this._lastLevel && this.levelEl) {
        this._lastLevel = level;
        this.levelEl.textContent = String(level).padStart(2, "0");
      }

      if (bombsRemaining !== this._lastBombs && this.bombsEl) {
        this._lastBombs = bombsRemaining;
        this.bombsEl.textContent = String(Math.max(0, bombsRemaining)).padStart(2, "0");
      }

      if (sectorLabel !== this._lastCoord && this.coordEl) {
        this._lastCoord = sectorLabel;
        this.coordEl.textContent = sectorLabel ? `SECTOR ${sectorLabel}` : "SECTOR --";
      }
    }

    _formatTime(totalSeconds) {
      const whole = Math.max(0, Math.floor(totalSeconds));
      const minutes = Math.floor(whole / 60);
      const seconds = whole % 60;
      return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
    }
  }

  BombSweep.HudController = HudController;
})(window);
