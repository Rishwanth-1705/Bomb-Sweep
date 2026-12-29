/**
 * BOMB SWEEP — Scene & Background Renderer
 * Draws the tactical drafting background, subtle ambient motion, grid, and player.
 */
(function (root) {
  const BombSweep = (root.BombSweep = root.BombSweep || {});

  class SceneRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.width = canvas.width;
      this.height = canvas.height;
      this.dpr = 1;

      this.motes = this._createAmbientMotes(26);
      this.confetti = [];
      this.shakeIntensity = 0;
      this.blastFlash = 0;
    }

    launchVictoryConfetti() {
      const palette = ["#ffd466", "#38d996", "#38bdf8", "#a78bfa", "#ff8c5a", "#f2ede2"];
      this.confetti = [];
      for (let i = 0; i < 85; i++) {
        this.confetti.push({
          x: Math.random() * this.width,
          y: -15 - Math.random() * this.height * 0.45,
          vx: (Math.random() - 0.5) * 90,
          vy: 75 + Math.random() * 145,
          w: 5 + Math.random() * 6,
          h: 3 + Math.random() * 4,
          rot: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 9,
          color: palette[i % palette.length],
        });
      }
    }

    clearConfetti() {
      this.confetti.length = 0;
    }

    addScreenShake(strength) {
      this.shakeIntensity = Math.min(14, Math.max(this.shakeIntensity, strength));
    }

    addBlastFlash(intensity = 0.65) {
      this.blastFlash = Math.min(0.85, Math.max(this.blastFlash, intensity));
    }

    resize(cssWidth, cssHeight) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.width = Math.max(1, Math.floor(cssWidth));
      this.height = Math.max(1, Math.floor(cssHeight));
      this.dpr = dpr;

      this.canvas.width = Math.floor(this.width * dpr);
      this.canvas.height = Math.floor(this.height * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    render({ grid, bombs, powerUps, player, time, dt }) {
      const ctx = this.ctx;
      this._updateMotes(dt);

      if (this.shakeIntensity > 0) {
        this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 26);
      }

      const frozen = Boolean(powerUps && powerUps.isFrozen());
      const speedBoosted = Boolean(powerUps && powerUps.isSpeedBoosted());

      this._drawBackground(ctx, time);

      ctx.save();
      if (this.shakeIntensity > 0.1) {
        const ox = (Math.random() - 0.5) * this.shakeIntensity * 2;
        const oy = (Math.random() - 0.5) * this.shakeIntensity * 2;
        ctx.translate(ox, oy);
      }

      grid.render(ctx, player.col, player.row, time);
      if (powerUps) {
        powerUps.render(ctx, grid, time);
      }
      if (bombs) {
        bombs.render(ctx, grid, time, { frozen });
      }
      player.render(ctx, grid, time, speedBoosted);

      ctx.restore();

      this._drawVignette(ctx);

      // Subtle frosted cryo border tint while bomb countdown freeze is active
      if (frozen) {
        const cryo = ctx.createRadialGradient(
          this.width * 0.5,
          this.height * 0.5,
          Math.min(this.width, this.height) * 0.32,
          this.width * 0.5,
          this.height * 0.5,
          Math.max(this.width, this.height) * 0.72
        );
        cryo.addColorStop(0, "rgba(125, 211, 252, 0)");
        cryo.addColorStop(1, "rgba(56, 189, 248, 0.24)");
        ctx.fillStyle = cryo;
        ctx.fillRect(0, 0, this.width, this.height);
      }

      // Full-screen hot detonation flash fading out rapidly
      if (this.blastFlash > 0.01) {
        this.blastFlash = Math.max(0, this.blastFlash - dt * 2.1);
        const flashGrad = ctx.createRadialGradient(
          this.width * 0.5,
          this.height * 0.5,
          0,
          this.width * 0.5,
          this.height * 0.5,
          Math.max(this.width, this.height) * 0.65
        );
        flashGrad.addColorStop(0, `rgba(255, 240, 195, ${(this.blastFlash * 0.85).toFixed(3)})`);
        flashGrad.addColorStop(1, `rgba(232, 85, 42, ${(this.blastFlash * 0.52).toFixed(3)})`);
        ctx.fillStyle = flashGrad;
        ctx.fillRect(0, 0, this.width, this.height);
      }

      // Celebratory gold/emerald confetti drifting gently during Final Victory screen
      if (this.confetti.length > 0) {
        ctx.save();
        for (const c of this.confetti) {
          c.x += c.vx * dt + Math.sin(time * 3 + c.rot) * 14 * dt;
          c.y += c.vy * dt;
          c.rot += c.vRot * dt;
          if (c.y > this.height + 16) {
            c.y = -14;
            c.x = Math.random() * this.width;
          }
          if (c.x < -16) c.x = this.width + 12;
          if (c.x > this.width + 16) c.x = -12;

          ctx.save();
          ctx.translate(c.x, c.y);
          ctx.rotate(c.rot);
          ctx.fillStyle = c.color;
          ctx.globalAlpha = 0.9;
          ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
          ctx.restore();
        }
        ctx.restore();
      }
    }

    _drawBackground(ctx, time) {
      const { width: w, height: h } = this;
      const colors = BombSweep.Config.COLORS;

      // Base tactical radial gradient
      const bgGrad = ctx.createRadialGradient(
        w * 0.5,
        h * 0.48,
        Math.min(w, h) * 0.08,
        w * 0.5,
        h * 0.5,
        Math.max(w, h) * 0.72
      );
      bgGrad.addColorStop(0, "#212c28");
      bgGrad.addColorStop(0.55, colors.bgMid);
      bgGrad.addColorStop(1, colors.bgDeep);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      // Subtle drafting grid lines across the background
      const step = 36;
      ctx.save();
      ctx.strokeStyle = colors.bgGridLine;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = (w / 2) % step; x < w; x += step) {
        const px = Math.floor(x) + 0.5;
        ctx.moveTo(px, 0);
        ctx.lineTo(px, h);
      }
      for (let y = (h / 2) % step; y < h; y += step) {
        const py = Math.floor(y) + 0.5;
        ctx.moveTo(0, py);
        ctx.lineTo(w, py);
      }
      ctx.stroke();

      // Faint crosshairs on larger intersections
      ctx.strokeStyle = "rgba(242, 169, 59, 0.1)";
      const majorStep = step * 4;
      for (let x = (w / 2) % majorStep; x < w; x += majorStep) {
        for (let y = (h / 2) % majorStep; y < h; y += majorStep) {
          ctx.beginPath();
          ctx.moveTo(x - 5, y);
          ctx.lineTo(x + 5, y);
          ctx.moveTo(x, y - 5);
          ctx.lineTo(x, y + 5);
          ctx.stroke();
        }
      }

      // Slow ambient vertical scanline sweep
      const sweepPeriod = 7.5;
      const sweepY = ((time % sweepPeriod) / sweepPeriod) * (h + 140) - 70;
      const sweepGrad = ctx.createLinearGradient(0, sweepY - 55, 0, sweepY + 12);
      sweepGrad.addColorStop(0, "rgba(104, 163, 124, 0)");
      sweepGrad.addColorStop(0.85, "rgba(104, 163, 124, 0.055)");
      sweepGrad.addColorStop(1, "rgba(242, 169, 59, 0.09)");
      ctx.fillStyle = sweepGrad;
      ctx.fillRect(0, sweepY - 55, w, 67);

      // Subtle floating dust motes
      for (const m of this.motes) {
        ctx.fillStyle = m.warm ? "rgba(242, 169, 59, 0.22)" : "rgba(216, 224, 218, 0.16)";
        ctx.beginPath();
        ctx.arc(m.x * w, m.y * h, m.r, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }

    _drawVignette(ctx) {
      const { width: w, height: h } = this;
      const vig = ctx.createRadialGradient(
        w * 0.5,
        h * 0.5,
        Math.min(w, h) * 0.34,
        w * 0.5,
        h * 0.5,
        Math.max(w, h) * 0.72
      );
      vig.addColorStop(0, "rgba(0, 0, 0, 0)");
      vig.addColorStop(1, "rgba(7, 10, 9, 0.42)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    }

    _createAmbientMotes(count) {
      const list = [];
      for (let i = 0; i < count; i++) {
        list.push({
          x: Math.random(),
          y: Math.random(),
          r: 0.9 + Math.random() * 1.4,
          vx: (Math.random() - 0.5) * 0.012,
          vy: -0.008 - Math.random() * 0.014,
          warm: i % 5 === 0,
        });
      }
      return list;
    }

    _updateMotes(dt) {
      for (const m of this.motes) {
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        if (m.y < -0.02) {
          m.y = 1.02;
          m.x = Math.random();
        }
        if (m.x < -0.02) m.x = 1.02;
        if (m.x > 1.02) m.x = -0.02;
      }
    }
  }

  BombSweep.SceneRenderer = SceneRenderer;
})(window);
