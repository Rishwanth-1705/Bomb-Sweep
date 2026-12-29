/**
 * BOMB SWEEP — HUD & Overlay Controller
 * Keeps DOM updates cleanly decoupled from canvas rendering and game logic.
 */
(function (root) {
  const BombSweep = (root.BombSweep = root.BombSweep || {});

  class HudController {
    constructor() {
      this.scoreEl = document.getElementById("hud-score");
      this.bestEl = document.getElementById("hud-best");
      this.titleBestEl = document.getElementById("title-best-score");
      this.timerEl = document.getElementById("hud-timer");
      this.levelEl = document.getElementById("hud-level");
      this.bombsEl = document.getElementById("hud-bombs");
      this.securedEl = document.getElementById("hud-secured");
      this.pauseBtn = document.getElementById("pause-btn");
      this.hudRestartBtn = document.getElementById("hud-restart-btn");
      this.musicBtn = document.getElementById("music-btn");
      this.soundBtn = document.getElementById("sound-btn");
      this.menuBtn = document.getElementById("menu-btn");
      this.startBtn = document.getElementById("start-btn");
      this.selectLevelBtn = document.getElementById("select-level-btn");
      this.levelSelectOverlay = document.getElementById("level-select-overlay");
      this.levelGridEl = document.getElementById("level-grid");
      this.lsBackBtn = document.getElementById("ls-back-btn");
      this.pauseOverlay = document.getElementById("pause-overlay");
      this.resumeBtn = document.getElementById("resume-btn");
      this.pauseRestartBtn = document.getElementById("pause-restart-btn");
      this.pauseLevelsBtn = document.getElementById("pause-levels-btn");
      this.pauseMenuBtn = document.getElementById("pause-menu-btn");
      this.restartBtn = document.getElementById("restart-btn");
      this.goMenuBtn = document.getElementById("go-menu-btn");
      this.playAgainBtn = document.getElementById("play-again-btn");
      this.nextLevelBtn = document.getElementById("next-level-btn");
      this.lcMenuBtn = document.getElementById("lc-menu-btn");
      this.victoryOverlay = document.getElementById("victory-overlay");
      this.vicScoreEl = document.getElementById("vic-score");
      this.vicBestTagEl = document.getElementById("vic-best-tag");
      this.vicSectorsEl = document.getElementById("vic-sectors");
      this.vicBestEl = document.getElementById("vic-best");
      this.vicTimeEl = document.getElementById("vic-time");
      this.vicLevelsListEl = document.getElementById("vic-levels-list");
      this.vicPlayAgainBtn = document.getElementById("vic-play-again-btn");
      this.vicLevelsBtn = document.getElementById("vic-levels-btn");
      this.vicMenuBtn = document.getElementById("vic-menu-btn");
      this.titleOverlay = document.getElementById("title-overlay");
      this.briefingOverlay = document.getElementById("briefing-overlay");
      this.briefingKickerEl = document.getElementById("briefing-kicker");
      this.briefingTitleEl = document.getElementById("briefing-title");
      this.briefingListEl = document.getElementById("briefing-list");
      this.deployBtn = document.getElementById("deploy-btn");
      this.bfBombsEl = document.getElementById("bf-bombs");
      this.bfSafeEl = document.getElementById("bf-safe");
      this.bfSwitchesEl = document.getElementById("bf-switches");
      this.bfMovesEl = document.getElementById("bf-moves");
      this.bfPushesEl = document.getElementById("bf-pushes");
      this.bfTimeEl = document.getElementById("bf-time");
      this.gameOverOverlay = document.getElementById("gameover-overlay");
      this.gameOverKickerEl = document.getElementById("gameover-kicker");
      this.completeOverlay = document.getElementById("complete-overlay");
      this.completeKickerEl = document.getElementById("complete-kicker");
      this.completeTitleEl = document.getElementById("complete-title");
      this.completeSubtitleEl = document.getElementById("complete-subtitle");
      this.lcSecuredEl = document.getElementById("lc-secured");
      this.lcBaseEl = document.getElementById("lc-base");
      this.lcSpeedEl = document.getElementById("lc-speed");
      this.lcEffRowEl = document.getElementById("lc-eff-row");
      this.lcResourcesEl = document.getElementById("lc-resources");
      this.lcEfficiencyEl = document.getElementById("lc-efficiency");
      this.lcClearEl = document.getElementById("lc-clear");
      this.lcTimeEl = document.getElementById("lc-time");
      this.lcTotalEl = document.getElementById("lc-total");
      this.gameOverReasonEl = document.getElementById("gameover-reason");
      this.goScoreEl = document.getElementById("go-score");
      this.goSecuredEl = document.getElementById("go-secured");
      this.goTimeEl = document.getElementById("go-time");
      this.statusDot = document.getElementById("status-dot");
      this.statusText = document.getElementById("status-text");
      this.coordEl = document.getElementById("coord-readout");
      this.resourceStrip = document.getElementById("resource-strip");
      this.movesEl = document.getElementById("hud-moves");
      this.movesBarEl = document.getElementById("moves-bar");
      this.pushesEl = document.getElementById("hud-pushes");
      this.pushesBarEl = document.getElementById("pushes-bar");
      this.priorityEl = document.getElementById("hud-priority");
      this.powerupBadgesEl = document.getElementById("powerup-badges");
      this.buffSpeedEl = document.getElementById("buff-speed");
      this.buffFreezeEl = document.getElementById("buff-freeze");

      this._lastFormattedTime = "";
      this._lastScore = null;
      this._lastLevel = null;
      this._lastBombs = null;
      this._lastSecured = null;
      this._lastCoord = "";
      this._lastMovesText = "";
      this._lastPushesText = "";
      this._lastPriorityText = "";
      this._lastSpeedText = "";
      this._lastFreezeText = "";
    }

    bindActions({
      onStart,
      onOpenLevelSelect,
      onCloseLevelSelect,
      onSelectLevel,
      onTogglePause,
      onDeploy,
      onRestart,
      onNextLevel,
      onMenu,
      onToggleSound,
      onToggleMusic,
    }) {
      this._onSelectLevel = onSelectLevel || (() => {});
      if (this.startBtn) this.startBtn.addEventListener("click", onStart);
      if (this.selectLevelBtn && onOpenLevelSelect) this.selectLevelBtn.addEventListener("click", onOpenLevelSelect);
      if (this.lsBackBtn && onCloseLevelSelect) this.lsBackBtn.addEventListener("click", onCloseLevelSelect);
      if (this.pauseBtn && onTogglePause) this.pauseBtn.addEventListener("click", onTogglePause);
      if (this.resumeBtn && onTogglePause) this.resumeBtn.addEventListener("click", onTogglePause);
      if (this.hudRestartBtn && onRestart) this.hudRestartBtn.addEventListener("click", onRestart);
      if (this.pauseRestartBtn && onRestart) this.pauseRestartBtn.addEventListener("click", onRestart);
      if (this.pauseLevelsBtn && onOpenLevelSelect) this.pauseLevelsBtn.addEventListener("click", onOpenLevelSelect);
      if (this.pauseMenuBtn) this.pauseMenuBtn.addEventListener("click", onMenu);
      if (this.deployBtn && onDeploy) this.deployBtn.addEventListener("click", onDeploy);
      if (this.restartBtn && onRestart) this.restartBtn.addEventListener("click", onRestart);
      if (this.goMenuBtn) this.goMenuBtn.addEventListener("click", onMenu);
      if (this.nextLevelBtn && onNextLevel) this.nextLevelBtn.addEventListener("click", onNextLevel);
      if (this.playAgainBtn && onRestart) this.playAgainBtn.addEventListener("click", onRestart);
      if (this.lcMenuBtn) this.lcMenuBtn.addEventListener("click", onMenu);
      if (this.vicPlayAgainBtn && onNextLevel) this.vicPlayAgainBtn.addEventListener("click", onNextLevel);
      if (this.vicLevelsBtn && onOpenLevelSelect) this.vicLevelsBtn.addEventListener("click", onOpenLevelSelect);
      if (this.vicMenuBtn) this.vicMenuBtn.addEventListener("click", onMenu);
      if (this.menuBtn) this.menuBtn.addEventListener("click", onMenu);
      if (this.soundBtn && onToggleSound) this.soundBtn.addEventListener("click", onToggleSound);
      if (this.musicBtn && onToggleMusic) this.musicBtn.addEventListener("click", onToggleMusic);
    }

    setMusicMuted(muted) {
      if (!this.musicBtn) return;
      this.musicBtn.textContent = muted ? "BGM OFF" : "BGM ON";
      this.musicBtn.setAttribute("aria-pressed", String(Boolean(muted)));
      this.musicBtn.classList.toggle("hud-btn--muted", Boolean(muted));
    }

    setBestScore(best) {
      const formatted = String(Math.max(0, Math.floor(best))).padStart(6, "0");
      if (this.bestEl) this.bestEl.textContent = formatted;
      if (this.titleBestEl) this.titleBestEl.textContent = formatted;
    }

    renderLevelSelect(levels, progress = {}) {
      if (!this.levelGridEl || typeof document === "undefined" || !document.createElement) return;
      this.levelGridEl.innerHTML = "";
      levels.forEach((lvl, idx) => {
        const rec = progress[lvl.level] || {};
        const card = document.createElement("button");
        card.type = "button";
        card.className = `level-card${rec.cleared ? " is-cleared" : ""}`;

        const head = document.createElement("div");
        head.className = "lc-head";
        const num = document.createElement("span");
        num.textContent = `SECTOR ${String(lvl.level).padStart(2, "0")}`;
        head.appendChild(num);
        if (rec.cleared) {
          const chk = document.createElement("span");
          chk.className = "lc-check";
          chk.textContent = "✓ CLEARED";
          head.appendChild(chk);
        }

        const name = document.createElement("div");
        name.className = "lc-name";
        const parts = (lvl.name || "").split("—");
        name.textContent = (parts[1] || lvl.name || "SECTOR").trim();

        const tags = document.createElement("div");
        tags.className = "lc-tags";
        const tagList = [`${lvl.bombs.length} BOMBS`, `${lvl.safeZones.length} ZONES`, `${lvl.timeLimit}s`];
        if ((lvl.switches || []).length > 0) tagList.push(`${lvl.switches.length} SW`);
        if ((lvl.movingBarriers || []).length > 0) tagList.push(`${lvl.movingBarriers.length} MOV`);
        if ((lvl.powerUps || []).length > 0) tagList.push(`${lvl.powerUps.length} PU`);
        for (const t of tagList) {
          const chip = document.createElement("span");
          chip.className = "lc-tag";
          chip.textContent = t;
          tags.appendChild(chip);
        }

        const best = document.createElement("div");
        best.className = "lc-best";
        const bestLabel = document.createElement("span");
        bestLabel.style.color = "var(--text-muted)";
        bestLabel.style.fontWeight = "500";
        bestLabel.textContent = "BEST ";
        const bestVal = document.createElement("span");
        bestVal.textContent = rec.bestScore ? String(rec.bestScore).padStart(6, "0") : "------";
        best.appendChild(bestLabel);
        best.appendChild(bestVal);

        card.appendChild(head);
        card.appendChild(name);
        card.appendChild(tags);
        card.appendChild(best);
        card.addEventListener("click", () => this._onSelectLevel(idx));
        this.levelGridEl.appendChild(card);
      });
    }

    setMuted(muted) {
      if (!this.soundBtn) return;
      this.soundBtn.textContent = muted ? "SFX OFF" : "SFX ON";
      this.soundBtn.setAttribute("aria-pressed", String(Boolean(muted)));
      this.soundBtn.classList.toggle("hud-btn--muted", Boolean(muted));
    }

    setScreen(gameState) {
      const isMenu = gameState === BombSweep.GameState.MENU;
      const isSelect = gameState === BombSweep.GameState.LEVEL_SELECT;
      const isBriefing = gameState === BombSweep.GameState.BRIEFING;
      const isPlaying = gameState === BombSweep.GameState.PLAYING;
      const isPaused = gameState === BombSweep.GameState.PAUSED;
      const isGameOver = gameState === BombSweep.GameState.GAME_OVER;
      const isComplete = gameState === BombSweep.GameState.LEVEL_COMPLETE;
      const isVictory = gameState === BombSweep.GameState.VICTORY;

      if (this.titleOverlay) this.titleOverlay.classList.toggle("is-hidden", !isMenu);
      if (this.levelSelectOverlay) this.levelSelectOverlay.classList.toggle("is-hidden", !isSelect);
      if (this.briefingOverlay) this.briefingOverlay.classList.toggle("is-hidden", !isBriefing);
      if (this.pauseOverlay) this.pauseOverlay.classList.toggle("is-hidden", !isPaused);
      if (this.gameOverOverlay) this.gameOverOverlay.classList.toggle("is-hidden", !isGameOver);
      if (this.completeOverlay) this.completeOverlay.classList.toggle("is-hidden", !isComplete);
      if (this.victoryOverlay) this.victoryOverlay.classList.toggle("is-hidden", !isVictory);

      if (this.pauseBtn) this.pauseBtn.hidden = !isPlaying;
      if (this.hudRestartBtn) this.hudRestartBtn.hidden = !isPlaying && !isPaused;
      if (this.menuBtn) this.menuBtn.hidden = isMenu || isSelect || isVictory;

      if (this.statusDot) {
        this.statusDot.classList.toggle("is-active", isPlaying || isComplete || isVictory);
        this.statusDot.classList.toggle("is-danger", isGameOver);
      }
      if (this.statusText) {
        this.statusText.textContent = isVictory
          ? "VICTORY"
          : isComplete
          ? "CLEARED"
          : isGameOver
          ? "DETONATION"
          : isPaused
          ? "PAUSED"
          : isSelect
          ? "SELECT"
          : isBriefing
          ? "BRIEFING"
          : isPlaying
          ? "ACTIVE"
          : "STANDBY";
      }
    }

    showVictory({ totalScore, highScore, isNewBest, elapsedSeconds, levels, progress }) {
      if (this.vicScoreEl) {
        this.vicScoreEl.textContent = String(Math.max(0, Math.floor(totalScore))).padStart(6, "0");
      }
      if (this.vicBestTagEl) {
        this.vicBestTagEl.hidden = !isNewBest;
      }
      if (this.vicBestEl) {
        this.vicBestEl.textContent = String(Math.max(0, Math.floor(highScore))).padStart(6, "0");
      }
      if (this.vicTimeEl) {
        this.vicTimeEl.textContent = this._formatTime(elapsedSeconds);
      }
      if (this.vicSectorsEl && levels) {
        const clearedCount = levels.filter((l) => progress && progress[l.level] && progress[l.level].cleared).length;
        this.vicSectorsEl.textContent = `${clearedCount}/${levels.length}`;
      }
      if (this.vicLevelsListEl && levels && typeof document !== "undefined" && document.createElement) {
        this.vicLevelsListEl.innerHTML = "";
        for (const lvl of levels) {
          const rec = (progress && progress[lvl.level]) || {};
          const chip = document.createElement("div");
          chip.className = "vic-lvl-chip";
          const lbl = document.createElement("span");
          lbl.textContent = `S${String(lvl.level).padStart(2, "0")}`;
          const val = document.createElement("strong");
          val.textContent = rec.bestScore ? String(rec.bestScore) : "--";
          chip.appendChild(lbl);
          chip.appendChild(val);
          this.vicLevelsListEl.appendChild(chip);
        }
      }
      this.setScreen(BombSweep.GameState.VICTORY);
    }

    showBriefing(levelCfg) {
      if (this.briefingKickerEl) {
        this.briefingKickerEl.textContent = `LEVEL ${String(levelCfg.level).padStart(2, "0")} BRIEFING`;
      }
      if (this.briefingTitleEl) {
        const parts = (levelCfg.name || "").split("—");
        this.briefingTitleEl.textContent = (parts[1] || levelCfg.name || "SECTOR").trim();
      }
      if (this.bfBombsEl) {
        this.bfBombsEl.textContent = `${levelCfg.bombs.length} BOMBS`;
      }
      if (this.bfSafeEl) {
        this.bfSafeEl.textContent = `${levelCfg.safeZones.length} SAFE ZONES`;
      }
      if (this.bfSwitchesEl) {
        const swCount = (levelCfg.switches || []).length;
        this.bfSwitchesEl.hidden = swCount === 0;
        this.bfSwitchesEl.textContent = `${swCount} ${swCount === 1 ? "SWITCH" : "SWITCHES"}`;
      }
      if (this.bfMovesEl) {
        this.bfMovesEl.hidden = typeof levelCfg.moveLimit !== "number";
        this.bfMovesEl.textContent = `${levelCfg.moveLimit} MOVES`;
      }
      if (this.bfPushesEl) {
        this.bfPushesEl.hidden = typeof levelCfg.pushLimit !== "number";
        this.bfPushesEl.textContent = `${levelCfg.pushLimit} PUSHES`;
      }
      if (this.bfTimeEl) {
        this.bfTimeEl.textContent = `${levelCfg.timeLimit || 45}s LIMIT`;
      }
      if (this.briefingListEl && typeof document !== "undefined" && document.createElement) {
        this.briefingListEl.innerHTML = "";
        (levelCfg.briefing || []).forEach((line, idx) => {
          const li = document.createElement("li");
          const num = document.createElement("span");
          num.className = "inst-step";
          num.textContent = String(idx + 1);
          const span = document.createElement("span");
          span.textContent = line;
          li.appendChild(num);
          li.appendChild(span);
          this.briefingListEl.appendChild(li);
        });
      }
      this.setScreen(BombSweep.GameState.BRIEFING);
    }

    showLevelComplete({
      levelName,
      bombsSecured,
      totalBombs,
      basePoints,
      speedBonus,
      efficiencyBonus = 0,
      movesLeft = null,
      pushesLeft = null,
      clearBonus,
      totalScore,
      elapsedSeconds,
      hasNextLevel = false,
    }) {
      if (this.completeKickerEl) {
        this.completeKickerEl.textContent = `${levelName || "SECTOR"} CLEARED`;
      }
      if (this.completeTitleEl) {
        this.completeTitleEl.textContent = hasNextLevel ? "LEVEL COMPLETE" : "MISSION COMPLETE";
      }
      if (this.completeSubtitleEl) {
        this.completeSubtitleEl.textContent = hasNextLevel
          ? `All ${totalBombs} bombs safely secured! Ready for the next sector?`
          : "All sectors cleared! Every bomb was safely secured.";
      }
      if (this.nextLevelBtn) {
        this.nextLevelBtn.hidden = !hasNextLevel;
      }
      if (this.playAgainBtn) {
        this.playAgainBtn.textContent = hasNextLevel ? "REPLAY" : "PLAY AGAIN";
      }
      if (this.lcSecuredEl) {
        this.lcSecuredEl.textContent = `${bombsSecured}/${totalBombs}`;
      }
      if (this.lcBaseEl) {
        this.lcBaseEl.textContent = `+${basePoints}`;
      }
      if (this.lcSpeedEl) {
        this.lcSpeedEl.textContent = `+${speedBonus}`;
      }
      if (this.lcEffRowEl) {
        const showEff = movesLeft !== null || pushesLeft !== null;
        this.lcEffRowEl.hidden = !showEff;
        if (showEff) {
          if (this.lcResourcesEl) {
            this.lcResourcesEl.textContent = `${movesLeft ?? 0}M · ${pushesLeft ?? 0}P`;
          }
          if (this.lcEfficiencyEl) {
            this.lcEfficiencyEl.textContent = `+${efficiencyBonus}`;
          }
        }
      }
      if (this.lcClearEl) {
        this.lcClearEl.textContent = `+${clearBonus}`;
      }
      if (this.lcTimeEl) {
        this.lcTimeEl.textContent = this._formatTime(elapsedSeconds);
      }
      if (this.lcTotalEl) {
        this.lcTotalEl.textContent = String(Math.max(0, Math.floor(totalScore))).padStart(6, "0");
      }
      this.setScreen(BombSweep.GameState.LEVEL_COMPLETE);
    }

    setStatus(label, variant = "normal") {
      if (this.statusText) this.statusText.textContent = label;
      if (this.statusDot) {
        this.statusDot.classList.toggle("is-active", variant === "active");
        this.statusDot.classList.toggle("is-danger", variant === "danger");
      }
    }

    showGameOver({ score, bombsSecured, totalBombs, timeRemaining, sectorLabel, cause = "detonation" }) {
      if (this.gameOverKickerEl) {
        if (cause === "timeout") {
          this.gameOverKickerEl.textContent = "TIME EXPIRED";
        } else if (cause === "moves") {
          this.gameOverKickerEl.textContent = "OUT OF MOVES";
        } else if (cause === "pushes") {
          this.gameOverKickerEl.textContent = "OUT OF PUSHES";
        } else {
          this.gameOverKickerEl.textContent = "DETONATION DETECTED";
        }
      }
      if (this.gameOverReasonEl) {
        if (cause === "timeout") {
          this.gameOverReasonEl.textContent =
            "The sector countdown reached zero before all bombs were secured.";
        } else if (cause === "moves") {
          this.gameOverReasonEl.textContent =
            "You ran out of moves before all bombs were secured.";
        } else if (cause === "pushes") {
          this.gameOverReasonEl.textContent =
            "You ran out of pushes before all bombs were secured.";
        } else {
          this.gameOverReasonEl.textContent = sectorLabel
            ? `Bomb detonated in Sector ${sectorLabel} outside a safe zone.`
            : "A bomb detonated outside a designated safe zone.";
        }
      }
      if (this.goScoreEl) {
        this.goScoreEl.textContent = String(Math.max(0, Math.floor(score))).padStart(6, "0");
      }
      if (this.goSecuredEl) {
        this.goSecuredEl.textContent = `${bombsSecured}/${totalBombs}`;
      }
      if (this.goTimeEl) {
        this.goTimeEl.textContent = this._formatTime(Math.ceil(Math.max(0, timeRemaining)));
      }
      this.setScreen(BombSweep.GameState.GAME_OVER);
    }

    update({
      score,
      timeRemaining,
      level,
      bombsRemaining,
      bombsSecured = 0,
      sectorLabel,
      moveLimit = null,
      movesRemaining = null,
      pushLimit = null,
      pushesRemaining = null,
      urgentBombInfo = null,
      activeEffects = null,
    }) {
      if (score !== this._lastScore && this.scoreEl) {
        const increased = this._lastScore !== null && score > this._lastScore;
        this._lastScore = score;
        this.scoreEl.textContent = String(Math.max(0, Math.floor(score))).padStart(6, "0");
        if (increased) this._pulseElement(this.scoreEl);
      }

      const formattedTime = this._formatTime(Math.ceil(Math.max(0, timeRemaining)));
      if (formattedTime !== this._lastFormattedTime && this.timerEl) {
        this._lastFormattedTime = formattedTime;
        this.timerEl.textContent = formattedTime;
      }
      if (this.timerEl) {
        const isFrozen = Boolean(activeEffects && activeEffects.freezeRemaining > 0);
        const isCritical = !isFrozen && timeRemaining > 0 && timeRemaining <= 6;
        const isWarning = !isFrozen && timeRemaining > 6 && timeRemaining <= 12;
        this.timerEl.classList.toggle("is-frozen", isFrozen);
        this.timerEl.classList.toggle("is-critical", isCritical);
        this.timerEl.classList.toggle("is-warning", isWarning);
      }

      if (level !== this._lastLevel && this.levelEl) {
        this._lastLevel = level;
        this.levelEl.textContent = String(level).padStart(2, "0");
      }

      if (bombsRemaining !== this._lastBombs && this.bombsEl) {
        this._lastBombs = bombsRemaining;
        this.bombsEl.textContent = String(Math.max(0, bombsRemaining)).padStart(2, "0");
      }

      if (bombsSecured !== this._lastSecured && this.securedEl) {
        const increased = this._lastSecured !== null && bombsSecured > this._lastSecured;
        this._lastSecured = bombsSecured;
        this.securedEl.textContent = String(Math.max(0, bombsSecured)).padStart(2, "0");
        if (increased) this._pulseElement(this.securedEl);
      }

      if (sectorLabel !== this._lastCoord && this.coordEl) {
        this._lastCoord = sectorLabel;
        this.coordEl.textContent = sectorLabel ? `SECTOR ${sectorLabel}` : "SECTOR --";
      }

      // Limited-resource bar (moves & pushes) — shown only when level sets limits
      const hasLimits = moveLimit !== null || pushLimit !== null;
      if (this.resourceStrip) {
        this.resourceStrip.hidden = !hasLimits;
      }
      if (hasLimits) {
        this._updateResourceMeter(this.movesEl, this.movesBarEl, movesRemaining, moveLimit, "_lastMovesText");
        this._updateResourceMeter(this.pushesEl, this.pushesBarEl, pushesRemaining, pushLimit, "_lastPushesText");
      }

      if (this.priorityEl) {
        const nextText = urgentBombInfo
          ? `${urgentBombInfo.sector}${urgentBombInfo.zoneLabel ? ` · ${urgentBombInfo.zoneLabel}` : ""} · ${
              urgentBombInfo.remaining < 10
                ? urgentBombInfo.remaining.toFixed(1)
                : String(Math.ceil(urgentBombInfo.remaining))
            }s`
          : "--";
        if (nextText !== this._lastPriorityText) {
          this._lastPriorityText = nextText;
          this.priorityEl.textContent = nextText;
        }
        const isCrit = Boolean(urgentBombInfo && urgentBombInfo.remaining <= 5.0);
        const isWarn = Boolean(urgentBombInfo && !isCrit && urgentBombInfo.remaining <= 10.0);
        this.priorityEl.classList.toggle("is-critical", isCrit);
        this.priorityEl.classList.toggle("is-warning", isWarn);
      }

      if (this.powerupBadgesEl && activeEffects) {
        const hasSpeed = activeEffects.speedRemaining > 0;
        const hasFreeze = activeEffects.freezeRemaining > 0;
        this.powerupBadgesEl.hidden = !hasSpeed && !hasFreeze;
        if (this.buffSpeedEl) {
          this.buffSpeedEl.hidden = !hasSpeed;
          const speedText = hasSpeed ? `⚡ SPEED ${activeEffects.speedRemaining.toFixed(1)}s` : "";
          if (speedText !== this._lastSpeedText) {
            this._lastSpeedText = speedText;
            this.buffSpeedEl.textContent = speedText;
          }
        }
        if (this.buffFreezeEl) {
          this.buffFreezeEl.hidden = !hasFreeze;
          const freezeText = hasFreeze ? `❄ FREEZE ${activeEffects.freezeRemaining.toFixed(1)}s` : "";
          if (freezeText !== this._lastFreezeText) {
            this._lastFreezeText = freezeText;
            this.buffFreezeEl.textContent = freezeText;
          }
        }
      }
    }

    _updateResourceMeter(valueEl, barEl, remaining, limit, cacheKey) {
      if (limit === null || limit <= 0) return;
      const safeRem = Math.max(0, remaining);
      const ratio = Math.max(0, Math.min(1, safeRem / limit));
      const isCritical = ratio <= 0.15;
      const isWarning = !isCritical && ratio <= 0.3;
      const text = `${String(safeRem).padStart(2, "0")}/${String(limit).padStart(2, "0")}`;

      if (valueEl && this[cacheKey] !== text) {
        this[cacheKey] = text;
        valueEl.textContent = text;
      }
      if (valueEl) {
        valueEl.classList.toggle("is-critical", isCritical);
        valueEl.classList.toggle("is-warning", isWarning);
      }
      if (barEl) {
        barEl.style.width = `${(ratio * 100).toFixed(1)}%`;
        barEl.classList.toggle("is-critical", isCritical);
        barEl.classList.toggle("is-warning", isWarning);
      }
    }

    _pulseElement(el) {
      el.classList.remove("is-pulsing");
      void el.offsetWidth; // Force reflow so consecutive pulses restart cleanly
      el.classList.add("is-pulsing");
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
