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
      this.metrics = {
        cellSize: 56,
        originX: 0,
        originY: 0,
        boardWidth: 0,
        boardHeight: 0,
      };
      this.resetTiles();
    }

    resetTiles(wallCoords = [], crateCoords = []) {
      const wallSet = new Set(wallCoords.map(([c, r]) => `${c},${r}`));
      const crateSet = new Set(crateCoords.map(([c, r]) => `${c},${r}`));
      this.tiles = [];
      this.collisionFlashes = [];
      this.wallFlashes = [];

      for (let row = 0; row < this.rows; row++) {
        const rowData = [];
        for (let col = 0; col < this.cols; col++) {
          const key = `${col},${row}`;
          let type = "floor";
          if (wallSet.has(key)) type = "wall";
          else if (crateSet.has(key)) type = "crate";

          rowData.push({
            col,
            row,
            type,
            visited: false,
            scorched: 0, // Persistent charred blast mark intensity [0..1]
            state: "idle",
          });
        }
        this.tiles.push(rowData);
      }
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
      if (this.isWall(col, row) || this.isCrate(col, row)) return false;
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
      if (bombManager && bombManager.hasBombAt(targetCol, targetRow)) {
        // Bombs act as solid immovable obstacles (pushing intentionally not implemented yet).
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

    update(dt) {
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

      // Render collision feedback flashes along blocked edges and heat flashes on walls hit by blasts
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

        // Highlight blocked interior wall, crate, or bomb tile subtly
        if (f.reason === "wall" || f.reason === "crate" || f.reason === "bomb") {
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
