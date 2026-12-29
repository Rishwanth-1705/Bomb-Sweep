/**
 * BOMB SWEEP — Timer Bomb & Environment Interaction Manager
 * Manages bomb sprites, countdown timers, accelerating blinking warnings, radial/numeric
 * countdown indicators, chain reactions, explosions, debris, and scorch interactions.
 * Note: Bomb pushing is intentionally NOT implemented yet (bombs remain solid/immovable).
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
      this._nextId = 1;
    }

    reset() {
      this.bombs = [];
      this.explosions = [];
      this.particles = [];
      this._nextId = 1;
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
          duration,
          remaining: duration,
          blastRadius: item.radius ?? cfg.defaultRadius,
          chainTriggered: false,
          pulsePhase: Math.random() * Math.PI * 2,
          // Expansion hook for future pushing mechanic (always immovable for now)
          movable: false,
        });
      }
    }

    getBombAt(col, row) {
      return this.bombs.find((b) => b.col === col && b.row === row) || null;
    }

    hasBombAt(col, row) {
      return this.bombs.some((b) => b.col === col && b.row === row);
    }

    getActiveCount() {
      return this.bombs.length;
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
      if (tickTimers) {
        const toDetonate = [];

        for (const bomb of this.bombs) {
          bomb.remaining -= dt;
          if (bomb.remaining <= 0) {
            toDetonate.push(bomb);
          }
        }

        for (const bomb of toDetonate) {
          // Guard in case already removed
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

      // Update smoke, ember, and crate debris particles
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
    }

    _detonate(bomb, index, grid, playerPos, callbacks) {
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
          if (callbacks.onCrateDestroyed) {
            callbacks.onCrateDestroyed(crate.col, crate.row);
          }
        }
      }

      // Environment interaction 4: chain-trigger other bombs inside blast cells
      for (const cell of cells) {
        const other = this.getBombAt(cell.col, cell.row);
        if (other && other.remaining > cfg.chainTriggerDelay) {
          other.remaining = cfg.chainTriggerDelay;
          other.chainTriggered = true;
        }
      }

      // Spawn blast smoke and fiery ember particles
      this._spawnExplosionParticles(cells, bomb.col, bomb.row);

      // Notify if player is standing inside any blast cell (visual hit flash only for now)
      if (playerPos && cells.some((c) => c.col === playerPos.col && c.row === playerPos.row)) {
        if (callbacks.onPlayerBlastHit) {
          callbacks.onPlayerBlastHit(playerPos.col, playerPos.row);
        }
      }

      if (callbacks.onScreenShake) {
        callbacks.onScreenShake(cratesBroken > 0 ? 7.5 : 5.5);
      }

      if (callbacks.onBombDetonated) {
        callbacks.onBombDetonated(bomb, cells);
      }
    }

    render(ctx, grid, time) {
      // 1. Floor danger preview beneath warning bombs
      this._renderDangerPreviews(ctx, grid, time);

      // 2. Armed timer bombs
      for (const bomb of this.bombs) {
        this._renderBomb(ctx, grid, bomb, time);
      }

      // 3. Active explosion blast waves
      for (const exp of this.explosions) {
        this._renderExplosion(ctx, grid, exp);
      }

      // 4. Flying debris, embers, and smoke
      this._renderParticles(ctx, grid);
    }

    _renderDangerPreviews(ctx, grid, time) {
      const cfg = BombSweep.Config.BOMB;
      const { cellSize, originX, originY } = grid.metrics;
      const gap = BombSweep.Config.GRID.tileGap;
      const size = cellSize - gap;

      ctx.save();
      for (const bomb of this.bombs) {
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

    _renderBomb(ctx, grid, bomb, time) {
      const cfg = BombSweep.Config.BOMB;
      const colors = BombSweep.Config.COLORS;
      const { cellSize } = grid.metrics;
      const center = grid.cellToWorldCenter(bomb.col, bomb.row);
      const ratio = Math.max(0, Math.min(1, bomb.remaining / bomb.duration));

      const isCritical = bomb.remaining <= cfg.criticalThreshold || bomb.chainTriggered;
      const isWarning = bomb.remaining <= cfg.warnThreshold;

      // Accelerate blink frequency smoothly as countdown drops
      const blinkFreq = isCritical ? 18 : isWarning ? 9 : 3.2;
      const blinkWave = 0.5 + 0.5 * Math.sin(time * blinkFreq + bomb.pulsePhase);
      const isBlinkOn = blinkWave > 0.45;

      // Subtle scale throb before detonation
      const throbStrength = isCritical ? 0.1 : isWarning ? 0.045 : 0.015;
      const scaleMult = 1 + blinkWave * throbStrength;

      const r = cellSize * 0.31 * scaleMult;
      const x = center.x;
      const y = center.y + cellSize * 0.03;

      ctx.save();

      // Ground contact shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.42)";
      ctx.beginPath();
      ctx.ellipse(x, y + r * 0.72, r * 0.96, r * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();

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

      // Radial countdown progress arc shrinking clockwise
      const arcColor = isCritical ? colors.bombDanger : isWarning ? colors.amber : colors.olive;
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
      ctx.fillStyle = isCritical && isBlinkOn ? "#ffd2cb" : "#f7f3ea";
      ctx.fillText(displayText, x, y);

      ctx.restore();
    }

    _renderExplosion(ctx, grid, exp) {
      const { cellSize } = grid.metrics;
      const t = Math.min(1, exp.age / exp.duration);
      const easeOut = 1 - Math.pow(1 - t, 3);
      const fade = 1 - Math.pow(t, 1.45);

      ctx.save();

      // Expanding shockwave ring from detonation origin
      const origin = grid.cellToWorldCenter(exp.originCol, exp.originRow);
      ctx.strokeStyle = `rgba(255, 224, 150, ${(fade * 0.7).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.5, (1 - t) * 6);
      ctx.beginPath();
      ctx.arc(origin.x, origin.y, cellSize * (0.28 + easeOut * 1.45), 0, Math.PI * 2);
      ctx.stroke();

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
