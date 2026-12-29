/**
 * BOMB SWEEP — Timer Bomb & Environment Interaction Manager
 * Manages bomb sprites, countdown timers, accelerating blinking warnings, radial/numeric
 * countdown indicators, four-direction pushing with smooth sliding and obstacle collision,
 * chain reactions, explosions, debris, and scorch interactions.
 */
(function (root) {
  const BombSweep = (root.BombSweep = root.BombSweep || {});

  const CARDINALS = [
    { dx: 0, dy: -1 },
    { dx: 1, dy: 0 },
    { dx: 0, dy: 1 },
    { dx: -1, dy: 0 },
  ];

  class BombManager {
    constructor() {
      this.bombs = [];
      this.explosions = [];
      this.particles = [];
      this.popups = [];
      this.securedIds = new Set();
      this._nextId = 1;
    }

    reset() {
      this.bombs = [];
      this.explosions = [];
      this.particles = [];
      this.popups = [];
      this.securedIds.clear();
      this._nextId = 1;
    }

    isBombSecured(bombId) {
      return this.securedIds.has(bombId);
    }

    spawnFromLevel(bombConfigs = [], grid) {
      this.reset();
      const cfg = BombSweep.Config.BOMB;

      for (const item of bombConfigs) {
        if (!grid.inBounds(item.col, item.row)) continue;
        if (grid.isWall(item.col, item.row) || grid.isCrate(item.col, item.row)) continue;
        if (this.hasBombAt(item.col, item.row)) continue;

        const duration = Math.max(0.5, item.timer ?? cfg.defaultTimer);
        this.bombs.push({
          id: this._nextId++,
          col: item.col,
          row: item.row,
          renderCol: item.col,
          renderRow: item.row,
          fromCol: item.col,
          fromRow: item.row,
          isMoving: false,
          moveElapsed: 0,
          moveDuration: BombSweep.Config.PLAYER.pushDuration,
          moveDir: { dx: 0, dy: 0 },
          isBumping: false,
          bumpElapsed: 0,
          bumpDir: { dx: 0, dy: 0 },
          rollPhase: 0,
          duration,
          remaining: duration,
          lastTickSecond: Math.ceil(duration),
          blastRadius: item.radius ?? cfg.defaultRadius,
          chainTriggered: false,
          securing: false, // True while sliding onto a safe zone (countdown frozen for clutch saves)
          secured: false,  // Permanently true once disarmed on a safe zone (never explodes)
          zoneId: item.zoneId || null,
          zoneColor: item.color || null,
          zoneLabel: item.label || null,
          pulsePhase: Math.random() * Math.PI * 2,
          movable: true,
        });
      }
    }

    getBombAt(col, row) {
      return this.bombs.find((b) => b.col === col && b.row === row) || null;
    }

    hasBombAt(col, row) {
      return this.bombs.some((b) => b.col === col && b.row === row);
    }

    addTimeToAll(seconds) {
      if (seconds <= 0) return;
      for (const bomb of this.bombs) {
        if (bomb.secured || bomb.securing) continue;
        bomb.remaining += seconds;
        bomb.duration = Math.max(bomb.duration, bomb.remaining);
        bomb.lastTickSecond = Math.ceil(bomb.remaining);
        bomb.chainTriggered = false;
      }
    }

    getActiveCount() {
      return this.bombs.length;
    }

    /**
     * Returns the unsecured bomb with the shortest remaining countdown timer.
     */
    getMostUrgentBomb() {
      let urgent = null;
      for (const b of this.bombs) {
        if (b.secured || b.securing) continue;
        if (!urgent || b.remaining < urgent.remaining) {
          urgent = b;
        }
      }
      return urgent;
    }

    /**
     * Checks whether the given bomb can be pushed one tile in direction (dx, dy).
     * Rejects moving bombs, outer boundaries, walls, crates, and other bombs.
     */
    canPush(bomb, dx, dy, grid) {
      if (!bomb || !bomb.movable) {
        return { allowed: false, reason: "immovable", destCol: bomb ? bomb.col : -1, destRow: bomb ? bomb.row : -1 };
      }
      if (bomb.isMoving) {
        return { allowed: false, reason: "moving", destCol: bomb.col, destRow: bomb.row };
      }

      const destCol = bomb.col + dx;
      const destRow = bomb.row + dy;

      if (!grid.inBounds(destCol, destRow)) {
        return { allowed: false, reason: "boundary", destCol, destRow };
      }
      if (grid.isWall(destCol, destRow)) {
        return { allowed: false, reason: "wall", destCol, destRow };
      }
      if (grid.isCrate(destCol, destRow)) {
        return { allowed: false, reason: "crate", destCol, destRow };
      }
      if (grid.isGateClosed && grid.isGateClosed(destCol, destRow)) {
        return { allowed: false, reason: "gate", destCol, destRow };
      }
      if (grid.hasMovingBarrierAt && grid.hasMovingBarrierAt(destCol, destRow)) {
        return { allowed: false, reason: "barrier", destCol, destRow };
      }
      if (this.hasBombAt(destCol, destRow)) {
        return { allowed: false, reason: "bomb", destCol, destRow };
      }
      // Enforce color-coded safe zone matching when a bomb specifies a target zoneId
      if (
        bomb.zoneId &&
        grid.isSafeZone(destCol, destRow) &&
        grid.isMatchingSafeZone &&
        !grid.isMatchingSafeZone(destCol, destRow, bomb.zoneId)
      ) {
        return { allowed: false, reason: "wrong_zone", destCol, destRow };
      }

      return { allowed: true, reason: null, destCol, destRow };
    }

    /**
     * Attempts to push the bomb at (col, row) by one grid cell in direction (dx, dy).
     * Commits integer destination coordinates immediately and animates smooth sliding.
     */
    tryPush(col, row, dx, dy, grid, duration = BombSweep.Config.PLAYER.pushDuration, isFreshTap = false) {
      const bomb = this.getBombAt(col, row);
      if (!bomb) {
        return { pushed: false, reason: "missing", destCol: col, destRow: row };
      }

      const check = this.canPush(bomb, dx, dy, grid);
      if (!check.allowed) {
        if (check.reason !== "moving" && (isFreshTap || !bomb.isBumping)) {
          bomb.isBumping = true;
          bomb.bumpElapsed = 0;
          bomb.bumpDir = { dx, dy };
          grid.triggerCollisionFlash(bomb.col, bomb.row, dx, dy, check.reason);
          this._spawnWallSparks(bomb.col + dx * 0.44, bomb.row + dy * 0.44, -dx, -dy);
          if (check.reason === "wrong_zone" && bomb.zoneLabel) {
            this._spawnPopup(bomb.col, bomb.row, `ZONE ${bomb.zoneLabel} ONLY!`, bomb.zoneColor || "#ff8066");
          }
        }
        return { pushed: false, reason: check.reason, destCol: check.destCol, destRow: check.destRow };
      }

      bomb.fromCol = bomb.renderCol;
      bomb.fromRow = bomb.renderRow;
      bomb.col = check.destCol;
      bomb.row = check.destRow;
      bomb.moveElapsed = 0;
      bomb.moveDuration = Math.max(0.05, duration);
      bomb.moveDir = { dx, dy };
      bomb.isMoving = true;
      bomb.isBumping = false;

      // Immediately lock countdown if pushed onto a MATCHING safe zone before reaching zero
      const safeMatch = grid.isMatchingSafeZone
        ? grid.isMatchingSafeZone(bomb.col, bomb.row, bomb.zoneId)
        : grid.isSafeZone(bomb.col, bomb.row);
      if (safeMatch && bomb.remaining > 0) {
        bomb.securing = true;
        bomb.chainTriggered = false;
      }

      this._spawnPushSkidDust(bomb.fromCol, bomb.fromRow, dx, dy);
      return {
        pushed: true,
        securing: bomb.securing,
        reason: null,
        destCol: bomb.col,
        destRow: bomb.row,
      };
    }

    /**
     * Computes exact tiles affected by a bomb's cardinal blast cross, respecting
     * outer boundaries, solid walls, and destructible crates.
     */
    computeBlastCells(bomb, grid) {
      const cells = [{ col: bomb.col, row: bomb.row, isCenter: true, dx: 0, dy: 0, isEnd: false }];
      const blockedWalls = [];
      const hitCrates = [];

      for (const { dx, dy } of CARDINALS) {
        for (let dist = 1; dist <= bomb.blastRadius; dist++) {
          const col = bomb.col + dx * dist;
          const row = bomb.row + dy * dist;

          if (!grid.inBounds(col, row)) break;

          if (grid.isWall(col, row)) {
            blockedWalls.push({ col, row, dx, dy });
            break; // Solid walls stop the blast wave completely
          }

          if (grid.isGateClosed && grid.isGateClosed(col, row)) {
            break; // Closed armored blast gates shield what's behind them
          }

          if (grid.hasMovingBarrierAt && grid.hasMovingBarrierAt(col, row)) {
            break; // Moving patrol barriers also block blast waves
          }

          if (grid.isCrate(col, row)) {
            hitCrates.push({ col, row });
            cells.push({ col, row, isCenter: false, dx, dy, isEnd: true });
            break; // Destructible crates absorb the blast arm and shatter
          }

          cells.push({
            col,
            row,
            isCenter: false,
            dx,
            dy,
            isEnd: dist === bomb.blastRadius,
          });
        }
      }

      return { cells, blockedWalls, hitCrates };
    }

    /**
     * Advances timers, handles detonations, chain reactions, and explosion VFX.
     * Passing tickTimers=false keeps bombs visibly blinking on the title screen.
     */
    update(dt, grid, { tickTimers = true, playerPos = null, callbacks = {} } = {}) {
      const cfg = BombSweep.Config.BOMB;
      const bumpDur = cfg.bumpDuration;
      const toSecure = [];

      // Advance smooth bomb sliding and blocked-push rattle animations
      for (const bomb of this.bombs) {
        if (bomb.isMoving) {
          bomb.moveElapsed += dt;
          const t = Math.min(1, bomb.moveElapsed / bomb.moveDuration);
          const eased = 1 - Math.pow(1 - t, 3); // Matches player cubic ease-out in lockstep

          bomb.renderCol = bomb.fromCol + (bomb.col - bomb.fromCol) * eased;
          bomb.renderRow = bomb.fromRow + (bomb.row - bomb.fromRow) * eased;
          bomb.rollPhase = Math.sin(t * Math.PI);

          if (t >= 1) {
            bomb.renderCol = bomb.col;
            bomb.renderRow = bomb.row;
            bomb.isMoving = false;
            bomb.rollPhase = 0;

            if (bomb.securing || (grid.isSafeZone(bomb.col, bomb.row) && bomb.remaining > 0)) {
              toSecure.push(bomb);
            }
          }
        }

        if (bomb.isBumping) {
          bomb.bumpElapsed += dt;
          if (bomb.bumpElapsed >= bumpDur) {
            bomb.isBumping = false;
          }
        }
      }

      // Resolve bombs that finished arriving on safe zones
      for (const bomb of toSecure) {
        const idx = this.bombs.indexOf(bomb);
        if (idx === -1) continue;
        this._secureBomb(bomb, idx, grid, callbacks);
      }

      if (tickTimers) {
        const toDetonate = [];

        for (const bomb of this.bombs) {
          if (bomb.securing) continue; // Frozen mid-slide into a safe zone

          bomb.remaining -= dt;

          // Subtle audible warning tick each second when countdown enters warning/critical phase
          const currentSec = Math.ceil(bomb.remaining);
          if (
            currentSec < bomb.lastTickSecond &&
            currentSec > 0 &&
            bomb.remaining <= cfg.warnThreshold
          ) {
            bomb.lastTickSecond = currentSec;
            if (callbacks.onBombTick) {
              callbacks.onBombTick(bomb.remaining <= cfg.criticalThreshold);
            }
          }

          if (bomb.remaining <= 0) {
            toDetonate.push(bomb);
          }
        }

        for (const bomb of toDetonate) {
          // Guard in case already removed or secured
          const idx = this.bombs.indexOf(bomb);
          if (idx === -1) continue;
          this._detonate(bomb, idx, grid, playerPos, callbacks);
        }
      }

      // Update active explosions
      for (let i = this.explosions.length - 1; i >= 0; i--) {
        const exp = this.explosions[i];
        exp.age += dt;
        if (exp.age >= exp.duration) {
          this.explosions.splice(i, 1);
        }
      }

      // Update smoke, ember, and crate debris particles (capped for consistent 60fps)
      if (this.particles.length > 220) {
        this.particles.splice(0, this.particles.length - 220);
      }

      // Emit subtle rising ambient fuse sparks on live armed bombs
      if (tickTimers && this.particles.length < 180) {
        for (const bomb of this.bombs) {
          if (bomb.secured || bomb.securing) continue;
          const isCrit = bomb.remaining <= cfg.criticalThreshold || bomb.chainTriggered;
          const isWarn = bomb.remaining <= cfg.warnThreshold;
          const chance = isCrit ? 0.55 : isWarn ? 0.25 : 0.08;
          if (Math.random() < chance) {
            this.particles.push({
              kind: "ember",
              col: bomb.renderCol + 0.19 + (Math.random() - 0.5) * 0.06,
              row: bomb.renderRow - 0.34 + (Math.random() - 0.5) * 0.05,
              vx: (Math.random() - 0.5) * 0.35,
              vy: -0.45 - Math.random() * 0.45,
              size: isCrit ? 0.042 : 0.03,
              age: 0,
              life: 0.28 + Math.random() * 0.16,
              drag: 0.96,
              rot: 0,
              vRot: 0,
            });
          }
        }
      }

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.age += dt;
        if (p.age >= p.life) {
          this.particles.splice(i, 1);
          continue;
        }
        p.col += p.vx * dt;
        p.row += p.vy * dt;
        p.vx *= p.drag;
        p.vy *= p.drag;
        p.rot += p.vRot * dt;
      }

      // Update floating score/status popups
      for (let i = this.popups.length - 1; i >= 0; i--) {
        const pop = this.popups[i];
        pop.age += dt;
        if (pop.age >= pop.life) {
          this.popups.splice(i, 1);
        }
      }
    }

    _secureBomb(bomb, index, grid, callbacks) {
      if (bomb.secured || this.securedIds.has(bomb.id)) return;
      const scoreCfg = BombSweep.Config.SCORE;

      bomb.secured = true;
      bomb.securing = true;
      this.securedIds.add(bomb.id);
      this.bombs.splice(index, 1);

      const remainingSafe = Math.max(0, bomb.remaining);
      const timeRatio = bomb.duration > 0 ? Math.min(1, remainingSafe / bomb.duration) : 0;
      const basePoints = scoreCfg.bombSecured;
      const speedBonus = Math.round(remainingSafe * scoreCfg.speedBonusPerSecond);
      const totalPoints = basePoints + speedBonus;
      const isFast = timeRatio >= scoreCfg.fastSaveRatio;

      grid.triggerSafeZonePulse(bomb.col, bomb.row);
      this._spawnSecuredParticles(bomb.col, bomb.row);
      this._spawnPopup(
        bomb.col,
        bomb.row,
        isFast ? `FAST +${totalPoints}!` : `SECURED +${totalPoints}`,
        isFast ? "#ffd466" : "#6dffbf",
        speedBonus > 0 ? `+${speedBonus} SPEED` : ""
      );

      if (callbacks.onBombSecured) {
        callbacks.onBombSecured(bomb, {
          basePoints,
          speedBonus,
          points: totalPoints,
          isFast,
          remaining: remainingSafe,
        });
      }
    }

    _detonate(bomb, index, grid, playerPos, callbacks) {
      // Absolute safety guarantee: a bomb being secured or resting on a safe zone NEVER explodes.
      if (
        bomb.secured ||
        bomb.securing ||
        this.securedIds.has(bomb.id) ||
        grid.isSafeZone(bomb.col, bomb.row)
      ) {
        this._secureBomb(bomb, index, grid, callbacks);
        return;
      }

      const cfg = BombSweep.Config.BOMB;
      this.bombs.splice(index, 1);

      const { cells, blockedWalls, hitCrates } = this.computeBlastCells(bomb, grid);

      // Register visual explosion cross
      this.explosions.push({
        originCol: bomb.col,
        originRow: bomb.row,
        cells,
        age: 0,
        duration: cfg.explosionDuration,
      });

      // Environment interaction 1: scorch floor tiles
      for (const cell of cells) {
        grid.scorchTile(cell.col, cell.row, cell.isCenter ? cfg.scorchPerBlast : cfg.scorchPerBlast * 0.65);
      }

      // Environment interaction 2: flash solid walls that blocked the blast
      for (const wall of blockedWalls) {
        grid.triggerWallHeatFlash(wall.col, wall.row);
        this._spawnWallSparks(wall.col - wall.dx * 0.45, wall.row - wall.dy * 0.45, -wall.dx, -wall.dy);
      }

      // Environment interaction 3: shatter destructible crates
      let cratesBroken = 0;
      for (const crate of hitCrates) {
        if (grid.destroyCrate(crate.col, crate.row)) {
          cratesBroken++;
          this._spawnCrateDebris(crate.col, crate.row);
          this._spawnPopup(crate.col, crate.row, `+${BombSweep.Config.SCORE.crateDestroyed}`, "#ffd17c");
          if (callbacks.onCrateDestroyed) {
            callbacks.onCrateDestroyed(crate.col, crate.row);
          }
        }
      }

      // Environment interaction 4: chain-trigger other unsecured bombs inside blast cells
      for (const cell of cells) {
        const other = this.getBombAt(cell.col, cell.row);
        if (
          other &&
          !other.securing &&
          !other.secured &&
          !this.securedIds.has(other.id) &&
          !grid.isSafeZone(other.col, other.row) &&
          other.remaining > cfg.chainTriggerDelay
        ) {
          other.remaining = cfg.chainTriggerDelay;
          other.chainTriggered = true;
        }
      }

      // Spawn blast smoke and fiery ember particles
      this._spawnExplosionParticles(cells, bomb.col, bomb.row);

      // Notify if player is standing inside any blast cell
      if (playerPos && cells.some((c) => c.col === playerPos.col && c.row === playerPos.row)) {
        if (callbacks.onPlayerBlastHit) {
          callbacks.onPlayerBlastHit(playerPos.col, playerPos.row);
        }
      }

      if (callbacks.onScreenShake) {
        callbacks.onScreenShake(cratesBroken > 0 ? 11.5 : 9.5);
      }

      if (callbacks.onBlastFlash) {
        callbacks.onBlastFlash(0.68);
      }

      if (callbacks.onBombDetonated) {
        callbacks.onBombDetonated(bomb, cells);
      }
    }

    render(ctx, grid, time, { frozen = false } = {}) {
      // 1. Floor danger preview beneath warning bombs
      if (!frozen) {
        this._renderDangerPreviews(ctx, grid, time);
      }

      // 2. Armed timer bombs (highlight the most urgent bomb with priority reticle)
      const urgent = this.getMostUrgentBomb();
      if (grid.setUrgentZoneId) {
        grid.setUrgentZoneId(urgent && urgent.zoneId ? urgent.zoneId : null);
      }
      for (const bomb of this.bombs) {
        this._renderBomb(ctx, grid, bomb, time, urgent && bomb.id === urgent.id, frozen);
      }

      // 3. Active explosion blast waves
      for (const exp of this.explosions) {
        this._renderExplosion(ctx, grid, exp);
      }

      // 4. Flying debris, embers, smoke, and floating feedback popups
      this._renderParticles(ctx, grid);
      this._renderPopups(ctx, grid);
    }

    _renderDangerPreviews(ctx, grid, time) {
      const cfg = BombSweep.Config.BOMB;
      const { cellSize, originX, originY } = grid.metrics;
      const gap = BombSweep.Config.GRID.tileGap;
      const size = cellSize - gap;

      ctx.save();
      // Never show danger preview for a bomb being safely contained
      for (const bomb of this.bombs) {
        if (bomb.securing) continue;
        if (bomb.remaining > cfg.warnThreshold && !bomb.chainTriggered) continue;

        const isCritical = bomb.remaining <= cfg.criticalThreshold || bomb.chainTriggered;
        const speed = isCritical ? 14 : 6.5;
        const pulse = 0.5 + 0.5 * Math.sin(time * speed + bomb.pulsePhase);
        const alpha = (isCritical ? 0.12 + pulse * 0.14 : 0.06 + pulse * 0.08);
        const { cells } = this.computeBlastCells(bomb, grid);

        for (const cell of cells) {
          if (cell.isCenter) continue;
          const x = originX + cell.col * cellSize + gap / 2;
          const y = originY + cell.row * cellSize + gap / 2;

          ctx.fillStyle = isCritical
            ? `rgba(255, 79, 58, ${alpha.toFixed(3)})`
            : `rgba(242, 169, 59, ${alpha.toFixed(3)})`;
          this._roundRect(ctx, x + 2, y + 2, size - 4, size - 4, 4);
          ctx.fill();

          if (isCritical) {
            ctx.strokeStyle = `rgba(255, 79, 58, ${(0.18 + pulse * 0.25).toFixed(3)})`;
            ctx.lineWidth = 1.25;
            ctx.stroke();
          }
        }
      }
      ctx.restore();
    }

    _renderBomb(ctx, grid, bomb, time, isUrgent = false, isFrozen = false) {
      const cfg = BombSweep.Config.BOMB;
      const colors = BombSweep.Config.COLORS;
      const { cellSize } = grid.metrics;
      const center = grid.cellToWorldCenter(bomb.renderCol, bomb.renderRow);
      const ratio = Math.max(0, Math.min(1, bomb.remaining / bomb.duration));

      const isCritical = !isFrozen && (bomb.remaining <= cfg.criticalThreshold || bomb.chainTriggered);
      const isWarning = !isFrozen && bomb.remaining <= cfg.warnThreshold;

      // Accelerate blink frequency smoothly as countdown drops
      const blinkFreq = isCritical ? 18 : isWarning ? 9 : 3.2;
      const blinkWave = 0.5 + 0.5 * Math.sin(time * blinkFreq + bomb.pulsePhase);
      const isBlinkOn = blinkWave > 0.45;

      // Subtle scale throb before detonation
      const throbStrength = isCritical ? 0.1 : isWarning ? 0.045 : 0.015;
      const scaleMult = 1 + blinkWave * throbStrength;

      const r = cellSize * 0.31 * scaleMult;
      let x = center.x;
      let y = center.y + cellSize * 0.03;

      // Subtle tremble jitter when countdown hits critical danger window
      if (isCritical && !bomb.securing) {
        x += Math.sin(time * 58 + bomb.id) * 1.4;
        y += Math.cos(time * 64 + bomb.id) * 1.2;
      }

      // Subtle rattle nudge toward blocking obstacle when a push is rejected
      if (bomb.isBumping) {
        const bp = Math.min(1, bomb.bumpElapsed / cfg.bumpDuration);
        const nudge = Math.sin(bp * Math.PI) * cellSize * cfg.bumpDistanceRatio;
        x += bomb.bumpDir.dx * nudge;
        y += bomb.bumpDir.dy * nudge;
      }

      // Subtle squash/lean wobble while sliding across a grid cell
      const slideStretchX = bomb.isMoving
        ? 1 + bomb.rollPhase * (bomb.moveDir.dx !== 0 ? 0.07 : -0.05)
        : 1;
      const slideStretchY = bomb.isMoving
        ? 1 + bomb.rollPhase * (bomb.moveDir.dy !== 0 ? 0.07 : -0.05)
        : 1;
      const slideLift = bomb.isMoving ? bomb.rollPhase * cellSize * 0.03 : 0;

      ctx.save();

      // Ground contact shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.42)";
      ctx.beginPath();
      ctx.ellipse(x, y + r * 0.72, r * 0.96, r * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();

      // Apply slight lift and squash/stretch during push slide
      ctx.translate(x, y - slideLift);
      ctx.scale(slideStretchX, slideStretchY);
      ctx.translate(-x, -y);

      // Urgent pulsing outer glow ring on floor
      if (isWarning || isCritical) {
        const ringColor = isCritical ? "255, 79, 58" : "242, 169, 59";
        ctx.strokeStyle = `rgba(${ringColor}, ${(0.28 + blinkWave * 0.5).toFixed(3)})`;
        ctx.lineWidth = isCritical ? 2.5 : 1.75;
        ctx.beginPath();
        ctx.arc(x, y, cellSize * (0.4 + blinkWave * 0.05), 0, Math.PI * 2);
        ctx.stroke();
      }

      // Circular radial countdown track
      const trackR = cellSize * 0.4;
      ctx.strokeStyle = "rgba(15, 20, 18, 0.75)";
      ctx.lineWidth = Math.max(3, cellSize * 0.07);
      ctx.beginPath();
      ctx.arc(x, y, trackR, 0, Math.PI * 2);
      ctx.stroke();

      // Radial countdown progress arc shrinking clockwise (ice-blue when frozen)
      const arcColor = isFrozen
        ? "#7dd3fc"
        : isCritical
        ? colors.bombDanger
        : isWarning
        ? colors.amber
        : colors.olive;
      ctx.strokeStyle = arcColor;
      ctx.lineWidth = Math.max(2.5, cellSize * 0.055);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(x, y, trackR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
      ctx.stroke();

      // Top metallic fuse cap
      ctx.fillStyle = "#566168";
      ctx.strokeStyle = "#15191b";
      ctx.lineWidth = 1.4;
      this._roundRect(ctx, x - r * 0.34, y - r * 1.15, r * 0.68, r * 0.38, 3);
      ctx.fill();
      ctx.stroke();

      // Fuse cord & animated burning spark
      ctx.strokeStyle = "#c9b38c";
      ctx.lineWidth = Math.max(1.8, cellSize * 0.036);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x + r * 0.08, y - r * 1.12);
      ctx.quadraticCurveTo(x + r * 0.46, y - r * 1.42, x + r * 0.62, y - r * 1.16);
      ctx.stroke();

      const sparkX = x + r * 0.62;
      const sparkY = y - r * 1.16;
      const sparkR = Math.max(2.4, cellSize * (0.05 + blinkWave * 0.03));
      ctx.fillStyle = isCritical ? "#fff2a6" : "#ffbe4f";
      ctx.shadowColor = isCritical ? "#ff4f3a" : "#f2a93b";
      ctx.shadowBlur = isCritical ? 12 : 7;
      ctx.beginPath();
      ctx.arc(sparkX, sparkY, sparkR, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      // Cast-iron bomb sphere body
      const bodyGrad = ctx.createRadialGradient(x - r * 0.32, y - r * 0.34, r * 0.1, x, y, r);
      bodyGrad.addColorStop(0, isCritical && isBlinkOn ? "#6e3832" : colors.bombHighlight);
      bodyGrad.addColorStop(0.55, isCritical && isBlinkOn ? "#4b2320" : colors.bombBody);
      bodyGrad.addColorStop(1, "#14171a");
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = isCritical && isBlinkOn ? colors.bombDanger : "#121517";
      ctx.lineWidth = Math.max(1.5, cellSize * 0.03);
      ctx.stroke();

      // Hazard collar stripe across lower casing
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, r - 1, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = isCritical && isBlinkOn ? colors.bombDanger : colors.bombBand;
      ctx.globalAlpha = isCritical ? 0.85 : 0.72;
      ctx.fillRect(x - r, y + r * 0.44, r * 2, r * 0.24);
      ctx.restore();

      // Top-left specular highlight
      ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
      ctx.beginPath();
      ctx.ellipse(x - r * 0.36, y - r * 0.42, r * 0.24, r * 0.13, -0.55, 0, Math.PI * 2);
      ctx.fill();

      // Blinking LED beacon dot near top-right of casing
      const ledColor = isCritical
        ? isBlinkOn ? "#ff4f3a" : "#5e1c16"
        : isWarning
        ? isBlinkOn ? "#ffc461" : "#6b4714"
        : isBlinkOn ? "#8be09e" : "#2d4c36";
      ctx.fillStyle = ledColor;
      ctx.beginPath();
      ctx.arc(x + r * 0.42, y - r * 0.46, Math.max(2, cellSize * 0.048), 0, Math.PI * 2);
      ctx.fill();

      // Crisp visible numeric countdown indicator right on the bomb face
      const displayText =
        bomb.remaining < 1 ? Math.max(0, bomb.remaining).toFixed(1) : String(Math.ceil(bomb.remaining));
      const fontSize = Math.max(10, Math.floor(cellSize * (bomb.remaining < 1 ? 0.22 : 0.27)));
      ctx.font = `700 ${fontSize}px "JetBrains Mono", Consolas, monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(10, 12, 14, 0.8)";
      ctx.fillText(displayText, x + 0.5, y + 1);
      ctx.fillStyle = isCritical && isBlinkOn ? "#ffd2cb" : isFrozen ? "#e0f7ff" : "#f7f3ea";
      ctx.fillText(displayText, x, y);

      // Subtle frosted cryo halo while bomb countdown freeze is active
      if (isFrozen) {
        ctx.save();
        ctx.strokeStyle = "#7dd3fc";
        ctx.globalAlpha = 0.65;
        ctx.lineWidth = 2;
        ctx.shadowColor = "rgba(125, 211, 252, 0.7)";
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(x, y, cellSize * 0.43, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Priority target reticle & sonar ring around the shortest-countdown bomb
      if (isUrgent && !bomb.securing) {
        const retR = cellSize * 0.47;
        const retPulse = 0.5 + 0.5 * Math.sin(time * 6.5);
        const retColor = isCritical ? "#ff4f3a" : bomb.zoneColor || "#ffd466";
        ctx.save();
        ctx.strokeStyle = retColor;
        ctx.globalAlpha = 0.48 + retPulse * 0.45;
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.lineDashOffset = -time * 24;
        ctx.beginPath();
        ctx.arc(x, y, retR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Expanding subtle warning sonar wave
        const waveT = (time * 1.15) % 1;
        ctx.globalAlpha = (1 - waveT) * (isCritical ? 0.55 : 0.3);
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(x, y, cellSize * (0.36 + waveT * 0.36), 0, Math.PI * 2);
        ctx.stroke();

        // Compact "NEXT" callout tag right above the priority bomb
        const tagY = center.y - cellSize * 0.49;
        const tagFont = Math.max(7, Math.min(9, Math.floor(cellSize * 0.145)));
        ctx.globalAlpha = 0.95;
        ctx.fillStyle = "rgba(12, 16, 15, 0.88)";
        this._roundRect(ctx, x - 16, tagY - 6, 32, 12, 3);
        ctx.fill();
        ctx.strokeStyle = retColor;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.font = `700 ${tagFont}px "JetBrains Mono", Consolas, monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = isCritical ? "#ff9e8e" : retColor;
        ctx.fillText("NEXT", x, tagY + 0.5);
        ctx.restore();
      }

      // Color-coded target zone badge (W / N / E) below bombs with required safe zones
      if (bomb.zoneLabel && bomb.zoneColor) {
        const badgeW = Math.max(15, Math.floor(cellSize * 0.28));
        const badgeH = Math.max(12, Math.floor(cellSize * 0.21));
        const bx = x - badgeW / 2;
        const by = y + cellSize * 0.27;
        ctx.save();
        ctx.fillStyle = bomb.zoneColor;
        ctx.strokeStyle = "#101615";
        ctx.lineWidth = 1.4;
        this._roundRect(ctx, bx, by, badgeW, badgeH, 3);
        ctx.fill();
        ctx.stroke();

        const bFont = Math.max(8, Math.min(11, Math.floor(cellSize * 0.175)));
        ctx.font = `700 ${bFont}px "JetBrains Mono", Consolas, monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#0f1514";
        ctx.fillText(bomb.zoneLabel, x, by + badgeH / 2 + 0.5);
        ctx.restore();
      }

      ctx.restore();
    }

    _renderExplosion(ctx, grid, exp) {
      const { cellSize } = grid.metrics;
      const t = Math.min(1, exp.age / exp.duration);
      const easeOut = 1 - Math.pow(1 - t, 3);
      const fade = 1 - Math.pow(t, 1.45);

      ctx.save();

      // Double expanding shockwave rings from detonation origin
      const origin = grid.cellToWorldCenter(exp.originCol, exp.originRow);
      ctx.strokeStyle = `rgba(255, 224, 150, ${(fade * 0.85).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.5, (1 - t) * 7.5);
      ctx.beginPath();
      ctx.arc(origin.x, origin.y, cellSize * (0.28 + easeOut * 1.9), 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 118, 66, ${(fade * 0.55).toFixed(3)})`;
      ctx.lineWidth = Math.max(1, (1 - t) * 4);
      ctx.beginPath();
      ctx.arc(origin.x, origin.y, cellSize * (0.18 + easeOut * 2.5), 0, Math.PI * 2);
      ctx.stroke();

      // Dramatic radial blast rays at detonation peak
      if (t < 0.55) {
        const rayAlpha = (1 - t / 0.55) * 0.72;
        ctx.strokeStyle = `rgba(255, 232, 165, ${rayAlpha.toFixed(3)})`;
        ctx.lineWidth = Math.max(1.5, (1 - t) * 3.5);
        ctx.lineCap = "round";
        const rayCount = 8;
        for (let i = 0; i < rayCount; i++) {
          const ang = (Math.PI * 2 * i) / rayCount + 0.35;
          const r0 = cellSize * (0.2 + easeOut * 0.35);
          const r1 = cellSize * (0.75 + easeOut * 1.15);
          ctx.beginPath();
          ctx.moveTo(origin.x + Math.cos(ang) * r0, origin.y + Math.sin(ang) * r0);
          ctx.lineTo(origin.x + Math.cos(ang) * r1, origin.y + Math.sin(ang) * r1);
          ctx.stroke();
        }
      }

      // Flame cells along each blast arm
      for (const cell of exp.cells) {
        const pos = grid.cellToWorldCenter(cell.col, cell.row);
        const half = cellSize * (0.48 - t * 0.14);

        // Outer orange-red fireball
        ctx.fillStyle = `rgba(232, 93, 52, ${(fade * 0.88).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, half * (cell.isCenter ? 1.18 : 0.96), 0, Math.PI * 2);
        ctx.fill();

        // Inner bright amber core
        ctx.fillStyle = `rgba(255, 203, 92, ${(fade * 0.92).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, half * (cell.isCenter ? 0.82 : 0.62), 0, Math.PI * 2);
        ctx.fill();

        // Hot white flash at start of detonation
        if (t < 0.45) {
          const coreAlpha = (1 - t / 0.45) * 0.95;
          ctx.fillStyle = `rgba(255, 249, 225, ${coreAlpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, half * (cell.isCenter ? 0.52 : 0.34), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
    }

    _spawnExplosionParticles(cells, originCol, originRow) {
      // Smoke clouds + glowing embers
      for (const cell of cells) {
        const count = cell.isCenter ? 8 : 3;
        for (let i = 0; i < count; i++) {
          const angle = Math.random() * Math.PI * 2;
          const speed = 0.7 + Math.random() * 1.9;
          const isSmoke = i % 2 === 0;
          this.particles.push({
            kind: isSmoke ? "smoke" : "ember",
            col: cell.col + (Math.random() - 0.5) * 0.3,
            row: cell.row + (Math.random() - 0.5) * 0.3,
            vx: Math.cos(angle) * speed * (isSmoke ? 0.55 : 1.1),
            vy: Math.sin(angle) * speed * (isSmoke ? 0.55 : 1.1),
            size: isSmoke ? 0.16 + Math.random() * 0.14 : 0.05 + Math.random() * 0.04,
            age: 0,
            life: isSmoke ? 0.55 + Math.random() * 0.32 : 0.35 + Math.random() * 0.25,
            drag: isSmoke ? 0.9 : 0.94,
            rot: 0,
            vRot: 0,
          });
        }
      }

      // Extra upward sparks from center
      for (let i = 0; i < 6; i++) {
        const angle = Math.random() * Math.PI * 2;
        this.particles.push({
          kind: "ember",
          col: originCol,
          row: originRow,
          vx: Math.cos(angle) * (1.8 + Math.random() * 2.2),
          vy: Math.sin(angle) * (1.8 + Math.random() * 2.2),
          size: 0.055,
          age: 0,
          life: 0.42 + Math.random() * 0.2,
          drag: 0.92,
          rot: 0,
          vRot: 0,
        });
      }
    }

    _spawnCrateDebris(col, row) {
      for (let i = 0; i < 10; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 1.2 + Math.random() * 2.4;
        this.particles.push({
          kind: "debris",
          col: col + (Math.random() - 0.5) * 0.25,
          row: row + (Math.random() - 0.5) * 0.25,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 0.075 + Math.random() * 0.05,
          age: 0,
          life: 0.45 + Math.random() * 0.28,
          drag: 0.9,
          rot: Math.random() * Math.PI,
          vRot: (Math.random() - 0.5) * 14,
        });
      }
    }

    _spawnPushSkidDust(col, row, dx, dy) {
      for (let i = 0; i < 6; i++) {
        const spread = (Math.random() - 0.5) * 0.52;
        this.particles.push({
          kind: "smoke",
          col: col - dx * 0.18 + (dy !== 0 ? spread : 0),
          row: row - dy * 0.18 + (dx !== 0 ? spread : 0),
          vx: -dx * (0.35 + Math.random() * 0.45) + (dy !== 0 ? spread * 0.6 : 0),
          vy: -dy * (0.35 + Math.random() * 0.45) + (dx !== 0 ? spread * 0.6 : 0),
          size: 0.075 + Math.random() * 0.05,
          age: 0,
          life: 0.28 + Math.random() * 0.14,
          drag: 0.9,
          rot: 0,
          vRot: 0,
        });
      }
    }

    _spawnSecuredParticles(col, row) {
      for (let i = 0; i < 16; i++) {
        const angle = (Math.PI * 2 * i) / 16 + (Math.random() - 0.5) * 0.25;
        const speed = 0.8 + Math.random() * 1.65;
        this.particles.push({
          kind: "secure",
          col,
          row,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 0.35,
          size: 0.055 + Math.random() * 0.035,
          age: 0,
          life: 0.45 + Math.random() * 0.26,
          drag: 0.92,
          rot: 0,
          vRot: 0,
        });
      }
    }

    spawnStatusPopup(col, row, text, color, subText = "") {
      this._spawnPopup(col, row, text, color, subText);
    }

    _spawnPopup(col, row, text, color, subText = "") {
      this.popups.push({
        col,
        row,
        text,
        subText,
        color,
        age: 0,
        life: 1.2,
      });
    }

    _spawnWallSparks(col, row, dx, dy) {
      for (let i = 0; i < 5; i++) {
        const spread = (Math.random() - 0.5) * 1.4;
        this.particles.push({
          kind: "ember",
          col,
          row,
          vx: dx * (1.0 + Math.random() * 1.3) + (dy !== 0 ? spread : 0),
          vy: dy * (1.0 + Math.random() * 1.3) + (dx !== 0 ? spread : 0),
          size: 0.045,
          age: 0,
          life: 0.24 + Math.random() * 0.14,
          drag: 0.9,
          rot: 0,
          vRot: 0,
        });
      }
    }

    _renderParticles(ctx, grid) {
      const { cellSize } = grid.metrics;
      ctx.save();

      for (const p of this.particles) {
        const pos = grid.cellToWorldCenter(p.col, p.row);
        const progress = p.age / p.life;
        const alpha = Math.max(0, 1 - progress);

        if (p.kind === "smoke") {
          const r = cellSize * p.size * (0.8 + progress * 1.15);
          ctx.fillStyle = "rgba(46, 44, 42, 0.55)";
          ctx.globalAlpha = alpha * 0.65;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.kind === "debris") {
          const s = cellSize * p.size;
          ctx.save();
          ctx.translate(pos.x, pos.y);
          ctx.rotate(p.rot);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = "#9c7041";
          ctx.strokeStyle = "#2b1c0e";
          ctx.lineWidth = 1;
          ctx.fillRect(-s, -s * 0.55, s * 2, s * 1.1);
          ctx.strokeRect(-s, -s * 0.55, s * 2, s * 1.1);
          ctx.restore();
        } else if (p.kind === "secure") {
          const r = Math.max(1.5, cellSize * p.size * (1 - progress * 0.35));
          ctx.fillStyle = progress < 0.35 ? "#e8fff4" : "#38d996";
          ctx.shadowColor = "rgba(56, 217, 150, 0.7)";
          ctx.shadowBlur = 8;
          ctx.globalAlpha = alpha;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
        } else {
          const r = Math.max(1.2, cellSize * p.size * (1 - progress * 0.45));
          ctx.fillStyle = progress < 0.4 ? "#ffe184" : "#ff6b3d";
          ctx.globalAlpha = alpha * 0.95;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
    }

    _renderPopups(ctx, grid) {
      if (this.popups.length === 0) return;

      const { cellSize } = grid.metrics;
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const fontSize = Math.max(11, Math.min(14, Math.floor(cellSize * 0.23)));
      ctx.font = `700 ${fontSize}px "JetBrains Mono", Consolas, monospace`;

      for (const pop of this.popups) {
        const pos = grid.cellToWorldCenter(pop.col, pop.row);
        const t = pop.age / pop.life;
        const alpha = t < 0.6 ? 1 : Math.max(0, 1 - (t - 0.6) / 0.4);
        const y = pos.y - cellSize * (0.35 + t * 0.78);

        ctx.globalAlpha = alpha;
        ctx.fillStyle = "rgba(10, 14, 12, 0.85)";
        ctx.fillText(pop.text, pos.x + 1, y + 1.5);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pos.x, y);

        if (pop.subText) {
          const subSize = Math.max(9, fontSize - 3);
          ctx.font = `700 ${subSize}px "JetBrains Mono", Consolas, monospace`;
          ctx.fillStyle = "rgba(10, 14, 12, 0.85)";
          ctx.fillText(pop.subText, pos.x + 1, y + fontSize + 1);
          ctx.fillStyle = "#b8ffe0";
          ctx.fillText(pop.subText, pos.x, y + fontSize);
          ctx.font = `700 ${fontSize}px "JetBrains Mono", Consolas, monospace`;
        }
      }
      ctx.restore();
    }

    _roundRect(ctx, x, y, w, h, r) {
      const radius = Math.min(r, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + radius, y);
      ctx.arcTo(x + w, y, x + w, y + h, radius);
      ctx.arcTo(x + w, y + h, x, y + h, radius);
      ctx.arcTo(x, y + h, x, y, radius);
      ctx.arcTo(x, y, x + w, y, radius);
      ctx.closePath();
    }
  }

  BombSweep.BombManager = BombManager;
})(window);
