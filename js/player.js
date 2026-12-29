/**
 * BOMB SWEEP — Player Entity & Renderer
 * Smooth grid-interpolated movement, facing rotation, wall-bump feedback, and step dust.
 */
(function (root) {
  const BombSweep = (root.BombSweep = root.BombSweep || {});

  const DIR_ANGLES = {
    right: 0,
    down: Math.PI / 2,
    left: Math.PI,
    up: -Math.PI / 2,
  };

  class Player {
    constructor(startCol, startRow) {
      this.col = startCol;
      this.row = startRow;
      this.renderCol = startCol;
      this.renderRow = startRow;

      this.fromCol = startCol;
      this.fromRow = startRow;
      this.isMoving = false;
      this.moveElapsed = 0;

      this.facing = "down";
      this.bumpDir = { dx: 0, dy: 0 };
      this.bumpElapsed = 0;
      this.isBumping = false;

      this.particles = [];
    }

    reset(col, row) {
      this.col = col;
      this.row = row;
      this.renderCol = col;
      this.renderRow = row;
      this.fromCol = col;
      this.fromRow = row;
      this.isMoving = false;
      this.moveElapsed = 0;
      this.facing = "down";
      this.isBumping = false;
      this.bumpElapsed = 0;
      this.particles.length = 0;
    }

    tryMove(dx, dy, dir, grid) {
      if (dir) this.facing = dir;

      // Ignore new step while still mid-tween beyond the early commit window
      if (this.isMoving && this.moveElapsed < BombSweep.Config.PLAYER.moveDuration * 0.55) {
        return false;
      }

      const targetCol = this.col + dx;
      const targetRow = this.row + dy;

      if (!grid.inBounds(targetCol, targetRow)) {
        this.bumpDir = { dx, dy };
        this.bumpElapsed = 0;
        this.isBumping = true;
        return false;
      }

      // Start smooth step from current visual coordinates to target grid cell
      this.fromCol = this.renderCol;
      this.fromRow = this.renderRow;
      this.col = targetCol;
      this.row = targetRow;
      this.moveElapsed = 0;
      this.isMoving = true;

      this._spawnStepDust(this.fromCol, this.fromRow, dx, dy);
      return true;
    }

    update(dt) {
      const cfg = BombSweep.Config.PLAYER;

      if (this.isMoving) {
        this.moveElapsed += dt;
        const t = Math.min(1, this.moveElapsed / cfg.moveDuration);
        const eased = 1 - Math.pow(1 - t, 3); // Cubic ease-out

        this.renderCol = this.fromCol + (this.col - this.fromCol) * eased;
        this.renderRow = this.fromRow + (this.row - this.fromRow) * eased;

        if (t >= 1) {
          this.renderCol = this.col;
          this.renderRow = this.row;
          this.isMoving = false;
        }
      }

      if (this.isBumping) {
        this.bumpElapsed += dt;
        if (this.bumpElapsed >= cfg.bumpDuration) {
          this.isBumping = false;
        }
      }

      // Update dust puffs
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.age += dt;
        if (p.age >= p.life) {
          this.particles.splice(i, 1);
          continue;
        }
        p.col += p.vx * dt;
        p.row += p.vy * dt;
      }
    }

    render(ctx, grid, time) {
      const { cellSize } = grid.metrics;
      const colors = BombSweep.Config.COLORS;

      // Render step dust behind player
      this._renderDust(ctx, grid, colors.dust);

      const center = grid.cellToWorldCenter(this.renderCol, this.renderRow);
      let x = center.x;
      let y = center.y;

      // Subtle bounce when stepping or breathing when idle
      const stepBob = this.isMoving
        ? Math.sin(Math.min(1, this.moveElapsed / BombSweep.Config.PLAYER.moveDuration) * Math.PI) *
          cellSize *
          0.09
        : Math.sin(time * 3.2) * cellSize * 0.02;

      // Wall bump nudge offset
      if (this.isBumping) {
        const progress = this.bumpElapsed / BombSweep.Config.PLAYER.bumpDuration;
        const nudge =
          Math.sin(progress * Math.PI) * cellSize * BombSweep.Config.PLAYER.bumpDistanceRatio;
        x += this.bumpDir.dx * nudge;
        y += this.bumpDir.dy * nudge;
      }

      const scale = cellSize * 0.34;
      const angle = DIR_ANGLES[this.facing] ?? Math.PI / 2;

      ctx.save();

      // Ground contact shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.38)";
      ctx.beginPath();
      ctx.ellipse(
        x,
        y + scale * 0.62,
        scale * (this.isMoving ? 0.8 : 0.9),
        scale * 0.38,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();

      // Soft directional sensor cone on floor in front of player
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      const coneGrad = ctx.createLinearGradient(scale * 0.2, 0, scale * 1.45, 0);
      coneGrad.addColorStop(0, "rgba(106, 209, 200, 0.16)");
      coneGrad.addColorStop(1, "rgba(106, 209, 200, 0)");
      ctx.fillStyle = coneGrad;
      ctx.beginPath();
      ctx.moveTo(scale * 0.25, 0);
      ctx.arc(scale * 0.25, 0, scale * 1.25, -0.45, 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Translate player body upward by bob offset and rotate to facing direction
      ctx.translate(x, y - stepBob);
      ctx.rotate(angle);

      // Shoulder armor pads
      ctx.fillStyle = colors.playerArmor;
      ctx.strokeStyle = "#171d1b";
      ctx.lineWidth = Math.max(1.5, scale * 0.08);
      this._drawRoundedCapsule(ctx, -scale * 0.38, -scale * 0.95, scale * 0.72, scale * 1.9, scale * 0.32);
      ctx.fill();
      ctx.stroke();

      // Small backpack / battery pack on the rear
      ctx.fillStyle = "#35433e";
      this._drawRoundedCapsule(ctx, -scale * 0.88, -scale * 0.56, scale * 0.48, scale * 1.12, scale * 0.18);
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
      this._drawRoundedCapsule(ctx, -scale * 0.44, -scale * 0.14, scale * 0.66, scale * 0.28, scale * 0.12);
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

      // Tiny radar antenna bobbing gently on top-left rear
      const tipX = -scale * 0.56;
      const tipY = -scale * 0.58 + Math.sin(time * 6) * scale * 0.04;
      ctx.strokeStyle = "#d0cbc0";
      ctx.lineWidth = Math.max(1.2, scale * 0.07);
      ctx.beginPath();
      ctx.moveTo(-scale * 0.28, -scale * 0.34);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();

      ctx.fillStyle = colors.amber;
      ctx.beginPath();
      ctx.arc(tipX, tipY, Math.max(2, scale * 0.14), 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    _spawnStepDust(col, row, dx, dy) {
      for (let i = 0; i < 4; i++) {
        const spread = (Math.random() - 0.5) * 0.45;
        this.particles.push({
          col: col - dx * 0.1 + (dy !== 0 ? spread * 0.6 : 0),
          row: row - dy * 0.1 + (dx !== 0 ? spread * 0.6 : 0),
          vx: -dx * (0.4 + Math.random() * 0.4) + (dy !== 0 ? spread : 0),
          vy: -dy * (0.4 + Math.random() * 0.4) + (dx !== 0 ? spread : 0),
          size: 0.06 + Math.random() * 0.05,
          age: 0,
          life: 0.26 + Math.random() * 0.12,
        });
      }
    }

    _renderDust(ctx, grid, color) {
      const { cellSize } = grid.metrics;
      ctx.save();
      for (const p of this.particles) {
        const pos = grid.cellToWorldCenter(p.col, p.row);
        const alpha = (1 - p.age / p.life) * 0.55;
        const radius = cellSize * p.size * (1 + (p.age / p.life) * 0.7);
        ctx.fillStyle = color;
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, radius, 0, Math.PI * 2);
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
