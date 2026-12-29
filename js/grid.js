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
      this.metrics = {
        cellSize: 56,
        originX: 0,
        originY: 0,
        boardWidth: 0,
        boardHeight: 0,
      };
      this.resetTiles();
    }

    resetTiles() {
      this.tiles = [];
      for (let row = 0; row < this.rows; row++) {
        const rowData = [];
        for (let col = 0; col < this.cols; col++) {
          rowData.push({
            col,
            row,
            visited: false,
            state: "idle", // Expandable hook for future tile states
          });
        }
        this.tiles.push(rowData);
      }
    }

    inBounds(col, row) {
      return col >= 0 && col < this.cols && row >= 0 && row < this.rows;
    }

    getTile(col, row) {
      if (!this.inBounds(col, row)) return null;
      return this.tiles[row][col];
    }

    markVisited(col, row) {
      const tile = this.getTile(col, row);
      if (tile) tile.visited = true;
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

          // Tile base fill
          ctx.fillStyle = isCheckerA ? colors.tileA : colors.tileB;
          this._roundRect(ctx, x, y, size, size, radius);
          ctx.fill();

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
