/**
 * BOMB SWEEP — Central Configuration
 * Single source of truth for palette, grid geometry, movement tuning, and level presets.
 */
(function (root) {
  const BombSweep = (root.BombSweep = root.BombSweep || {});

  BombSweep.GameState = Object.freeze({
    MENU: "MENU",
    PLAYING: "PLAYING",
  });

  BombSweep.Config = Object.freeze({
    GRID: {
      cols: 12,
      rows: 8,
      maxCellSize: 72,
      minCellSize: 28,
      outerPaddingX: 54,
      outerPaddingY: 46,
      tileGap: 3,
      tileRadius: 5,
    },

    PLAYER: {
      moveDuration: 0.14,      // Seconds to ease smoothly between adjacent tiles
      initialRepeatDelay: 0.19,// Delay before holding a key starts auto-stepping
      repeatInterval: 0.135,   // Interval between steps while a key is held
      bumpDuration: 0.16,      // Visual nudge feedback when bumping grid bounds
      bumpDistanceRatio: 0.16, // Fraction of cell size for wall bump nudge
    },

    LEVELS: [
      {
        level: 1,
        name: "SECTOR 01",
        // Placeholder counter only — bomb spawning/mechanics are intentionally not implemented yet.
        bombsRemaining: 0,
      },
    ],

    COLORS: {
      bgDeep: "#141a18",
      bgMid: "#1b2421",
      bgGridLine: "rgba(128, 152, 142, 0.08)",
      bgAccentLine: "rgba(242, 169, 59, 0.14)",
      boardFrame: "#242e2b",
      boardBorder: "#455651",
      boardShadow: "rgba(0, 0, 0, 0.45)",
      tileA: "#2b3733",
      tileB: "#26312d",
      tileHighlight: "rgba(255, 255, 255, 0.045)",
      tileStroke: "rgba(16, 22, 20, 0.55)",
      tileActiveFill: "rgba(242, 169, 59, 0.14)",
      tileActiveStroke: "rgba(242, 169, 59, 0.72)",
      coordText: "rgba(176, 192, 185, 0.62)",
      amber: "#f2a93b",
      amberBright: "#ffd17c",
      coral: "#e46346",
      olive: "#68a37c",
      playerSuit: "#e8e3d6",
      playerArmor: "#475852",
      playerTrim: "#f2a93b",
      playerVisor: "#6ad1c8",
      playerVisorGlow: "rgba(106, 209, 200, 0.35)",
      dust: "rgba(220, 212, 194, 0.45)",
    },

    KEYS: {
      ArrowUp: { dx: 0, dy: -1, dir: "up" },
      ArrowDown: { dx: 0, dy: 1, dir: "down" },
      ArrowLeft: { dx: -1, dy: 0, dir: "left" },
      ArrowRight: { dx: 1, dy: 0, dir: "right" },
      KeyW: { dx: 0, dy: -1, dir: "up" },
      KeyS: { dx: 0, dy: 1, dir: "down" },
      KeyA: { dx: -1, dy: 0, dir: "left" },
      KeyD: { dx: 1, dy: 0, dir: "right" },
    },
  });
})(window);
