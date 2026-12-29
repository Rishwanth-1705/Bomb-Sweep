/**
 * BOMB SWEEP — Player Entity & Renderer
 * Grid-based positioning, smooth eased movement, smooth facing turns, wall collision
 * detection with squash/impact feedback, alternating footstep stride, and dust/spark particles.
 */
(function (root) {
  const BombSweep = (root.BombSweep = root.BombSweep || {});

  const DIR_ANGLES = {
    right: 0,
    down: Math.PI / 2,
    left: Math.PI,
    up: -Math.PI / 2,
  };

  function shortestAngleDelta(from, to) {
    let diff = (to - from + Math.PI) % (Math.PI * 2);
    if (diff < 0) diff += Math.PI * 2;
    return diff - Math.PI;
  }

  class Player {
    constructor(startCol, startRow) {
      this.col = startCol;
      this.row = startRow;
      this.renderCol = startCol;
      this.renderRow = startRow;

      this.fromCol = startCol;
      this.fromRow = startRow;
      this.isMoving = false;
      this.isPushing = false;
      this.moveElapsed = 0;
      this.currentMoveDuration = BombSweep.Config.PLAYER.moveDuration;

      this.facing = "down";
      this.renderAngle = DIR_ANGLES.down;
      this.stepSide = 1; // Alternates -1 / +1 each step for stride animation

      this.bumpDir = { dx: 0, dy: 0 };
      this.bumpElapsed = 0;
      this.isBumping = false;
      this.bumpCooldown = 0;
      this.hitFlashTimer = 0;

      this.particles = [];
    }

    triggerHitFlash() {
      this.hitFlashTimer = BombSweep.Config.PLAYER.hitFlashDuration;
    }

    getGridPosition() {
      return { col: this.col, row: this.row };
    }

    reset(col, row) {
      this.col = col;
      this.row = row;
      this.renderCol = col;
      this.renderRow = row;
      this.fromCol = col;
      this.fromRow = row;
      this.isMoving = false;
      this.isPushing = false;
      this.moveElapsed = 0;
      this.currentMoveDuration = BombSweep.Config.PLAYER.moveDuration;
      this.facing = "down";
      this.renderAngle = DIR_ANGLES.down;
      this.stepSide = 1;
      this.isBumping = false;
      this.bumpElapsed = 0;
      this.bumpCooldown = 0;
      this.hitFlashTimer = 0;
      this.particles.length = 0;
    }

    /**
     * Attempts to move one grid cell in direction (dx, dy).
     * Returns { moved, busy, reason, col, row }.
     */
    tryMove(dx, dy, dir, grid, isFreshTap = false, bombManager = null, speedFactor = 1.0) {
      const cfg = BombSweep.Config.PLAYER;
      if (dir) this.facing = dir;

      if (this.isMoving) {
        return { moved: false, pushed: false, busy: true, reason: "moving", col: this.col, row: this.row };
      }

      const targetCol = this.col + dx;
      const targetRow = this.row + dy;
      const check = grid.checkMove(targetCol, targetRow, bombManager);
      const effectivePushDuration = Math.max(0.06, cfg.pushDuration * speedFactor);
      const effectiveMoveDuration = Math.max(0.05, cfg.moveDuration * speedFactor);

      // Handle bomb collision as a push attempt in the player's facing direction
      if (!check.allowed && check.reason === "bomb" && bombManager) {
        const pushResult = bombManager.tryPush(
          targetCol,
          targetRow,
          dx,
          dy,
          grid,
          effectivePushDuration,
          isFreshTap
        );

        if (pushResult.pushed) {
          this.fromCol = this.renderCol;
          this.fromRow = this.renderRow;
          this.col = targetCol;
          this.row = targetRow;
          this.moveElapsed = 0;
          this.currentMoveDuration = effectivePushDuration;
          this.isMoving = true;
          this.isPushing = true;
          this.stepSide *= -1;
          this.bumpCooldown = 0;

          this._spawnStepDust(this.fromCol, this.fromRow, dx, dy, 6);
          return {
            moved: true,
            pushed: true,
            busy: false,
            reason: null,
            col: this.col,
            row: this.row,
            bombDestCol: pushResult.destCol,
            bombDestRow: pushResult.destRow,
          };
        }

        // Push blocked by wall/crate/boundary/another bomb — play sturdy resistance feedback
        if (isFreshTap || this.bumpCooldown <= 0) {
          this.bumpDir = { dx, dy };
          this.bumpElapsed = 0;
          this.isBumping = true;
          this.bumpCooldown = 0.28;
          this._spawnCollisionSparks(this.col, this.row, dx, dy);
        }
        return {
          moved: false,
          pushed: false,
          busy: false,
          reason: pushResult.reason,
          col: targetCol,
          row: targetRow,
        };
      }

      if (!check.allowed) {
        // Trigger bump & sparks immediately on fresh tap, or gently pulse while held
        if (isFreshTap || this.bumpCooldown <= 0) {
          this.bumpDir = { dx, dy };
          this.bumpElapsed = 0;
          this.isBumping = true;
          this.bumpCooldown = 0.28;
          this._spawnCollisionSparks(this.col, this.row, dx, dy);
          grid.triggerCollisionFlash(this.col, this.row, dx, dy, check.reason);
        }
        return {
          moved: false,
          pushed: false,
          busy: false,
          reason: check.reason,
          col: targetCol,
          row: targetRow,
        };
      }

      // Valid normal step: commit integer grid position immediately and interpolate smoothly
      this.fromCol = this.renderCol;
      this.fromRow = this.renderRow;
      this.col = targetCol;
      this.row = targetRow;
      this.moveElapsed = 0;
      this.currentMoveDuration = effectiveMoveDuration;
      this.isMoving = true;
      this.isPushing = false;
      this.stepSide *= -1;
      this.bumpCooldown = 0;

      this._spawnStepDust(this.fromCol, this.fromRow, dx, dy, 4);
      return {
        moved: true,
        pushed: false,
        busy: false,
        reason: null,
        col: this.col,
        row: this.row,
      };
    }

    /**
     * Advances animations and particles. Returns true on the exact frame a step completes.
     */
    update(dt) {
      const cfg = BombSweep.Config.PLAYER;
      let stepCompleted = false;

      // Smooth facing rotation toward target direction
      const targetAngle = DIR_ANGLES[this.facing] ?? DIR_ANGLES.down;
      const delta = shortestAngleDelta(this.renderAngle, targetAngle);
      const blend = 1 - Math.exp(-cfg.turnSpeed * dt);
      this.renderAngle += delta * blend;

      if (this.bumpCooldown > 0) {
        this.bumpCooldown = Math.max(0, this.bumpCooldown - dt);
      }
      if (this.hitFlashTimer > 0) {
        this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
      }

      if (this.isMoving) {
        this.moveElapsed += dt;
        const t = Math.min(1, this.moveElapsed / this.currentMoveDuration);
        // Smooth cubic ease-out for snappy yet silky grid stepping
        const eased = 1 - Math.pow(1 - t, 3);

        this.renderCol = this.fromCol + (this.col - this.fromCol) * eased;
        this.renderRow = this.fromRow + (this.row - this.fromRow) * eased;

        if (t >= 1) {
          this.renderCol = this.col;
          this.renderRow = this.row;
          this.isMoving = false;
          this.isPushing = false;
          stepCompleted = true;
        }
      }

      if (this.isBumping) {
        this.bumpElapsed += dt;
        if (this.bumpElapsed >= cfg.bumpDuration) {
          this.isBumping = false;
        }
      }

      // Update dust and collision spark particles
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.age += dt;
        if (p.age >= p.life) {
          this.particles.splice(i, 1);
          continue;
        }
        p.col += p.vx * dt;
        p.row += p.vy * dt;
        p.vx *= 0.92;
        p.vy *= 0.92;
      }

      return stepCompleted;
    }

    render(ctx, grid, time, isSpeedBoosted = false) {
      const { cellSize } = grid.metrics;
      const cfg = BombSweep.Config.PLAYER;
      const colors = BombSweep.Config.COLORS;

      // Render dust puffs behind player
      this._renderParticles(ctx, grid, "dust", colors.dust);

      const center = grid.cellToWorldCenter(this.renderCol, this.renderRow);
      let x = center.x;
      let y = center.y;

      const moveT = this.isMoving ? Math.min(1, this.moveElapsed / this.currentMoveDuration) : 0;
      const stepArc = this.isMoving ? Math.sin(moveT * Math.PI) : 0;

      // Vertical hop while walking (lower braced stance while pushing a heavy bomb)
      const stepBob = this.isMoving
        ? stepArc * cellSize * (this.isPushing ? 0.045 : 0.11)
        : Math.sin(time * 3.2) * cellSize * 0.022;

      // Squash & stretch along movement direction for lively game feel
      let scaleX = 1;
      let scaleY = 1;
      if (this.isMoving) {
        scaleX = 1 + stepArc * (this.isPushing ? 0.12 : 0.09);
        scaleY = 1 - stepArc * (this.isPushing ? 0.08 : 0.06);
      }

      // Wall collision nudge & brief impact compression
      if (this.isBumping) {
        const progress = Math.min(1, this.bumpElapsed / cfg.bumpDuration);
        const wave = Math.sin(progress * Math.PI);
        const nudge = wave * cellSize * cfg.bumpDistanceRatio;
        x += this.bumpDir.dx * nudge;
        y += this.bumpDir.dy * nudge;
        scaleX = 1 - wave * 0.14;
        scaleY = 1 + wave * 0.12;
      }

      const scale = cellSize * 0.34;
      const strideOffset = this.isMoving ? stepArc * this.stepSide * scale * 0.34 : 0;

      ctx.save();

      // Ground contact shadow (shrinks slightly at peak of hop)
      const shadowScale = 1 - stepArc * 0.18;
      ctx.fillStyle = "rgba(0, 0, 0, 0.38)";
      ctx.beginPath();
      ctx.ellipse(
        x,
        y + scale * 0.64,
        scale * 0.9 * shadowScale,
        scale * 0.38 * shadowScale,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();

      // Electric cyan speed-boost aura while temporary speed power-up is active
      if (isSpeedBoosted) {
        const sp = 0.5 + 0.5 * Math.sin(time * 16);
        ctx.save();
        ctx.strokeStyle = "#38bdf8";
        ctx.globalAlpha = 0.45 + sp * 0.4;
        ctx.lineWidth = 2.2;
        ctx.shadowColor = "rgba(56, 189, 248, 0.7)";
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(x, y, cellSize * (0.36 + sp * 0.05), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Soft directional sensor cone on floor in front of player
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(this.renderAngle);
      const coneGrad = ctx.createLinearGradient(scale * 0.2, 0, scale * 1.48, 0);
      coneGrad.addColorStop(0, "rgba(106, 209, 200, 0.17)");
      coneGrad.addColorStop(1, "rgba(106, 209, 200, 0)");
      ctx.fillStyle = coneGrad;
      ctx.beginPath();
      ctx.moveTo(scale * 0.25, 0);
      ctx.arc(scale * 0.25, 0, scale * 1.28, -0.45, 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Apply hop bob, facing rotation, and squash/stretch
      ctx.translate(x, y - stepBob);
      ctx.rotate(this.renderAngle);
      ctx.scale(scaleX, scaleY);

      // Alternating stride boots peeking out beneath shoulder armor while moving
      ctx.fillStyle = "#222b28";
      ctx.strokeStyle = "#121715";
      ctx.lineWidth = Math.max(1.2, scale * 0.06);
      this._drawRoundedCapsule(
        ctx,
        -scale * 0.2 + strideOffset,
        -scale * 0.78,
        scale * 0.52,
        scale * 0.36,
        scale * 0.14
      );
      ctx.fill();
      ctx.stroke();

      this._drawRoundedCapsule(
        ctx,
        -scale * 0.2 - strideOffset,
        scale * 0.42,
        scale * 0.52,
        scale * 0.36,
        scale * 0.14
      );
      ctx.fill();
      ctx.stroke();

      // Extended gloved bracing arms when actively pushing a bomb
      if (this.isPushing) {
        const reach = scale * (0.65 + stepArc * 0.45);
        ctx.fillStyle = colors.playerTrim;
        ctx.strokeStyle = "#171d1b";
        ctx.lineWidth = Math.max(1.2, scale * 0.07);
        this._drawRoundedCapsule(ctx, scale * 0.25, -scale * 0.72, reach * 0.65, scale * 0.34, scale * 0.12);
        ctx.fill();
        ctx.stroke();

        this._drawRoundedCapsule(ctx, scale * 0.25, scale * 0.38, reach * 0.65, scale * 0.34, scale * 0.12);
        ctx.fill();
        ctx.stroke();
      }

      // Shoulder armor pads (subtle opposing sway on stride)
      const sway = this.isMoving ? strideOffset * 0.18 : 0;
      ctx.fillStyle = colors.playerArmor;
      ctx.strokeStyle = "#171d1b";
      ctx.lineWidth = Math.max(1.5, scale * 0.08);
      this._drawRoundedCapsule(
        ctx,
        -scale * 0.38 + sway * 0.4,
        -scale * 0.95,
        scale * 0.72,
        scale * 1.9,
        scale * 0.32
      );
      ctx.fill();
      ctx.stroke();

      // Backpack / battery pack on rear
      ctx.fillStyle = "#35433e";
      this._drawRoundedCapsule(
        ctx,
        -scale * 0.88,
        -scale * 0.56,
        scale * 0.48,
        scale * 1.12,
        scale * 0.18
      );
      ctx.fill();
      ctx.stroke();

      // Amber trim stripe on backpack
      ctx.fillStyle = colors.playerTrim;
      ctx.fillRect(-scale * 0.76, -scale * 0.36, scale * 0.16, scale * 0.72);

      // Helmet main shell
      ctx.fillStyle = colors.playerSuit;
      ctx.beginPath();
      ctx.arc(0, 0, scale * 0.74, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Helmet center ridge accent
      ctx.fillStyle = colors.playerTrim;
      this._drawRoundedCapsule(
        ctx,
        -scale * 0.44,
        -scale * 0.14,
        scale * 0.66,
        scale * 0.28,
        scale * 0.12
      );
      ctx.fill();

      // Visor recess
      ctx.fillStyle = "#182422";
      ctx.beginPath();
      ctx.arc(scale * 0.22, 0, scale * 0.46, -0.95, 0.95);
      ctx.closePath();
      ctx.fill();

      // Glowing visor lens
      ctx.fillStyle = colors.playerVisor;
      ctx.shadowColor = colors.playerVisorGlow;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(scale * 0.28, 0, scale * 0.34, -0.82, 0.82);
      ctx.lineTo(scale * 0.36, 0);
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;

      // Tiny radar antenna gently bobbing on top-left rear
      const tipX = -scale * 0.56 - (this.isMoving ? stepArc * scale * 0.08 : 0);
      const tipY = -scale * 0.58 + Math.sin(time * 6) * scale * 0.04;
      ctx.strokeStyle = "#d0cbc0";
      ctx.lineWidth = Math.max(1.2, scale * 0.07);
      ctx.beginPath();
      ctx.moveTo(-scale * 0.28, -scale * 0.34);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();

      ctx.fillStyle = this.isBumping ? colors.collisionFlash : colors.amber;
      ctx.beginPath();
      ctx.arc(tipX, tipY, Math.max(2, scale * 0.14), 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      // Render crisp impact sparks above player on wall collisions
      this._renderParticles(ctx, grid, "spark", colors.collisionFlash);

      // Brief visual hit flicker when caught inside a bomb blast wave
      if (this.hitFlashTimer > 0) {
        const flashPulse = Math.sin(this.hitFlashTimer * 36) > 0;
        const alpha = Math.min(1, this.hitFlashTimer / BombSweep.Config.PLAYER.hitFlashDuration);
        ctx.save();
        ctx.strokeStyle = flashPulse ? "#ffe0a3" : colors.bombDanger;
        ctx.lineWidth = 3;
        ctx.globalAlpha = alpha * 0.85;
        ctx.beginPath();
        ctx.arc(x, y - stepBob, scale * 1.15, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    _spawnStepDust(col, row, dx, dy, count = 4) {
      for (let i = 0; i < count; i++) {
        const spread = (Math.random() - 0.5) * 0.48;
        this.particles.push({
          kind: "dust",
          col: col - dx * 0.1 + (dy !== 0 ? spread * 0.6 : 0),
          row: row - dy * 0.1 + (dx !== 0 ? spread * 0.6 : 0),
          vx: -dx * (0.45 + Math.random() * 0.45) + (dy !== 0 ? spread : 0),
          vy: -dy * (0.45 + Math.random() * 0.45) + (dx !== 0 ? spread : 0),
          size: 0.06 + Math.random() * 0.05,
          age: 0,
          life: 0.26 + Math.random() * 0.14,
        });
      }
    }

    _spawnCollisionSparks(col, row, dx, dy) {
      for (let i = 0; i < 5; i++) {
        const spread = (Math.random() - 0.5) * 0.7;
        this.particles.push({
          kind: "spark",
          col: col + dx * 0.46 + (dy !== 0 ? spread * 0.25 : 0),
          row: row + dy * 0.46 + (dx !== 0 ? spread * 0.25 : 0),
          vx: -dx * (0.65 + Math.random() * 0.6) + (dy !== 0 ? spread * 1.4 : 0),
          vy: -dy * (0.65 + Math.random() * 0.6) + (dx !== 0 ? spread * 1.4 : 0),
          size: 0.045 + Math.random() * 0.03,
          age: 0,
          life: 0.18 + Math.random() * 0.09,
        });
      }
    }

    _renderParticles(ctx, grid, kind, color) {
      const { cellSize } = grid.metrics;
      ctx.save();
      for (const p of this.particles) {
        if (p.kind !== kind) continue;
        const pos = grid.cellToWorldCenter(p.col, p.row);
        const progress = p.age / p.life;
        const alpha = (1 - progress) * (kind === "spark" ? 0.92 : 0.55);
        const radius =
          kind === "spark"
            ? cellSize * p.size * (1 - progress * 0.45)
            : cellSize * p.size * (1 + progress * 0.75);

        ctx.fillStyle = color;
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, Math.max(1, radius), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawRoundedCapsule(ctx, x, y, w, h, r) {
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

  BombSweep.Player = Player;
})(window);
