/**
 * BOMB SWEEP — Power-Up Manager & Renderer
 * Supports Extra Time (+sector & bomb seconds), Temporary Speed Boost, and Bomb Countdown Freeze.
 * Renders glowing floating capsules, crisp vector icons, expanding collection rings, and bursts.
 */
(function (root) {
  const BombSweep = (root.BombSweep = root.BombSweep || {});

  const TYPE_META = {
    time: {
      label: "TIME",
      color: "#38d996",
      glow: "rgba(56, 217, 150, 0.55)",
      core: "#b8ffe0",
    },
    speed: {
      label: "SPEED",
      color: "#38bdf8",
      glow: "rgba(56, 189, 248, 0.55)",
      core: "#d6f3ff",
    },
    freeze: {
      label: "FREEZE",
      color: "#7dd3fc",
      glow: "rgba(125, 211, 252, 0.62)",
      core: "#eefaff",
    },
  };

  class PowerUpManager {
    constructor() {
      this.items = [];
      this.effects = [];
      this.particles = [];
      this.speedRemaining = 0;
      this.speedDuration = 6.0;
      this.freezeRemaining = 0;
      this.freezeDuration = 5.0;
      this._nextId = 1;
    }

    reset() {
      this.items = [];
      this.effects = [];
      this.particles = [];
      this.speedRemaining = 0;
      this.freezeRemaining = 0;
      this._nextId = 1;
    }

    spawnFromLevel(configs = [], grid) {
      this.reset();
      for (const cfg of configs) {
        if (!grid.inBounds(cfg.col, cfg.row)) continue;
        if (grid.isWall(cfg.col, cfg.row) || grid.isCrate(cfg.col, cfg.row)) continue;
        if (this.items.some((it) => it.col === cfg.col && it.row === cfg.row)) continue;

        const type = TYPE_META[cfg.type] ? cfg.type : "time";
        this.items.push({
          id: this._nextId++,
          col: cfg.col,
          row: cfg.row,
          type,
          bonusSeconds: cfg.bonusSeconds ?? 10,
          bombBonus: cfg.bombBonus ?? 5,
          duration: cfg.duration ?? (type === "freeze" ? 5.0 : 6.0),
          phase: Math.random() * Math.PI * 2,
        });
      }
    }

    isFrozen() {
      return this.freezeRemaining > 0;
    }

    isSpeedBoosted() {
      return this.speedRemaining > 0;
    }

    getSpeedFactor() {
      return this.speedRemaining > 0 ? 0.58 : 1.0;
    }

    getActiveEffects() {
      return {
        speedRemaining: this.speedRemaining,
        speedDuration: this.speedDuration,
        freezeRemaining: this.freezeRemaining,
        freezeDuration: this.freezeDuration,
      };
    }

    /**
     * Checks whether the player stepped onto a collectible power-up.
     * Applies timed buff state and spawns collection animations.
     */
    collectAt(col, row) {
      const idx = this.items.findIndex((it) => it.col === col && it.row === row);
      if (idx === -1) return null;

      const item = this.items.splice(idx, 1)[0];
      const meta = TYPE_META[item.type];

      if (item.type === "speed") {
        this.speedDuration = item.duration;
        this.speedRemaining = Math.max(this.speedRemaining, item.duration);
      } else if (item.type === "freeze") {
        this.freezeDuration = item.duration;
        this.freezeRemaining = Math.max(this.freezeRemaining, item.duration);
      }

      // Trigger attractive radial shockwave rings + sparkle burst
      this.effects.push({
        col: item.col,
        row: item.row,
        color: meta.color,
        core: meta.core,
        age: 0,
        duration: 0.65,
      });

      this._spawnCollectionBurst(item.col, item.row, meta.color, meta.core);

      return {
        type: item.type,
        col: item.col,
        row: item.row,
        color: meta.color,
        bonusSeconds: item.bonusSeconds,
        bombBonus: item.bombBonus,
        duration: item.duration,
      };
    }

    update(dt, { tickEffects = true } = {}) {
      if (tickEffects) {
        if (this.speedRemaining > 0) {
          this.speedRemaining = Math.max(0, this.speedRemaining - dt);
        }
        if (this.freezeRemaining > 0) {
          this.freezeRemaining = Math.max(0, this.freezeRemaining - dt);
        }
      }

      for (let i = this.effects.length - 1; i >= 0; i--) {
        const eff = this.effects[i];
        eff.age += dt;
        if (eff.age >= eff.duration) {
          this.effects.splice(i, 1);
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
        p.vx *= 0.92;
        p.vy *= 0.92;
      }
    }

    render(ctx, grid, time) {
      const { cellSize } = grid.metrics;

      // 1. Render glowing floating power-up pickups
      for (const item of this.items) {
        this._renderPickup(ctx, grid, item, cellSize, time);
      }

      // 2. Render collection shockwave rings
      ctx.save();
      for (const eff of this.effects) {
        const pos = grid.cellToWorldCenter(eff.col, eff.row);
        const t = Math.min(1, eff.age / eff.duration);
        const easeOut = 1 - Math.pow(1 - t, 3);
        const fade = 1 - t;

        // Inner bright expanding ring
        ctx.strokeStyle = eff.core;
        ctx.globalAlpha = fade * 0.95;
        ctx.lineWidth = Math.max(1.5, (1 - t) * 5.5);
        ctx.shadowColor = eff.color;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, cellSize * (0.18 + easeOut * 1.05), 0, Math.PI * 2);
        ctx.stroke();

        // Outer tinted halo wave
        ctx.strokeStyle = eff.color;
        ctx.globalAlpha = fade * 0.65;
        ctx.lineWidth = Math.max(1, (1 - t) * 3.5);
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, cellSize * (0.24 + easeOut * 1.48), 0, Math.PI * 2);
        ctx.stroke();
        ctx.shadowBlur = 0;
      }
      ctx.restore();

      // 3. Render sparkle burst particles
      ctx.save();
      for (const p of this.particles) {
        const pos = grid.cellToWorldCenter(p.col, p.row);
        const t = p.age / p.life;
        const alpha = Math.max(0, 1 - t);
        const r = Math.max(1.4, cellSize * p.size * (1 - t * 0.45));
        ctx.fillStyle = p.core ? p.coreColor : p.color;
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _renderPickup(ctx, grid, item, cellSize, time) {
      const meta = TYPE_META[item.type];
      const center = grid.cellToWorldCenter(item.col, item.row);
      const bob = Math.sin(time * 3.8 + item.phase) * cellSize * 0.065;
      const pulse = 0.5 + 0.5 * Math.sin(time * 5.0 + item.phase);
      const x = center.x;
      const y = center.y + bob;
      const r = cellSize * 0.27;

      ctx.save();

      // Soft floor shadow pulsing inversely with hover bob
      ctx.fillStyle = "rgba(0, 0, 0, 0.34)";
      ctx.beginPath();
      ctx.ellipse(center.x, center.y + cellSize * 0.25, r * (0.85 - pulse * 0.1), r * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();

      // Outer glowing halo
      const halo = ctx.createRadialGradient(x, y, r * 0.15, x, y, cellSize * 0.44);
      halo.addColorStop(0, meta.color);
      halo.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.globalAlpha = 0.22 + pulse * 0.16;
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(x, y, cellSize * 0.44, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      // Rotating dashed energy ring
      ctx.strokeStyle = meta.color;
      ctx.globalAlpha = 0.65 + pulse * 0.3;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 4]);
      ctx.lineDashOffset = -time * 22;
      ctx.beginPath();
      ctx.arc(x, y, r * 1.32, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;

      // Crisp metallic capsule medallion
      ctx.fillStyle = "#16201f";
      ctx.strokeStyle = meta.color;
      ctx.lineWidth = 2;
      ctx.shadowColor = meta.glow;
      ctx.shadowBlur = 10 + pulse * 5;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Crisp vector icon inside capsule
      ctx.strokeStyle = meta.core;
      ctx.fillStyle = meta.core;
      ctx.lineWidth = Math.max(1.5, cellSize * 0.032);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      if (item.type === "time") {
        // Chronometer clock face + hands
        ctx.beginPath();
        ctx.arc(x, y + 1, r * 0.56, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x, y + 1);
        ctx.lineTo(x, y - r * 0.28);
        ctx.moveTo(x, y + 1);
        ctx.lineTo(x + r * 0.3, y + 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x - r * 0.2, y - r * 0.68);
        ctx.lineTo(x + r * 0.2, y - r * 0.68);
        ctx.stroke();
      } else if (item.type === "speed") {
        // Sharp lightning bolt icon
        ctx.beginPath();
        ctx.moveTo(x + r * 0.14, y - r * 0.62);
        ctx.lineTo(x - r * 0.34, y + r * 0.06);
        ctx.lineTo(x + r * 0.04, y + r * 0.06);
        ctx.lineTo(x - r * 0.14, y + r * 0.62);
        ctx.lineTo(x + r * 0.36, y - r * 0.08);
        ctx.lineTo(x - r * 0.02, y - r * 0.08);
        ctx.closePath();
        ctx.fill();
      } else {
        // Six-point cryo snowflake crystal
        for (let i = 0; i < 3; i++) {
          const ang = (Math.PI / 3) * i;
          const dx = Math.cos(ang) * r * 0.58;
          const dy = Math.sin(ang) * r * 0.58;
          ctx.beginPath();
          ctx.moveTo(x - dx, y - dy);
          ctx.lineTo(x + dx, y + dy);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(x, y, r * 0.18, 0, Math.PI * 2);
        ctx.fill();
      }

      // Micro tag beneath capsule (+10s / SPD / ICE)
      const tagText = item.type === "time" ? `+${item.bonusSeconds}s` : item.type === "speed" ? "SPD" : "ICE";
      const fontSize = Math.max(7, Math.min(9, Math.floor(cellSize * 0.145)));
      ctx.font = `700 ${fontSize}px "JetBrains Mono", Consolas, monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(8, 12, 12, 0.86)";
      ctx.fillText(tagText, x + 0.5, center.y + cellSize * 0.37 + 0.5);
      ctx.fillStyle = meta.color;
      ctx.fillText(tagText, x, center.y + cellSize * 0.37);

      ctx.restore();
    }

    _spawnCollectionBurst(col, row, color, coreColor) {
      for (let i = 0; i < 18; i++) {
        const angle = (Math.PI * 2 * i) / 18 + (Math.random() - 0.5) * 0.25;
        const speed = 0.9 + Math.random() * 1.9;
        this.particles.push({
          col,
          row,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 0.05 + Math.random() * 0.035,
          age: 0,
          life: 0.42 + Math.random() * 0.24,
          color,
          coreColor,
          core: i % 3 === 0,
        });
      }
    }
  }

  BombSweep.PowerUpManager = PowerUpManager;
})(window);
