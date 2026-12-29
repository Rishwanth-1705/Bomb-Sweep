/**
 * BOMB SWEEP — Main Game Controller
 * Coordinates the game loop, state transitions, resizing, and module hooks.
 * Bomb mechanics are intentionally NOT implemented yet — see _onPlayerStep() for expansion.
 */
(function (root) {
  const BombSweep = (root.BombSweep = root.BombSweep || {});

  class Game {
    constructor() {
      this.canvas = document.getElementById("game-canvas");
      this.canvasWrap = document.getElementById("canvas-wrap");

      const gridCfg = BombSweep.Config.GRID;
      this.sound = new BombSweep.SoundManager();
      this.grid = new BombSweep.Grid(gridCfg.cols, gridCfg.rows);
      this.powerUps = new BombSweep.PowerUpManager();
      this.bombs = new BombSweep.BombManager();
      this.player = new BombSweep.Player(
        Math.floor(gridCfg.cols / 2) - 1,
        Math.floor(gridCfg.rows / 2)
      );
      this.renderer = new BombSweep.SceneRenderer(this.canvas);
      this.hud = new BombSweep.HudController();

      this.input = new BombSweep.InputManager({
        onMove: (dx, dy, dir, isFreshTap) => this._handleMove(dx, dy, dir, isFreshTap),
        onStart: () => this.startGame(),
        onDeploy: () => this.deployLevel(),
        onPause: () => this.togglePause(),
        onToggleMusic: () => this.toggleMusic(),
        onRestart: () => this.restartGame(),
        onNextLevel: () => this.nextLevel(),
        onMenu: () => this.returnToMenu(),
      });

      this.state = BombSweep.GameState.MENU;
      this.levelIndex = 0;
      this.score = 0;
      this.levelStartScore = 0;
      this.elapsedSeconds = 0;
      this.timeRemaining = BombSweep.Config.LEVELS[0].timeLimit || 45;
      this.level = 1;
      this.bombsRemaining = 0;
      this.bombsSecured = 0;
      this.totalBombs = 0;
      this.basePointsTotal = 0;
      this.speedBonusTotal = 0;
      this.efficiencyBonusAwarded = 0;
      this.clearBonusAwarded = 0;
      this.pendingGameOver = false;
      this.gameOverTimer = 0;
      this.gameOverCause = "detonation";
      this.pendingLevelComplete = false;
      this.levelCompleteTimer = 0;
      this.detonationSector = "";
      this.currentLevelName = BombSweep.Config.LEVELS[0].name;
      this.moveLimit = null;
      this.pushLimit = null;
      this.movesRemaining = null;
      this.pushesRemaining = null;
      this.progress = this._loadProgress();
      this.highScore = this.progress.bestOverall || 0;
      this._isNewBestThisRun = false;

      this._rafId = null;
      this._lastTimestamp = 0;
      this._totalTime = 0;
      this._resizeObserver = null;
    }

    init() {
      this.hud.bindActions({
        onStart: () => this.startGame(),
        onOpenLevelSelect: () => this.openLevelSelect(),
        onCloseLevelSelect: () => this.returnToMenu(),
        onSelectLevel: (idx) => this.selectLevel(idx),
        onTogglePause: () => this.togglePause(),
        onDeploy: () => this.deployLevel(),
        onRestart: () => this.restartGame(),
        onNextLevel: () => this.nextLevel(),
        onMenu: () => this.returnToMenu(),
        onToggleSound: () => {
          const muted = this.sound.toggleMute();
          this.hud.setMuted(muted);
        },
        onToggleMusic: () => this.toggleMusic(),
      });
      this.hud.setMuted(this.sound.isMuted());
      this.hud.setMusicMuted(this.sound.isMusicMuted());
      this.hud.setBestScore(this.highScore);

      this.input.attach();
      this._bindResize();
      this._resetRunState();
      this.hud.setScreen(this.state);
      this._syncHud();

      this._lastTimestamp = performance.now();
      this._loop(this._lastTimestamp);
    }

    openLevelSelect() {
      this.renderer.clearConfetti();
      this.sound.unlock();
      this.sound.playClick();
      this.state = BombSweep.GameState.LEVEL_SELECT;
      this.sound.setMusicActive(false);
      this.input.setMode(this.state);
      this.input.setMovementEnabled(false);
      this.hud.renderLevelSelect(BombSweep.Config.LEVELS, this.progress.levels || {});
      this.hud.setScreen(this.state);
    }

    selectLevel(index) {
      const levels = BombSweep.Config.LEVELS;
      const safeIdx = Math.max(0, Math.min(levels.length - 1, index));
      this.sound.unlock();
      this.sound.playClick();
      this.levelIndex = safeIdx;
      this.levelStartScore = 0;
      this._resetRunState(0);

      const levelCfg = levels[safeIdx];
      if (levelCfg.briefing && levelCfg.briefing.length > 0) {
        this.state = BombSweep.GameState.BRIEFING;
        this.sound.setMusicActive(false);
        this.input.setMode(this.state);
        this.input.setMovementEnabled(false);
        this.hud.showBriefing(levelCfg);
        this._syncHud();
        return;
      }

      this.state = BombSweep.GameState.PLAYING;
      this.input.setMode(this.state);
      this.input.setMovementEnabled(true);
      this.hud.setScreen(this.state);
      this._syncHud();
      this.sound.playStart();
      this.sound.setMusicActive(true, false);
    }

    togglePause() {
      if (this.pendingGameOver || this.pendingLevelComplete) return;
      if (this.state === BombSweep.GameState.PLAYING) {
        this.state = BombSweep.GameState.PAUSED;
        this.input.setMode(this.state);
        this.input.setMovementEnabled(false);
        this.sound.setMusicActive(false);
        this.sound.playPause(true);
        this.hud.setScreen(this.state);
      } else if (this.state === BombSweep.GameState.PAUSED) {
        this.state = BombSweep.GameState.PLAYING;
        this.input.setMode(this.state);
        this.input.setMovementEnabled(true);
        this.sound.playPause(false);
        this.sound.setMusicActive(true, this._isTenseMusic());
        this.hud.setScreen(this.state);
      }
    }

    toggleMusic() {
      const muted = this.sound.toggleMusic();
      this.hud.setMusicMuted(muted);
    }

    _isTenseMusic() {
      const urgent = this.bombs.getMostUrgentBomb();
      return Boolean((urgent && urgent.remaining <= 5.0) || (this.timeRemaining > 0 && this.timeRemaining <= 10));
    }

    _loadProgress() {
      try {
        const raw = window.localStorage && window.localStorage.getItem("bombSweepProgress");
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === "object") {
            return { bestOverall: Number(parsed.bestOverall) || 0, levels: parsed.levels || {} };
          }
        }
      } catch (_err) {
        // Ignore storage errors (e.g., restricted file:// contexts)
      }
      return { bestOverall: 0, levels: {} };
    }

    _saveProgress() {
      try {
        if (window.localStorage) {
          window.localStorage.setItem("bombSweepProgress", JSON.stringify(this.progress));
        }
      } catch (_err) {
        // Ignore storage errors
      }
    }

    _recordLevelWin(levelNum, levelPoints, totalPoints) {
      if (!this.progress.levels) this.progress.levels = {};
      const prev = this.progress.levels[levelNum] || { cleared: false, bestScore: 0 };
      this.progress.levels[levelNum] = {
        cleared: true,
        bestScore: Math.max(prev.bestScore || 0, Math.floor(levelPoints)),
      };
      if (totalPoints > this.highScore) {
        this.highScore = Math.floor(totalPoints);
        this.progress.bestOverall = this.highScore;
        this._isNewBestThisRun = true;
        this.hud.setBestScore(this.highScore);
      }
      this._saveProgress();
    }

    startGame() {
      if (this.state === BombSweep.GameState.PLAYING) return;

      this.renderer.clearConfetti();
      this.sound.unlock();
      this.levelIndex = 0;
      this.levelStartScore = 0;
      this._isNewBestThisRun = false;
      this._resetRunState(0);
      this.state = BombSweep.GameState.PLAYING;
      this.input.setMode(this.state);
      this.input.setMovementEnabled(true);
      this.hud.setScreen(this.state);
      this._syncHud();
      this.sound.playStart();
      this.sound.setMusicActive(true, false);
    }

    restartGame() {
      this.renderer.clearConfetti();
      this.sound.unlock();
      // Replay current level restoring score to start of this level (or 0 on Level 1)
      if (this.state === BombSweep.GameState.VICTORY) {
        this.levelIndex = 0;
        this.levelStartScore = 0;
        this._isNewBestThisRun = false;
        this._resetRunState(0);
      } else {
        this._resetRunState(this.levelIndex === 0 ? 0 : this.levelStartScore);
      }
      this.state = BombSweep.GameState.PLAYING;
      this.input.setMode(this.state);
      this.input.setMovementEnabled(true);
      this.hud.setScreen(this.state);
      this._syncHud();
      this.sound.playStart();
      this.sound.setMusicActive(true, false);
    }

    nextLevel() {
      this.sound.unlock();
      const levels = BombSweep.Config.LEVELS;
      if (this.levelIndex + 1 < levels.length) {
        this.levelIndex += 1;
        this.levelStartScore = this.score; // Carry over accumulated score!
        this._resetRunState(this.levelStartScore);
      } else {
        // On final level completion, restart campaign cleanly from Level 1
        this.levelIndex = 0;
        this.levelStartScore = 0;
        this._resetRunState(0);
      }

      const levelCfg = levels[this.levelIndex];
      if (levelCfg.briefing && levelCfg.briefing.length > 0) {
        // Pause timers and show clear sector instructions before play starts
        this.state = BombSweep.GameState.BRIEFING;
        this.sound.setMusicActive(false);
        this.input.setMode(this.state);
        this.input.setMovementEnabled(false);
        this.hud.showBriefing(levelCfg);
        this._syncHud();
        return;
      }

      this.state = BombSweep.GameState.PLAYING;
      this.input.setMode(this.state);
      this.input.setMovementEnabled(true);
      this.hud.setScreen(this.state);
      this._syncHud();
      this.sound.playStart();
      this.sound.setMusicActive(true, false);
    }

    deployLevel() {
      if (this.state !== BombSweep.GameState.BRIEFING) return;
      this.sound.unlock();
      this.state = BombSweep.GameState.PLAYING;
      this.input.setMode(this.state);
      this.input.setMovementEnabled(true);
      this.hud.setScreen(this.state);
      this._syncHud();
      this.sound.playStart();
      this.sound.setMusicActive(true, false);
    }

    returnToMenu() {
      if (this.state === BombSweep.GameState.MENU) return;

      this.renderer.clearConfetti();
      this.state = BombSweep.GameState.MENU;
      this.levelIndex = 0;
      this.levelStartScore = 0;
      this._isNewBestThisRun = false;
      this.input.setMode(this.state);
      this.input.setMovementEnabled(false);
      this.sound.setMusicActive(false);
      this._resetRunState(0);
      this.hud.setScreen(this.state);
      this._syncHud();
    }

    _triggerDetonationGameOver(bomb) {
      if (this.state !== BombSweep.GameState.PLAYING || this.pendingGameOver) return;

      this.pendingGameOver = true;
      this.gameOverCause = "detonation";
      this.gameOverTimer = BombSweep.Config.BOMB.gameOverDelay;
      this.detonationSector = this.grid.getSectorLabel(bomb.col, bomb.row);
      this.input.setMovementEnabled(false);
      this.sound.setMusicActive(false);
      this.hud.setStatus("DETONATION", "danger");
    }

    _triggerTimeoutGameOver() {
      if (this.state !== BombSweep.GameState.PLAYING || this.pendingGameOver || this.pendingLevelComplete) {
        return;
      }

      this.timeRemaining = 0;
      this.pendingGameOver = true;
      this.gameOverCause = "timeout";
      this.gameOverTimer = 0.25;
      this.detonationSector = "";
      this.input.setMovementEnabled(false);
      this.sound.setMusicActive(false);
      this.sound.playBump();
      this.hud.setStatus("TIME UP", "danger");
      this._syncHud();
    }

    _triggerResourceGameOver(cause) {
      if (this.state !== BombSweep.GameState.PLAYING || this.pendingGameOver || this.pendingLevelComplete) {
        return;
      }

      this.pendingGameOver = true;
      this.gameOverCause = cause;
      this.gameOverTimer = 0.35;
      this.detonationSector = "";
      this.input.setMovementEnabled(false);
      this.sound.setMusicActive(false);
      this.sound.playBump();
      this.hud.setStatus(cause === "pushes" ? "NO PUSHES" : "NO MOVES", "danger");
      this._syncHud();
    }

    _hasSecuringBomb() {
      return this.bombs.bombs.some((b) => b.securing);
    }

    _checkResourceExhaustion() {
      if (this.state !== BombSweep.GameState.PLAYING || this.pendingGameOver || this.pendingLevelComplete) {
        return;
      }
      // Allow a clutch final move/push to finish sliding a bomb onto a safe zone first
      if (this.bombsRemaining === 0 || this._hasSecuringBomb()) return;

      if (this.pushLimit !== null && this.pushesRemaining <= 0) {
        this._triggerResourceGameOver("pushes");
      } else if (this.moveLimit !== null && this.movesRemaining <= 0) {
        this._triggerResourceGameOver("moves");
      }
    }

    _triggerLevelComplete() {
      if (this.state !== BombSweep.GameState.PLAYING || this.pendingGameOver || this.pendingLevelComplete) {
        return;
      }

      this.pendingLevelComplete = true;
      this.levelCompleteTimer = BombSweep.Config.BOMB.levelCompleteDelay;

      const scoreCfg = BombSweep.Config.SCORE;
      const moveEff = this.moveLimit !== null ? Math.max(0, this.movesRemaining) * scoreCfg.moveBonus : 0;
      const pushEff = this.pushLimit !== null ? Math.max(0, this.pushesRemaining) * scoreCfg.pushBonus : 0;
      this.efficiencyBonusAwarded = moveEff + pushEff;
      this.clearBonusAwarded = scoreCfg.levelClearBonus;
      this.score += this.efficiencyBonusAwarded + this.clearBonusAwarded;
      this._recordLevelWin(this.level, this.score - this.levelStartScore, this.score);

      this.input.setMovementEnabled(false);
      this.sound.setMusicActive(false);
      this.sound.playAllSecured();
      this.hud.setStatus("ALL SECURED", "active");
      this._syncHud();
    }

    _resetRunState(startingScore = 0) {
      const levels = BombSweep.Config.LEVELS;
      const levelCfg = levels[this.levelIndex] || levels[0];
      const spawn = levelCfg.spawn || {
        col: Math.floor(this.grid.cols / 2) - 1,
        row: Math.floor(this.grid.rows / 2),
      };

      this.score = startingScore;
      this.elapsedSeconds = 0;
      this.timeRemaining = levelCfg.timeLimit || 45;
      this.moveLimit = typeof levelCfg.moveLimit === "number" ? levelCfg.moveLimit : null;
      this.pushLimit = typeof levelCfg.pushLimit === "number" ? levelCfg.pushLimit : null;
      this.movesRemaining = this.moveLimit;
      this.pushesRemaining = this.pushLimit;
      this.level = levelCfg.level;
      this.currentLevelName = levelCfg.name || `SECTOR ${String(levelCfg.level).padStart(2, "0")}`;
      this.bombsSecured = 0;
      this.basePointsTotal = 0;
      this.speedBonusTotal = 0;
      this.efficiencyBonusAwarded = 0;
      this.clearBonusAwarded = 0;
      this.pendingGameOver = false;
      this.gameOverTimer = 0;
      this.gameOverCause = "detonation";
      this.pendingLevelComplete = false;
      this.levelCompleteTimer = 0;
      this.detonationSector = "";

      this.grid.resetTiles(
        levelCfg.walls || [],
        levelCfg.crates || [],
        levelCfg.safeZones || [],
        levelCfg.switches || [],
        levelCfg.gates || [],
        levelCfg.movingBarriers || []
      );
      this.bombs.spawnFromLevel(levelCfg.bombs || [], this.grid);
      this.powerUps.spawnFromLevel(levelCfg.powerUps || [], this.grid);
      this.totalBombs = this.bombs.getActiveCount();
      this.bombsRemaining = this.totalBombs;

      this.player.reset(spawn.col, spawn.row);
      this.grid.markVisited(spawn.col, spawn.row);
    }

    _handleMove(dx, dy, dir, isFreshTap = false) {
      if (
        this.state !== BombSweep.GameState.PLAYING ||
        this.pendingGameOver ||
        this.pendingLevelComplete
      ) {
        return;
      }
      this.sound.unlock();

      // Strictly prevent actions once move or push resources reach zero
      if (this.moveLimit !== null && this.movesRemaining <= 0) {
        if (isFreshTap) this.sound.playBump();
        this._checkResourceExhaustion();
        return;
      }

      const targetCol = this.player.col + dx;
      const targetRow = this.player.row + dy;
      const isBombAhead = this.bombs.hasBombAt(targetCol, targetRow);
      if (isBombAhead && this.pushLimit !== null && this.pushesRemaining <= 0) {
        if (isFreshTap) this.sound.playBump();
        this._checkResourceExhaustion();
        return;
      }

      const result = this.player.tryMove(
        dx,
        dy,
        dir,
        this.grid,
        isFreshTap,
        this.bombs,
        this.powerUps.getSpeedFactor()
      );

      // Buffer fresh directional taps pressed mid-step for crisp cornering
      if (result.busy && isFreshTap) {
        this.input.queueMove({ dx, dy, dir });
        return;
      }

      if (result.moved) {
        if (this.moveLimit !== null) {
          this.movesRemaining = Math.max(0, this.movesRemaining - 1);
        }
        if (result.pushed && this.pushLimit !== null) {
          this.pushesRemaining = Math.max(0, this.pushesRemaining - 1);
        }

        if (result.pushed) {
          this.sound.playPush();
        } else {
          this.sound.playMove();
        }
        this._onPlayerStep(result.col, result.row);

        // Lock controls immediately if resources hit zero (unless a securing bomb finishes the level)
        this._checkResourceExhaustion();
      } else if (!result.busy && isFreshTap) {
        this.sound.playBump();
      }
    }

    /**
     * Expansion hook called whenever the player steps onto a new grid tile.
     * Future tile inspection, scoring, and bomb mechanics can plug in cleanly here.
     */
    _onPlayerStep(col, row) {
      this.grid.markVisited(col, row);

      // Collect power-ups placed on the grid
      const picked = this.powerUps.collectAt(col, row);
      if (picked) {
        this.sound.playPowerUp(picked.type);
        if (picked.type === "time") {
          this.timeRemaining += picked.bonusSeconds;
          this.bombs.addTimeToAll(picked.bombBonus);
          this.bombs.spawnStatusPopup(col, row, `+${picked.bonusSeconds}s TIME!`, picked.color, `+${picked.bombBonus}s BOMBS`);
        } else if (picked.type === "speed") {
          this.bombs.spawnStatusPopup(col, row, `SPEED BOOST!`, picked.color, `${picked.duration.toFixed(0)}s ACTIVE`);
        } else if (picked.type === "freeze") {
          this.bombs.spawnStatusPopup(col, row, `TIMERS FROZEN!`, picked.color, `${picked.duration.toFixed(0)}s CRYO`);
        }
      }

      // Activate environmental switches when stepped on by the player
      const swResult = this.grid.activateSwitchAt(
        col,
        row,
        this.player.getGridPosition(),
        this.bombs
      );
      if (swResult.triggered) {
        if (swResult.blocked) {
          this.sound.playBump();
          this.bombs.spawnStatusPopup(
            swResult.gateCol,
            swResult.gateRow,
            `GATE ${swResult.label} BLOCKED`,
            "#ff8066"
          );
        } else {
          this.sound.playSwitch();
          this.bombs.spawnStatusPopup(
            swResult.gateCol,
            swResult.gateRow,
            `GATE ${swResult.label} ${swResult.open ? "OPEN" : "SHUT"}`,
            swResult.open ? swResult.color : "#ffc461"
          );
        }
      }

      this._syncHud();
    }

    _syncHud() {
      const urgent = this.bombs.getMostUrgentBomb();
      const urgentBombInfo =
        urgent && (this.state === BombSweep.GameState.PLAYING || this.state === BombSweep.GameState.BRIEFING)
          ? {
              sector: this.grid.getSectorLabel(urgent.col, urgent.row),
              zoneLabel: urgent.zoneLabel || null,
              remaining: Math.max(0, urgent.remaining),
            }
          : null;

      this.hud.update({
        score: this.score,
        timeRemaining: this.timeRemaining,
        level: this.level,
        bombsRemaining: this.bombsRemaining,
        bombsSecured: this.bombsSecured,
        moveLimit: this.moveLimit,
        movesRemaining: this.movesRemaining,
        pushLimit: this.pushLimit,
        pushesRemaining: this.pushesRemaining,
        urgentBombInfo,
        activeEffects: this.powerUps.getActiveEffects(),
        sectorLabel:
          this.state === BombSweep.GameState.PLAYING
            ? this.grid.getSectorLabel(this.player.col, this.player.row)
            : "--",
      });
    }

    _bindResize() {
      const updateSize = () => {
        if (!this.canvasWrap) return;
        const rect = this.canvasWrap.getBoundingClientRect();
        this.renderer.resize(rect.width, rect.height);
        this.grid.computeLayout(this.renderer.width, this.renderer.height);
      };

      updateSize();

      if (typeof ResizeObserver === "function" && this.canvasWrap) {
        this._resizeObserver = new ResizeObserver(updateSize);
        this._resizeObserver.observe(this.canvasWrap);
      }
      window.addEventListener("resize", updateSize);
    }

    _loop(timestamp) {
      const rawDt = (timestamp - this._lastTimestamp) / 1000;
      this._lastTimestamp = timestamp;
      const dt = Math.min(0.05, Math.max(0, rawDt));
      this._totalTime += dt;

      if (this.state === BombSweep.GameState.PLAYING) {
        if (this.pendingGameOver) {
          this.gameOverTimer -= dt;
          if (this.gameOverTimer <= 0) {
            this.pendingGameOver = false;
            this.state = BombSweep.GameState.GAME_OVER;
            this.input.setMode(this.state);
            this.hud.showGameOver({
              score: this.score,
              bombsSecured: this.bombsSecured,
              totalBombs: this.totalBombs,
              timeRemaining: this.timeRemaining,
              sectorLabel: this.detonationSector,
              cause: this.gameOverCause,
            });
          }
        } else if (this.pendingLevelComplete) {
          this.levelCompleteTimer -= dt;
          if (this.levelCompleteTimer <= 0) {
            this.pendingLevelComplete = false;
            const hasNextLevel = this.levelIndex + 1 < BombSweep.Config.LEVELS.length;
            if (hasNextLevel) {
              this.state = BombSweep.GameState.LEVEL_COMPLETE;
              this.input.setMode(this.state);
              this.hud.showLevelComplete({
                levelName: this.currentLevelName,
                bombsSecured: this.bombsSecured,
                totalBombs: this.totalBombs,
                basePoints: this.basePointsTotal,
                speedBonus: this.speedBonusTotal,
                efficiencyBonus: this.efficiencyBonusAwarded,
                movesLeft: this.moveLimit !== null ? this.movesRemaining : null,
                pushesLeft: this.pushLimit !== null ? this.pushesRemaining : null,
                clearBonus: this.clearBonusAwarded,
                totalScore: this.score,
                elapsedSeconds: this.elapsedSeconds,
                hasNextLevel: true,
              });
            } else {
              // Dedicated celebratory Final Victory screen with canvas confetti!
              this.state = BombSweep.GameState.VICTORY;
              this.input.setMode(this.state);
              this.renderer.launchVictoryConfetti();
              this.hud.showVictory({
                totalScore: this.score,
                highScore: this.highScore,
                isNewBest: this._isNewBestThisRun,
                elapsedSeconds: this.elapsedSeconds,
                levels: BombSweep.Config.LEVELS,
                progress: this.progress.levels || {},
              });
            }
          }
        } else {
          const isFrozen = this.powerUps.isFrozen();
          this.elapsedSeconds += dt;
          if (!isFrozen) {
            this.timeRemaining = Math.max(0, this.timeRemaining - dt);
            if (this.timeRemaining <= 0 && !this._hasSecuringBomb()) {
              this._triggerTimeoutGameOver();
            }
          }
          this.sound.setMusicTense(!isFrozen && this._isTenseMusic());

          this.input.update(dt);

          // Chain the next move immediately once the player finishes a step
          if (!this.player.isMoving && !this.pendingGameOver) {
            const nextMove = this.input.consumeBufferedMove() || this.input.getActiveDirection();
            if (nextMove) {
              this._handleMove(nextMove.dx, nextMove.dy, nextMove.dir, false);
            }
          }

          this._syncHud();
        }
      }

      const isActivePlay =
        this.state === BombSweep.GameState.PLAYING &&
        !this.pendingGameOver &&
        !this.pendingLevelComplete;

      this.powerUps.update(dt, { tickEffects: isActivePlay });
      this.grid.update(dt, {
        animateBarriers: isActivePlay,
        playerPos: this.player.getGridPosition(),
        bombManager: this.bombs,
      });
      this.bombs.update(dt, this.grid, {
        tickTimers: isActivePlay && !this.powerUps.isFrozen(),
        playerPos: this.player.getGridPosition(),
        callbacks: {
          onBombTick: (isCritical) => {
            this.sound.playTick(isCritical);
          },
          onBombSecured: (_bomb, { basePoints, speedBonus, points, isFast }) => {
            this.bombsSecured += 1;
            this.basePointsTotal += basePoints;
            this.speedBonusTotal += speedBonus;
            this.score += points;
            this.bombsRemaining = this.bombs.getActiveCount();
            this.sound.playSecured(isFast);
            this._syncHud(); // Update Score & Secured HUD instantly

            if (this.bombsRemaining === 0 && !this.pendingGameOver) {
              this._triggerLevelComplete();
            } else {
              this._checkResourceExhaustion();
            }
          },
          onCrateDestroyed: () => {
            this.score += BombSweep.Config.SCORE.crateDestroyed;
            this.sound.playCrateBreak();
          },
          onPlayerBlastHit: () => {
            this.player.triggerHitFlash();
          },
          onScreenShake: (strength) => {
            this.renderer.addScreenShake(strength);
          },
          onBlastFlash: (intensity) => {
            this.renderer.addBlastFlash(intensity);
          },
          onBombDetonated: (bomb) => {
            this.bombsRemaining = this.bombs.getActiveCount();
            this.sound.playExplosion();
            this._syncHud();
            this._triggerDetonationGameOver(bomb);
          },
        },
      });
      this.player.update(dt);

      // Update live high-score badge during active play
      if (this.score > this.highScore) {
        this.highScore = Math.floor(this.score);
        this.hud.setBestScore(this.highScore);
      }

      this.renderer.render({
        grid: this.grid,
        bombs: this.bombs,
        powerUps: this.powerUps,
        player: this.player,
        time: this._totalTime,
        dt,
      });

      this._rafId = requestAnimationFrame((ts) => this._loop(ts));
    }
  }

  BombSweep.Game = Game;

  window.addEventListener("DOMContentLoaded", () => {
    const game = new Game();
    BombSweep.instance = game;
    game.init();
  });
})(window);
