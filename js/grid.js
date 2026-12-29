/**
 * BOMB SWEEP — Grid Model & Renderer
 * Manages tile coordinates, responsive canvas layout, and tactical grid rendering.
 * Note: Bomb state and bomb mechanics are intentionally omitted at this stage.
 */
(function (root) {
  const BombSweep = (root.BombSweep = root.BombSweep || {});

  class Grid {
    constructor(cols, rows) {
      this.cols = cols;
      this.rows = rows;
      this.tiles = [];
      this.collisionFlashes = [];
      this.wallFlashes = [];
      this.safeZonePulses = [];
      this.switches = [];
      this.gates = [];
      this.movingBarriers = [];
      this.switchPulses = [];
      this.metrics = {
        cellSize: 56,
        originX: 0,
        originY: 0,
        boardWidth: 0,
        boardHeight: 0,
      };
      this.resetTiles();
    }

    resetTiles(
      wallCoords = [],
      crateCoords = [],
      safeZoneCoords = [],
      switchConfigs = [],
      gateConfigs = [],
      movingBarrierConfigs = []
    ) {
      const wallSet = new Set(wallCoords.map(([c, r]) => `${c},${r}`));
      const crateSet = new Set(crateCoords.map(([c, r]) => `${c},${r}`));
      // Support both simple [col, row] tuples and color-coded { col, row, zoneId, color, label } objects
      const safeMap = new Map();
      for (const sz of safeZoneCoords) {
        if (Array.isArray(sz)) {
          safeMap.set(`${sz[0]},${sz[1]}`, { zoneId: null, color: "#38d996", label: "SAFE" });
        } else if (sz && typeof sz === "object") {
          safeMap.set(`${sz.col},${sz.row}`, {
            zoneId: sz.zoneId || null,
            color: sz.color || "#38d996",
            label: sz.label || "SAFE",
          });
        }
      }
      this.tiles = [];
      this.collisionFlashes = [];
      this.wallFlashes = [];
      this.safeZonePulses = [];
      this.switchPulses = [];

      this.movingBarriers = movingBarrierConfigs.map((mb) => {
        const path = [];
        const dx = Math.sign(mb.endCol - mb.startCol);
        const dy = Math.sign(mb.endRow - mb.startRow);
        let c = mb.startCol;
        let r = mb.startRow;
        path.push({ col: c, row: r });
        let safety = 0;
        while ((c !== mb.endCol || r !== mb.endRow) && safety < 40) {
          c += dx;
          r += dy;
          path.push({ col: c, row: r });
          safety++;
        }
        return {
          id: mb.id,
          path,
          pathIndex: 0,
          stepDir: 1,
          col: mb.startCol,
          row: mb.startRow,
          renderCol: mb.startCol,
          renderRow: mb.startRow,
          fromCol: mb.startCol,
          fromRow: mb.startRow,
          isMoving: false,
          moveElapsed: 0,
          moveDuration: mb.moveDuration || 0.42,
          pauseDuration: mb.pauseDuration || 0.65,
          pauseTimer: (mb.pauseDuration || 0.65) * 0.6,
          waiting: false,
          color: mb.color || "#ff6b57",
        };
      });

      this.gates = gateConfigs.map((g) => ({
        id: g.id,
        col: g.col,
        row: g.row,
        orientation: g.orientation || "vertical",
        color: g.color || "#38bdf8",
        label: g.label || "A",
        open: Boolean(g.initialOpen),
        openProgress: g.initialOpen ? 1 : 0,
        jamTimer: 0,
      }));

      this.switches = switchConfigs.map((sw) => {
        const linked = this.gates.find((g) => g.id === sw.targetGate);
        return {
          id: sw.id,
          col: sw.col,
          row: sw.row,
          targetGate: sw.targetGate,
          color: sw.color || "#38bdf8",
          label: sw.label || "A",
          active: linked ? linked.open : false,
          depress: 0, // Visual press animation [0..1]
        };
      });

      for (let row = 0; row < this.rows; row++) {
        const rowData = [];
        for (let col = 0; col < this.cols; col++) {
          const key = `${col},${row}`;
          let type = "floor";
          if (wallSet.has(key)) type = "wall";
          else if (crateSet.has(key)) type = "crate";

          const safeMeta = safeMap.get(key) || null;
          rowData.push({
            col,
            row,
            type,
            isSafeZone: type === "floor" && Boolean(safeMeta),
            zoneId: safeMeta ? safeMeta.zoneId : null,
            zoneColor: safeMeta ? safeMeta.color : "#38d996",
            zoneLabel: safeMeta ? safeMeta.label : "SAFE",
            visited: false,
            scorched: 0, // Persistent charred blast mark intensity [0..1]
            state: "idle",
          });
        }
        this.tiles.push(rowData);
      }
    }

    getSwitchAt(col, row) {
      return this.switches.find((sw) => sw.col === col && sw.row === row) || null;
    }

    getGateAt(col, row) {
      return this.gates.find((g) => g.col === col && g.row === row) || null;
    }

    isGateClosed(col, row) {
      const gate = this.getGateAt(col, row);
      return Boolean(gate && !gate.open);
    }

    hasMovingBarrierAt(col, row) {
      return this.movingBarriers.some((mb) => {
        if (mb.col === col && mb.row === row) return true;
        // Treat the vacated origin tile as briefly clear only once almost done sliding
        if (mb.isMoving && mb.fromCol === col && mb.fromRow === row) {
          return mb.moveElapsed < mb.moveDuration * 0.45;
        }
        return false;
      });
    }

    /**
     * Activates/toggles a switch when the player steps on it.
     * Safety guard: prevents closing a barrier while a bomb or the player occupies it.
     */
    activateSwitchAt(col, row, playerPos = null, bombManager = null) {
      const sw = this.getSwitchAt(col, row);
      if (!sw) return { triggered: false };

      sw.depress = 1;
      const gate = this.gates.find((g) => g.id === sw.targetGate);
      if (!gate) return { triggered: false };

      const willOpen = !gate.open;

      // Safety guard against crushing a bomb or the player when closing a gate
      if (!willOpen) {
        const occupiedByBomb = Boolean(bombManager && bombManager.hasBombAt(gate.col, gate.row));
        const occupiedByPlayer = Boolean(
          playerPos && playerPos.col === gate.col && playerPos.row === gate.row
        );
        if (occupiedByBomb || occupiedByPlayer) {
          gate.jamTimer = 0.5;
          this.switchPulses.push({
            col: gate.col,
            row: gate.row,
            color: "#ff6b57",
            age: 0,
            duration: 0.45,
          });
          return {
            triggered: true,
            blocked: true,
            open: true,
            label: gate.label,
            color: "#ff6b57",
            swCol: sw.col,
            swRow: sw.row,
            gateCol: gate.col,
            gateRow: gate.row,
          };
        }
      }

      gate.open = willOpen;
      sw.active = gate.open;
      this.switchPulses.push(
        { col: sw.col, row: sw.row, color: sw.color, age: 0, duration: 0.5 },
        { col: gate.col, row: gate.row, color: gate.color, age: 0, duration: 0.6 }
      );

      return {
        triggered: true,
        blocked: false,
        open: gate.open,
        label: gate.label,
        color: gate.color,
        swCol: sw.col,
        swRow: sw.row,
        gateCol: gate.col,
        gateRow: gate.row,
      };
    }

    isSafeZone(col, row) {
      const tile = this.getTile(col, row);
      return Boolean(tile && tile.isSafeZone);
    }

    /**
     * Checks whether a bomb with optional zoneId is accepted by the safe zone at (col, row).
     * Unrestricted bombs/zones accept any match.
     */
    isMatchingSafeZone(col, row, bombZoneId = null) {
      const tile = this.getTile(col, row);
      if (!tile || !tile.isSafeZone) return false;
      if (!bombZoneId || !tile.zoneId) return true;
      return tile.zoneId === bombZoneId;
    }

    getSafeZoneInfo(col, row) {
      const tile = this.getTile(col, row);
      if (!tile || !tile.isSafeZone) return null;
      return { zoneId: tile.zoneId, color: tile.zoneColor, label: tile.zoneLabel };
    }

    setUrgentZoneId(zoneId) {
      this._urgentZoneId = zoneId || null;
    }

    triggerSafeZonePulse(col, row) {
      this.safeZonePulses.push({ col, row, age: 0, duration: 0.65 });
    }

    inBounds(col, row) {
      return col >= 0 && col < this.cols && row >= 0 && row < this.rows;
    }

    isWall(col, row) {
      const tile = this.getTile(col, row);
      return Boolean(tile && tile.type === "wall");
    }

    isCrate(col, row) {
      const tile = this.getTile(col, row);
      return Boolean(tile && tile.type === "crate");
    }

    isWalkable(col, row, bombManager = null) {
      if (!this.inBounds(col, row)) return false;
      if (
        this.isWall(col, row) ||
        this.isCrate(col, row) ||
        this.isGateClosed(col, row) ||
        this.hasMovingBarrierAt(col, row)
      ) {
        return false;
      }
      if (bombManager && bombManager.hasBombAt(col, row)) return false;
      return true;
    }

    destroyCrate(col, row) {
      const tile = this.getTile(col, row);
      if (!tile || tile.type !== "crate") return false;
      tile.type = "floor";
      tile.scorched = Math.min(1, tile.scorched + 0.45);
      return true;
    }

    scorchTile(col, row, amount) {
      const tile = this.getTile(col, row);
      if (!tile || tile.type !== "floor") return;
      tile.scorched = Math.min(1, tile.scorched + amount);
    }

    triggerWallHeatFlash(col, row) {
      if (!this.isWall(col, row)) return;
      const existing = this.wallFlashes.find((f) => f.col === col && f.row === row);
      if (existing) {
        existing.age = 0;
        return;
      }
      this.wallFlashes.push({ col, row, age: 0, duration: 0.3 });
    }

    /**
     * Checks whether moving to (targetCol, targetRow) is allowed.
     * Blocks outer boundaries, solid walls, destructible crates, and immovable bombs.
     */
    checkMove(targetCol, targetRow, bombManager = null) {
      if (!this.inBounds(targetCol, targetRow)) {
        return { allowed: false, reason: "boundary", col: targetCol, row: targetRow };
      }
      if (this.isWall(targetCol, targetRow)) {
        return { allowed: false, reason: "wall", col: targetCol, row: targetRow };
      }
      if (this.isCrate(targetCol, targetRow)) {
        return { allowed: false, reason: "crate", col: targetCol, row: targetRow };
      }
      if (this.isGateClosed(targetCol, targetRow)) {
        return { allowed: false, reason: "gate", col: targetCol, row: targetRow };
      }
      if (this.hasMovingBarrierAt(targetCol, targetRow)) {
        return { allowed: false, reason: "barrier", col: targetCol, row: targetRow };
      }
      if (bombManager && bombManager.hasBombAt(targetCol, targetRow)) {
        // Player can attempt to push this bomb via BombManager.tryPush().
        return { allowed: false, reason: "bomb", col: targetCol, row: targetRow };
      }
      return { allowed: true, reason: null, col: targetCol, row: targetRow };
    }

    triggerCollisionFlash(fromCol, fromRow, dx, dy, reason) {
      // Avoid flooding flashes if the player holds against the same wall
      const existing = this.collisionFlashes.find(
        (f) => f.fromCol === fromCol && f.fromRow === fromRow && f.dx === dx && f.dy === dy
      );
      if (existing) {
        existing.age = 0;
        existing.reason = reason;
        return;
      }
      this.collisionFlashes.push({
        fromCol,
        fromRow,
        dx,
        dy,
        reason,
        age: 0,
        duration: 0.24,
      });
    }

    update(dt, { animateBarriers = true, playerPos = null, bombManager = null } = {}) {
      for (let i = this.collisionFlashes.length - 1; i >= 0; i--) {
        const flash = this.collisionFlashes[i];
        flash.age += dt;
        if (flash.age >= flash.duration) {
          this.collisionFlashes.splice(i, 1);
        }
      }

      for (let i = this.wallFlashes.length - 1; i >= 0; i--) {
        const wf = this.wallFlashes[i];
        wf.age += dt;
        if (wf.age >= wf.duration) {
          this.wallFlashes.splice(i, 1);
        }
      }

      for (let i = this.safeZonePulses.length - 1; i >= 0; i--) {
        const sp = this.safeZonePulses[i];
        sp.age += dt;
        if (sp.age >= sp.duration) {
          this.safeZonePulses.splice(i, 1);
        }
      }

      // Smoothly slide blast gates open/closed and decay switch feedback
      for (const gate of this.gates) {
        const target = gate.open ? 1 : 0;
        const speed = 7.5;
        if (gate.openProgress < target) {
          gate.openProgress = Math.min(target, gate.openProgress + dt * speed);
        } else if (gate.openProgress > target) {
          gate.openProgress = Math.max(target, gate.openProgress - dt * speed);
        }
        if (gate.jamTimer > 0) {
          gate.jamTimer = Math.max(0, gate.jamTimer - dt);
        }
      }

      for (const sw of this.switches) {
        if (sw.depress > 0) {
          sw.depress = Math.max(0, sw.depress - dt * 4.5);
        }
      }

      for (let i = this.switchPulses.length - 1; i >= 0; i--) {
        const sp = this.switchPulses[i];
        sp.age += dt;
        if (sp.age >= sp.duration) {
          this.switchPulses.splice(i, 1);
        }
      }

      // Advance oscillating armored moving barriers along their rail tracks
      if (animateBarriers) {
        this._updateMovingBarriers(dt, playerPos, bombManager);
      }
    }

    _updateMovingBarriers(dt, playerPos, bombManager) {
      for (const mb of this.movingBarriers) {
        if (mb.path.length < 2) continue;

        if (mb.isMoving) {
          mb.moveElapsed += dt;
          const t = Math.min(1, mb.moveElapsed / mb.moveDuration);
          // Smooth ease-in-out glide between adjacent rail tiles
          const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

          mb.renderCol = mb.fromCol + (mb.col - mb.fromCol) * eased;
          mb.renderRow = mb.fromRow + (mb.row - mb.fromRow) * eased;

          if (t >= 1) {
            mb.renderCol = mb.col;
            mb.renderRow = mb.row;
            mb.isMoving = false;
            // Pause briefly at rail endpoints; keep cruising smoothly through middle tiles
            const atEndpoint = mb.pathIndex === 0 || mb.pathIndex === mb.path.length - 1;
            mb.pauseTimer = atEndpoint ? mb.pauseDuration : 0.08;
            if (atEndpoint) {
              mb.stepDir = mb.pathIndex === 0 ? 1 : -1;
            }
          }
          continue;
        }

        if (mb.pauseTimer > 0) {
          mb.pauseTimer = Math.max(0, mb.pauseTimer - dt);
          if (mb.pauseTimer > 0) continue;
        }

        // Determine next rail tile and reverse cleanly at endpoints
        let nextIndex = mb.pathIndex + mb.stepDir;
        if (nextIndex < 0 || nextIndex >= mb.path.length) {
          mb.stepDir *= -1;
          nextIndex = mb.pathIndex + mb.stepDir;
        }
        const nextTile = mb.path[nextIndex];

        // Safety guard: never crush player, bomb, or another barrier — wait patiently
        const playerBlocking = Boolean(
          playerPos && playerPos.col === nextTile.col && playerPos.row === nextTile.row
        );
        const bombBlocking = Boolean(
          bombManager && bombManager.hasBombAt(nextTile.col, nextTile.row)
        );
        const barrierBlocking = this.movingBarriers.some(
          (other) => other !== mb && other.col === nextTile.col && other.row === nextTile.row
        );

        if (playerBlocking || bombBlocking || barrierBlocking) {
          mb.waiting = true;
          continue;
        }

        mb.waiting = false;
        mb.fromCol = mb.col;
        mb.fromRow = mb.row;
        mb.col = nextTile.col;
        mb.row = nextTile.row;
        mb.pathIndex = nextIndex;
        mb.moveElapsed = 0;
        mb.isMoving = true;
      }
    }

    getTile(col, row) {
      if (!this.inBounds(col, row)) return null;
      return this.tiles[row][col];
    }

    markVisited(col, row) {
      const tile = this.getTile(col, row);
      if (tile && tile.type === "floor") tile.visited = true;
    }

    getSectorLabel(col, row) {
      if (!this.inBounds(col, row)) return "--";
      const letter = String.fromCharCode(65 + col);
      return `${letter}-${row + 1}`;
    }

    computeLayout(viewportWidth, viewportHeight) {
      const cfg = BombSweep.Config.GRID;
      const availW = Math.max(160, viewportWidth - cfg.outerPaddingX * 2);
      const availH = Math.max(160, viewportHeight - cfg.outerPaddingY * 2);

      const rawCell = Math.min(availW / this.cols, availH / this.rows);
      const cellSize = Math.floor(
        Math.max(cfg.minCellSize, Math.min(cfg.maxCellSize, rawCell))
      );

      const boardWidth = cellSize * this.cols;
      const boardHeight = cellSize * this.rows;
      const originX = Math.floor((viewportWidth - boardWidth) / 2);
      const originY = Math.floor((viewportHeight - boardHeight) / 2) + 4;

      this.metrics = { cellSize, originX, originY, boardWidth, boardHeight };
      return this.metrics;
    }

    cellToWorldCenter(col, row) {
      const { cellSize, originX, originY } = this.metrics;
      return {
        x: originX + (col + 0.5) * cellSize,
        y: originY + (row + 0.5) * cellSize,
      };
    }

    render(ctx, activeCol, activeRow, time) {
      const { cellSize, originX, originY, boardWidth, boardHeight } = this.metrics;
      const cfg = BombSweep.Config.GRID;
      const colors = BombSweep.Config.COLORS;
      const framePad = Math.max(10, Math.floor(cellSize * 0.2));

      // Board drop shadow
      ctx.save();
      ctx.fillStyle = colors.boardShadow;
      this._roundRect(
        ctx,
        originX - framePad,
        originY - framePad + 8,
        boardWidth + framePad * 2,
        boardHeight + framePad * 2,
        12
      );
      ctx.fill();

      // Board outer metal frame
      ctx.fillStyle = colors.boardFrame;
      this._roundRect(
        ctx,
        originX - framePad,
        originY - framePad,
        boardWidth + framePad * 2,
        boardHeight + framePad * 2,
        10
      );
      ctx.fill();

      ctx.lineWidth = 1.5;
      ctx.strokeStyle = colors.boardBorder;
      ctx.stroke();

      // Subtle inner recessed tray
      ctx.fillStyle = "#18201d";
      this._roundRect(ctx, originX - 3, originY - 3, boardWidth + 6, boardHeight + 6, 6);
      ctx.fill();

      // Corner bracket accents on board frame
      this._drawCornerBrackets(
        ctx,
        originX - framePad - 4,
        originY - framePad - 4,
        boardWidth + (framePad + 4) * 2,
        boardHeight + (framePad + 4) * 2,
        Math.max(12, Math.floor(cellSize * 0.26)),
        colors.amber
      );

      // Draw individual grid tiles
      const gap = cfg.tileGap;
      const radius = Math.min(cfg.tileRadius, Math.floor(cellSize * 0.12));

      for (let row = 0; row < this.rows; row++) {
        for (let col = 0; col < this.cols; col++) {
          const tile = this.tiles[row][col];
          const x = originX + col * cellSize + gap / 2;
          const y = originY + row * cellSize + gap / 2;
          const size = cellSize - gap;
          const isCheckerA = (col + row) % 2 === 0;
          const isActive = col === activeCol && row === activeRow;

          // Tile base fill (floor vs interior wall vs destructible crate)
          if (tile.type === "wall") {
            this._drawWallTile(ctx, x, y, size, radius, colors, cellSize);
            continue;
          }
          if (tile.type === "crate") {
            this._drawCrateTile(ctx, x, y, size, radius, colors, cellSize);
            continue;
          }

          ctx.fillStyle = isCheckerA ? colors.tileA : colors.tileB;
          this._roundRect(ctx, x, y, size, size, radius);
          ctx.fill();

          // Persistent scorched crater mark left by past explosions
          if (tile.scorched > 0) {
            const cx = x + size / 2;
            const cy = y + size / 2;
            const scorchGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, size * 0.56);
            scorchGrad.addColorStop(0, `rgba(10, 10, 9, ${(tile.scorched * 0.72).toFixed(3)})`);
            scorchGrad.addColorStop(0.55, `rgba(26, 20, 16, ${(tile.scorched * 0.44).toFixed(3)})`);
            scorchGrad.addColorStop(1, "rgba(26, 20, 16, 0)");
            ctx.fillStyle = scorchGrad;
            this._roundRect(ctx, x, y, size, size, radius);
            ctx.fill();
          }

          // Designated glowing safe zone pad (color-coded on priority levels)
          if (tile.isSafeZone) {
            this._drawSafeZoneTile(ctx, x, y, size, radius, colors, cellSize, time, tile);
          }

          // Subtle top bevel highlight
          ctx.fillStyle = colors.tileHighlight;
          ctx.fillRect(x + radius, y + 1, Math.max(0, size - radius * 2), 2);

          // Visited footprint tint (gentle path trail feedback)
          if (tile.visited && !isActive) {
            ctx.fillStyle = "rgba(104, 163, 124, 0.08)";
            this._roundRect(ctx, x, y, size, size, radius);
            ctx.fill();

            ctx.fillStyle = "rgba(104, 163, 124, 0.24)";
            ctx.beginPath();
            ctx.arc(x + size / 2, y + size / 2, Math.max(1.5, cellSize * 0.04), 0, Math.PI * 2);
            ctx.fill();
          }

          // Subtle center tactical crosshair dot on unvisited tiles
          if (!tile.visited && !isActive) {
            ctx.fillStyle = "rgba(255, 255, 255, 0.05)";
            ctx.fillRect(x + size / 2 - 1, y + size / 2 - 1, 2, 2);
          }

          // Active player tile highlight
          if (isActive) {
            const pulse = 0.7 + 0.3 * Math.sin(time * 4.5);
            ctx.fillStyle = colors.tileActiveFill;
            this._roundRect(ctx, x, y, size, size, radius);
            ctx.fill();

            ctx.lineWidth = 2;
            ctx.strokeStyle = `rgba(242, 169, 59, ${(0.52 * pulse + 0.25).toFixed(3)})`;
            this._roundRect(ctx, x + 1, y + 1, size - 2, size - 2, radius);
            ctx.stroke();
          } else {
            ctx.lineWidth = 1;
            ctx.strokeStyle = colors.tileStroke;
            this._roundRect(ctx, x + 0.5, y + 0.5, size - 1, size - 1, radius);
            ctx.stroke();
          }
        }
      }

      // Render switch-to-gate floor conduit lines beneath plates/gates
      this._renderPowerConduits(ctx, time);

      // Render recessed rail tracks for moving barriers
      this._renderMovingBarrierTracks(ctx, time);

      // Render floor switches and animated blast gates
      this._renderSwitches(ctx, time);
      this._renderGates(ctx, colors, time);

      // Render oscillating armored moving patrol barriers
      this._renderMovingBarriers(ctx, colors, time);

      // Render safe zone/switch celebration surges, wall heat flashes, and collision feedback
      this._renderSwitchPulses(ctx);
      this._renderSafeZonePulses(ctx, colors);
      this._renderWallHeatFlashes(ctx, colors);
      this._renderCollisionFlashes(ctx, colors);

      // Outer engraved coordinate labels (A..L and 1..8)
      const fontSize = Math.max(10, Math.min(12, Math.floor(cellSize * 0.21)));
      ctx.font = `600 ${fontSize}px "JetBrains Mono", Consolas, monospace`;
      ctx.fillStyle = colors.coordText;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      for (let col = 0; col < this.cols; col++) {
        const cx = originX + (col + 0.5) * cellSize;
        ctx.fillText(String.fromCharCode(65 + col), cx, originY - framePad - 13);
      }

      ctx.textAlign = "right";
      for (let row = 0; row < this.rows; row++) {
        const cy = originY + (row + 0.5) * cellSize;
        ctx.fillText(String(row + 1), originX - framePad - 10, cy);
      }

      ctx.restore();
    }

    _drawWallTile(ctx, x, y, size, radius, colors, cellSize) {
      const depth = Math.max(4, Math.floor(cellSize * 0.13));

      // Contact shadow cast onto floor tray
      ctx.fillStyle = "rgba(0, 0, 0, 0.34)";
      this._roundRect(ctx, x + 1, y + 3, size, size, radius);
      ctx.fill();

      // Lower front wall skirt (gives crisp top-down 2.5D thickness)
      ctx.fillStyle = colors.wallSide;
      this._roundRect(ctx, x, y, size, size, radius);
      ctx.fill();

      // Raised armored top surface
      const topH = size - depth;
      ctx.fillStyle = colors.wallTop;
      this._roundRect(ctx, x, y, size, topH, radius);
      ctx.fill();

      // Top highlight edge bevel
      ctx.fillStyle = colors.wallTopHighlight;
      ctx.fillRect(x + radius, y + 1, Math.max(0, size - radius * 2), 2);

      // Inner recessed panel frame
      const inset = Math.max(4, Math.floor(size * 0.14));
      if (topH - inset * 2 > 6) {
        ctx.strokeStyle = "rgba(16, 22, 20, 0.42)";
        ctx.lineWidth = 1;
        this._roundRect(ctx, x + inset, y + inset, size - inset * 2, topH - inset * 2, 2);
        ctx.stroke();

        // Subtle diagonal hazard stripe accent on bunker wall
        ctx.save();
        ctx.beginPath();
        ctx.rect(x + inset + 2, y + inset + 2, size - (inset + 2) * 2, topH - (inset + 2) * 2);
        ctx.clip();
        ctx.strokeStyle = "rgba(242, 169, 59, 0.22)";
        ctx.lineWidth = Math.max(2, Math.floor(size * 0.06));
        const diag = size * 0.42;
        ctx.beginPath();
        ctx.moveTo(x - 4, y + diag);
        ctx.lineTo(x + diag, y - 4);
        ctx.moveTo(x + size - diag, y + topH + 4);
        ctx.lineTo(x + size + 4, y + topH - diag);
        ctx.stroke();
        ctx.restore();
      }

      // Corner rivets
      const rivetR = Math.max(1.2, cellSize * 0.03);
      const rivetOff = Math.max(4, Math.floor(size * 0.11));
      ctx.fillStyle = "rgba(235, 228, 212, 0.35)";
      const rivets = [
        [x + rivetOff, y + rivetOff],
        [x + size - rivetOff, y + rivetOff],
        [x + rivetOff, y + topH - rivetOff],
        [x + size - rivetOff, y + topH - rivetOff],
      ];
      for (const [rx, ry] of rivets) {
        ctx.beginPath();
        ctx.arc(rx, ry, rivetR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Crisp outline border
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = colors.wallEdge;
      this._roundRect(ctx, x + 0.5, y + 0.5, size - 1, size - 1, radius);
      ctx.stroke();
    }

    _drawCrateTile(ctx, x, y, size, radius, colors, cellSize) {
      const depth = Math.max(4, Math.floor(cellSize * 0.11));
      const topH = size - depth;

      // Ground drop shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.32)";
      this._roundRect(ctx, x + 1, y + 3, size, size, radius);
      ctx.fill();

      // Lower crate side skirt
      ctx.fillStyle = colors.crateSide;
      this._roundRect(ctx, x, y, size, size, radius);
      ctx.fill();

      // Crate top face
      ctx.fillStyle = colors.crateTop;
      this._roundRect(ctx, x, y, size, topH, radius);
      ctx.fill();

      // Top bevel highlight
      ctx.fillStyle = colors.crateTopHighlight;
      ctx.fillRect(x + radius, y + 1, Math.max(0, size - radius * 2), 2);

      // Diagonal wooden X-brace framing
      const pad = Math.max(5, Math.floor(size * 0.16));
      ctx.save();
      ctx.strokeStyle = colors.crateBrace;
      ctx.lineWidth = Math.max(2, Math.floor(size * 0.07));
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x + pad, y + pad);
      ctx.lineTo(x + size - pad, y + topH - pad);
      ctx.moveTo(x + size - pad, y + pad);
      ctx.lineTo(x + pad, y + topH - pad);
      ctx.stroke();

      // Inner plank border
      ctx.strokeStyle = "rgba(38, 24, 12, 0.55)";
      ctx.lineWidth = 1.25;
      this._roundRect(ctx, x + pad - 2, y + pad - 2, size - (pad - 2) * 2, topH - (pad - 2) * 2, 2);
      ctx.stroke();
      ctx.restore();

      // Small iron corner studs
      const off = Math.max(4, Math.floor(size * 0.11));
      ctx.fillStyle = "rgba(218, 206, 184, 0.45)";
      for (const [rx, ry] of [
        [x + off, y + off],
        [x + size - off, y + off],
        [x + off, y + topH - off],
        [x + size - off, y + topH - off],
      ]) {
        ctx.beginPath();
        ctx.arc(rx, ry, Math.max(1.1, cellSize * 0.025), 0, Math.PI * 2);
        ctx.fill();
      }

      // Outer outline
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = colors.crateEdge;
      this._roundRect(ctx, x + 0.5, y + 0.5, size - 1, size - 1, radius);
      ctx.stroke();
    }

    _drawSafeZoneTile(ctx, x, y, size, radius, colors, cellSize, time, tile = null) {
      const cx = x + size / 2;
      const cy = y + size / 2;
      const isTargetMatch = Boolean(tile && tile.zoneId && this._urgentZoneId === tile.zoneId);
      const pulse = 0.5 + 0.5 * Math.sin(time * (isTargetMatch ? 7.5 : 3.4));
      const zoneColor = (tile && tile.zoneColor) || colors.safeZone;
      const zoneLabel = (tile && tile.zoneLabel) || "SAFE";
      const isCoded = Boolean(tile && tile.zoneId);

      ctx.save();

      // Soft outer halo radiating across the pad in the zone's signature color
      const halo = ctx.createRadialGradient(cx, cy, size * 0.08, cx, cy, size * 0.64);
      halo.addColorStop(0, zoneColor);
      halo.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.globalAlpha = isTargetMatch ? 0.34 + pulse * 0.16 : 0.2 + pulse * 0.1;
      ctx.fillStyle = halo;
      this._roundRect(ctx, x, y, size, size, radius);
      ctx.fill();
      ctx.globalAlpha = 1;

      // Glowing inner bevel frame
      const inset = 3;
      ctx.strokeStyle = zoneColor;
      ctx.globalAlpha = isTargetMatch ? 0.78 + pulse * 0.22 : 0.58 + pulse * 0.32;
      ctx.lineWidth = isTargetMatch ? 2.4 : 1.75;
      ctx.shadowColor = zoneColor;
      ctx.shadowBlur = isTargetMatch ? 14 + pulse * 8 : 8 + pulse * 5;
      this._roundRect(ctx, x + inset, y + inset, size - inset * 2, size - inset * 2, Math.max(2, radius - 1));
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;

      // Subtle diagonal stripes along inner pad
      ctx.save();
      this._roundRect(ctx, x + inset + 1, y + inset + 1, size - (inset + 1) * 2, size - (inset + 1) * 2, Math.max(2, radius - 2));
      ctx.clip();
      ctx.strokeStyle = zoneColor;
      ctx.globalAlpha = 0.12;
      ctx.lineWidth = 4;
      for (let d = -size; d < size * 2; d += 12) {
        ctx.beginPath();
        ctx.moveTo(x + d, y);
        ctx.lineTo(x + d - size, y + size);
        ctx.stroke();
      }
      ctx.restore();

      // Animated inward corner chevron brackets
      const cOff = Math.max(5, Math.floor(size * 0.14)) - pulse * (isTargetMatch ? 2.2 : 1.4);
      const cLen = Math.max(5, Math.floor(size * 0.14));
      ctx.strokeStyle = "#f4fffb";
      ctx.globalAlpha = isTargetMatch ? 0.8 + pulse * 0.2 : 0.55 + pulse * 0.3;
      ctx.lineWidth = 1.8;
      ctx.lineCap = "round";

      ctx.beginPath();
      ctx.moveTo(x + cOff, y + cOff + cLen);
      ctx.lineTo(x + cOff, y + cOff);
      ctx.lineTo(x + cOff + cLen, y + cOff);
      ctx.moveTo(x + size - cOff - cLen, y + cOff);
      ctx.lineTo(x + size - cOff, y + cOff);
      ctx.lineTo(x + size - cOff, y + cOff + cLen);
      ctx.moveTo(x + cOff, y + size - cOff - cLen);
      ctx.lineTo(x + cOff, y + size - cOff);
      ctx.lineTo(x + cOff + cLen, y + size - cOff);
      ctx.moveTo(x + size - cOff - cLen, y + size - cOff);
      ctx.lineTo(x + size - cOff, y + size - cOff);
      ctx.lineTo(x + size - cOff, y + size - cOff - cLen);
      ctx.stroke();
      ctx.globalAlpha = 1;

      // Zone emblem or "SAFE" label
      if (isCoded) {
        const fontSize = Math.max(12, Math.min(18, Math.floor(cellSize * 0.32)));
        ctx.font = `700 ${fontSize}px "JetBrains Mono", Consolas, monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(8, 12, 12, 0.72)";
        ctx.fillText(zoneLabel, cx + 1, cy - 2);
        ctx.fillStyle = "#ffffff";
        ctx.fillText(zoneLabel, cx, cy - 3);

        const subSize = Math.max(7, Math.min(9, Math.floor(cellSize * 0.14)));
        ctx.font = `700 ${subSize}px "JetBrains Mono", Consolas, monospace`;
        ctx.fillStyle = zoneColor;
        ctx.fillText("SAFE", cx, cy + fontSize * 0.52);
      } else {
        const fontSize = Math.max(8, Math.min(11, Math.floor(cellSize * 0.19)));
        ctx.font = `700 ${fontSize}px "JetBrains Mono", Consolas, monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = `rgba(185, 255, 224, ${(0.6 + pulse * 0.32).toFixed(3)})`;
        ctx.fillText(zoneLabel, cx, cy + 0.5);
      }

      ctx.restore();
    }

    _renderPowerConduits(ctx, time) {
      if (this.switches.length === 0 || this.gates.length === 0) return;

      ctx.save();
      for (const sw of this.switches) {
        const gate = this.gates.find((g) => g.id === sw.targetGate);
        if (!gate) continue;

        const a = this.cellToWorldCenter(sw.col, sw.row);
        const b = this.cellToWorldCenter(gate.col, gate.row);
        const elbowX = b.x;
        const elbowY = a.y;

        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(elbowX, elbowY);
        ctx.lineTo(b.x, b.y);

        // Dark recessed cable groove
        ctx.strokeStyle = "rgba(10, 14, 13, 0.55)";
        ctx.lineWidth = 6;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.stroke();

        // Colored power signal trace (bright animated flow when open)
        ctx.strokeStyle = sw.color;
        ctx.globalAlpha = gate.open ? 0.78 : 0.34;
        ctx.lineWidth = gate.open ? 2.6 : 1.8;
        ctx.setLineDash([7, 7]);
        ctx.lineDashOffset = gate.open ? -time * 34 : 0;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      }
      ctx.restore();
    }

    _renderSwitches(ctx, time) {
      if (this.switches.length === 0) return;

      const { cellSize, originX, originY } = this.metrics;
      const gap = BombSweep.Config.GRID.tileGap;
      const size = cellSize - gap;

      ctx.save();
      for (const sw of this.switches) {
        const x = originX + sw.col * cellSize + gap / 2;
        const y = originY + sw.row * cellSize + gap / 2;
        const cx = x + size / 2;
        const cy = y + size / 2;
        const pulse = 0.5 + 0.5 * Math.sin(time * 4.2);

        // Outer metallic switch plate recess
        ctx.fillStyle = "#19201f";
        this._roundRect(ctx, x + 5, y + 5, size - 10, size - 10, 6);
        ctx.fill();
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = sw.active ? sw.color : "rgba(180, 195, 190, 0.35)";
        ctx.stroke();

        // Inner tactile pressure pad
        const padSize = size * (0.56 - sw.depress * 0.05);
        const padOffset = (size - padSize) / 2;
        ctx.fillStyle = sw.active ? sw.color : "#34423f";
        ctx.shadowColor = sw.active ? sw.color : "transparent";
        ctx.shadowBlur = sw.active ? 10 + pulse * 6 : 0;
        this._roundRect(ctx, x + padOffset, y + padOffset + sw.depress * 2, padSize, padSize, 5);
        ctx.fill();
        ctx.shadowBlur = 0;

        ctx.lineWidth = 1.4;
        ctx.strokeStyle = sw.active ? "#eaffff" : sw.color;
        ctx.stroke();

        // Switch label (A / B)
        const fontSize = Math.max(10, Math.min(14, Math.floor(cellSize * 0.25)));
        ctx.font = `700 ${fontSize}px "JetBrains Mono", Consolas, monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = sw.active ? "#0d1719" : "#f2f6f4";
        ctx.fillText(sw.label, cx, cy + sw.depress * 2 + 0.5);

        // Tiny status indicator pip at top corner of tile
        ctx.fillStyle = sw.active ? "#6dffbf" : "#ff8c5a";
        ctx.beginPath();
        ctx.arc(x + size - 9, y + 9, Math.max(2.2, cellSize * 0.042), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _renderGates(ctx, colors, time) {
      if (this.gates.length === 0) return;

      const { cellSize, originX, originY } = this.metrics;
      const gap = BombSweep.Config.GRID.tileGap;
      const size = cellSize - gap;

      ctx.save();
      for (const gate of this.gates) {
        const x = originX + gate.col * cellSize + gap / 2;
        const y = originY + gate.row * cellSize + gap / 2;
        const cx = x + size / 2;
        const cy = y + size / 2;
        const isJammed = gate.jamTimer > 0;
        const shakeX = isJammed ? Math.sin(time * 60) * 2.5 : 0;

        // Recessed floor doorway track
        ctx.fillStyle = "rgba(12, 16, 15, 0.55)";
        this._roundRect(ctx, x + 2, y + 2, size - 4, size - 4, 4);
        ctx.fill();

        // When open, faint pass-through chevrons along the unlocked lane
        if (gate.openProgress > 0.25) {
          ctx.strokeStyle = gate.color;
          ctx.globalAlpha = gate.openProgress * 0.4;
          ctx.lineWidth = 1.6;
          this._roundRect(ctx, x + 4, y + 4, size - 8, size - 8, 4);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }

        // Animated retracting double-leaf armored blast door
        const closedRatio = 1 - gate.openProgress;
        if (closedRatio > 0.02) {
          const doorColor = isJammed ? "#ff6b57" : gate.color;

          if (gate.orientation === "vertical") {
            const leafH = (size / 2 - 2) * closedRatio;
            // Top leaf retracting upward
            ctx.fillStyle = colors.gatePanel;
            ctx.strokeStyle = colors.gateFrame;
            ctx.lineWidth = 1.5;
            this._roundRect(ctx, x + 4 + shakeX, y + 2, size - 8, leafH, 3);
            ctx.fill();
            ctx.stroke();

            // Bottom leaf retracting downward
            this._roundRect(ctx, x + 4 + shakeX, y + size - 2 - leafH, size - 8, leafH, 3);
            ctx.fill();
            ctx.stroke();

            // Glowing locking energy bar across the seam
            ctx.fillStyle = doorColor;
            ctx.shadowColor = doorColor;
            ctx.shadowBlur = 8;
            ctx.fillRect(x + 8 + shakeX, y + 4, Math.max(0, size - 16), Math.min(4, leafH));
            ctx.fillRect(x + 8 + shakeX, y + size - 4 - Math.min(4, leafH), Math.max(0, size - 16), Math.min(4, leafH));
            ctx.shadowBlur = 0;
          } else {
            const leafW = (size / 2 - 2) * closedRatio;
            ctx.fillStyle = colors.gatePanel;
            ctx.strokeStyle = colors.gateFrame;
            ctx.lineWidth = 1.5;
            this._roundRect(ctx, x + 2, y + 4 + shakeX, leafW, size - 8, 3);
            ctx.fill();
            ctx.stroke();

            this._roundRect(ctx, x + size - 2 - leafW, y + 4 + shakeX, leafW, size - 8, 3);
            ctx.fill();
            ctx.stroke();
          }

          // Center emblem showing matching switch letter
          if (closedRatio > 0.55) {
            const r = Math.max(8, cellSize * 0.16);
            ctx.fillStyle = "#18201f";
            ctx.strokeStyle = doorColor;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(cx + shakeX, cy, r, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();

            const fontSize = Math.max(9, Math.min(12, Math.floor(cellSize * 0.2)));
            ctx.font = `700 ${fontSize}px "JetBrains Mono", Consolas, monospace`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillStyle = doorColor;
            ctx.fillText(gate.label, cx + shakeX, cy + 0.5);
          }
        }
      }
      ctx.restore();
    }

    _renderSwitchPulses(ctx) {
      if (this.switchPulses.length === 0) return;

      const { cellSize } = this.metrics;
      ctx.save();
      for (const sp of this.switchPulses) {
        const t = Math.min(1, sp.age / sp.duration);
        const easeOut = 1 - Math.pow(1 - t, 3);
        const pos = this.cellToWorldCenter(sp.col, sp.row);
        ctx.strokeStyle = sp.color;
        ctx.globalAlpha = (1 - t) * 0.85;
        ctx.lineWidth = Math.max(1.5, (1 - t) * 4.5);
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, cellSize * (0.24 + easeOut * 0.85), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    _renderMovingBarrierTracks(ctx, time) {
      if (this.movingBarriers.length === 0) return;

      const { cellSize } = this.metrics;
      ctx.save();
      for (const mb of this.movingBarriers) {
        if (mb.path.length < 2) continue;
        const first = mb.path[0];
        const last = mb.path[mb.path.length - 1];
        const a = this.cellToWorldCenter(first.col, first.row);
        const b = this.cellToWorldCenter(last.col, last.row);

        // Dark recessed steel rail bed
        ctx.strokeStyle = "rgba(12, 16, 15, 0.72)";
        ctx.lineWidth = Math.max(8, cellSize * 0.2);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();

        // Twin inner guide rails
        const isVert = first.col === last.col;
        const railOff = Math.max(2.5, cellSize * 0.055);
        ctx.strokeStyle = "rgba(255, 107, 87, 0.28)";
        ctx.lineWidth = 1.4;
        ctx.setLineDash([6, 6]);
        ctx.lineDashOffset = -time * 18 * mb.stepDir;
        ctx.beginPath();
        if (isVert) {
          ctx.moveTo(a.x - railOff, a.y);
          ctx.lineTo(b.x - railOff, b.y);
          ctx.moveTo(a.x + railOff, a.y);
          ctx.lineTo(b.x + railOff, b.y);
        } else {
          ctx.moveTo(a.x, a.y - railOff);
          ctx.lineTo(b.x, b.y - railOff);
          ctx.moveTo(a.x, a.y + railOff);
          ctx.lineTo(b.x, b.y + railOff);
        }
        ctx.stroke();
        ctx.setLineDash([]);

        // End bumper caps
        for (const endPt of [a, b]) {
          ctx.fillStyle = "#2b3532";
          ctx.strokeStyle = "rgba(255, 107, 87, 0.55)";
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.arc(endPt.x, endPt.y, Math.max(4, cellSize * 0.09), 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    _renderMovingBarriers(ctx, colors, time) {
      if (this.movingBarriers.length === 0) return;

      const { cellSize } = this.metrics;
      const gap = BombSweep.Config.GRID.tileGap;
      const size = cellSize - gap;
      const radius = Math.min(6, Math.floor(cellSize * 0.12));

      ctx.save();
      for (const mb of this.movingBarriers) {
        const center = this.cellToWorldCenter(mb.renderCol, mb.renderRow);
        const x = center.x - size / 2 + 2;
        const y = center.y - size / 2 + 2;
        const w = size - 4;
        const h = size - 4;
        const pulse = 0.5 + 0.5 * Math.sin(time * (mb.waiting ? 12 : 5));
        const accent = mb.waiting ? colors.amber : mb.color;

        // Ground contact shadow
        ctx.fillStyle = "rgba(0, 0, 0, 0.44)";
        this._roundRect(ctx, x + 1, y + 4, w, h, radius);
        ctx.fill();

        // Dark armored sled base
        ctx.fillStyle = "#2d2626";
        this._roundRect(ctx, x, y, w, h, radius);
        ctx.fill();

        // Raised hazard top plate
        const topH = h - Math.max(4, Math.floor(cellSize * 0.1));
        ctx.fillStyle = "#463737";
        this._roundRect(ctx, x, y, w, topH, radius);
        ctx.fill();

        // Diagonal warning stripes clipped cleanly inside the top plate
        ctx.save();
        this._roundRect(ctx, x + 3, y + 3, w - 6, topH - 6, Math.max(2, radius - 2));
        ctx.clip();
        ctx.strokeStyle = mb.waiting ? "rgba(242, 169, 59, 0.42)" : "rgba(255, 107, 87, 0.42)";
        ctx.lineWidth = Math.max(3, cellSize * 0.085);
        for (let d = -w; d < w * 2; d += 12) {
          ctx.beginPath();
          ctx.moveTo(x + d, y);
          ctx.lineTo(x + d - topH, y + topH);
          ctx.stroke();
        }
        ctx.restore();

        // Crisp glowing perimeter frame
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.8;
        ctx.shadowColor = accent;
        ctx.shadowBlur = mb.waiting ? 10 : 6;
        this._roundRect(ctx, x + 0.5, y + 0.5, w - 1, h - 1, radius);
        ctx.stroke();
        ctx.shadowBlur = 0;

        // Center blinking beacon light
        ctx.fillStyle = accent;
        ctx.globalAlpha = 0.55 + pulse * 0.45;
        ctx.beginPath();
        ctx.arc(center.x, y + topH / 2, Math.max(3.5, cellSize * 0.09), 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;

        ctx.fillStyle = "#fff1e8";
        ctx.beginPath();
        ctx.arc(center.x, y + topH / 2, Math.max(1.5, cellSize * 0.038), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _renderSafeZonePulses(ctx, colors) {
      if (this.safeZonePulses.length === 0) return;

      const { cellSize, originX, originY } = this.metrics;
      const gap = BombSweep.Config.GRID.tileGap;
      const size = cellSize - gap;

      ctx.save();
      for (const sp of this.safeZonePulses) {
        const t = Math.min(1, sp.age / sp.duration);
        const easeOut = 1 - Math.pow(1 - t, 3);
        const fade = 1 - t;
        const cx = originX + (sp.col + 0.5) * cellSize;
        const cy = originY + (sp.row + 0.5) * cellSize;

        // Expanding glowing containment ring
        ctx.strokeStyle = colors.safeZone;
        ctx.globalAlpha = fade * 0.9;
        ctx.lineWidth = Math.max(1.5, (1 - t) * 5.5);
        ctx.shadowColor = colors.safeZoneGlow;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(cx, cy, cellSize * (0.28 + easeOut * 1.15), 0, Math.PI * 2);
        ctx.stroke();
        ctx.shadowBlur = 0;

        // Brief bright pad flash
        const x = originX + sp.col * cellSize + gap / 2;
        const y = originY + sp.row * cellSize + gap / 2;
        ctx.fillStyle = "#b9ffe0";
        ctx.globalAlpha = fade * 0.45;
        this._roundRect(ctx, x, y, size, size, BombSweep.Config.GRID.tileRadius);
        ctx.fill();
      }
      ctx.restore();
    }

    _renderWallHeatFlashes(ctx, colors) {
      if (this.wallFlashes.length === 0) return;

      const { cellSize, originX, originY } = this.metrics;
      const gap = BombSweep.Config.GRID.tileGap;
      const size = cellSize - gap;

      ctx.save();
      for (const wf of this.wallFlashes) {
        const progress = Math.min(1, wf.age / wf.duration);
        const alpha = (1 - progress) * 0.55;
        const x = originX + wf.col * cellSize + gap / 2;
        const y = originY + wf.row * cellSize + gap / 2;
        ctx.fillStyle = colors.collisionFlash;
        ctx.globalAlpha = alpha;
        this._roundRect(ctx, x, y, size, size, BombSweep.Config.GRID.tileRadius);
        ctx.fill();
      }
      ctx.restore();
    }

    _renderCollisionFlashes(ctx, colors) {
      if (this.collisionFlashes.length === 0) return;

      const { cellSize, originX, originY } = this.metrics;
      const gap = BombSweep.Config.GRID.tileGap;

      ctx.save();
      for (const f of this.collisionFlashes) {
        const progress = Math.min(1, f.age / f.duration);
        const alpha = (1 - progress) * 0.9;
        const x = originX + f.fromCol * cellSize + gap / 2;
        const y = originY + f.fromRow * cellSize + gap / 2;
        const size = cellSize - gap;

        ctx.strokeStyle = colors.collisionFlash;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = Math.max(2.5, 4.5 - progress * 2.5);
        ctx.lineCap = "round";

        ctx.beginPath();
        if (f.dx === 1) {
          ctx.moveTo(x + size, y + 3);
          ctx.lineTo(x + size, y + size - 3);
        } else if (f.dx === -1) {
          ctx.moveTo(x, y + 3);
          ctx.lineTo(x, y + size - 3);
        } else if (f.dy === 1) {
          ctx.moveTo(x + 3, y + size);
          ctx.lineTo(x + size - 3, y + size);
        } else if (f.dy === -1) {
          ctx.moveTo(x + 3, y);
          ctx.lineTo(x + size - 3, y);
        }
        ctx.stroke();

        // Highlight blocked interior wall, crate, gate, barrier, or bomb tile subtly
        if (
          f.reason === "wall" ||
          f.reason === "crate" ||
          f.reason === "gate" ||
          f.reason === "barrier" ||
          f.reason === "bomb"
        ) {
          const wx = originX + (f.fromCol + f.dx) * cellSize + gap / 2;
          const wy = originY + (f.fromRow + f.dy) * cellSize + gap / 2;
          ctx.globalAlpha = alpha * 0.28;
          ctx.fillStyle = colors.collisionFlash;
          this._roundRect(ctx, wx, wy, size, size, BombSweep.Config.GRID.tileRadius);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    _drawCornerBrackets(ctx, x, y, w, h, len, color) {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.lineCap = "square";

      // Top-left
      ctx.beginPath();
      ctx.moveTo(x, y + len);
      ctx.lineTo(x, y);
      ctx.lineTo(x + len, y);
      ctx.stroke();

      // Top-right
      ctx.beginPath();
      ctx.moveTo(x + w - len, y);
      ctx.lineTo(x + w, y);
      ctx.lineTo(x + w, y + len);
      ctx.stroke();

      // Bottom-left
      ctx.beginPath();
      ctx.moveTo(x, y + h - len);
      ctx.lineTo(x, y + h);
      ctx.lineTo(x + len, y + h);
      ctx.stroke();

      // Bottom-right
      ctx.beginPath();
      ctx.moveTo(x + w - len, y + h);
      ctx.lineTo(x + w, y + h);
      ctx.lineTo(x + w, y + h - len);
      ctx.stroke();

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

  BombSweep.Grid = Grid;
})(window);
