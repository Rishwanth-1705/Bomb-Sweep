/**
 * BOMB SWEEP — Central Configuration
 * Single source of truth for palette, grid geometry, movement tuning, and level presets.
 */
(function (root) {
  const BombSweep = (root.BombSweep = root.BombSweep || {});

  BombSweep.GameState = Object.freeze({
    MENU: "MENU",
    PLAYING: "PLAYING",
    LEVEL_COMPLETE: "LEVEL_COMPLETE",
    GAME_OVER: "GAME_OVER",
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
      moveDuration: 0.13,      // Seconds to ease smoothly between adjacent tiles
      pushDuration: 0.175,     // Slightly weightier easing when pushing a bomb
      turnSpeed: 22,           // Smooth rotation speed (rad/s) for facing turns
      inputBufferWindow: 0.18, // Seconds to hold a buffered direction turn before expiring
      bumpDuration: 0.18,      // Visual squash/nudge feedback when colliding with a wall
      bumpDistanceRatio: 0.18, // Fraction of cell size for wall collision nudge
      hitFlashDuration: 0.55,  // Visual flicker when caught in a blast wave
    },

    BOMB: {
      defaultTimer: 6.0,       // Default countdown seconds
      defaultRadius: 2,        // Cardinal blast reach in tiles
      chainTriggerDelay: 0.18, // Delay before a chain-hit bomb detonates
      explosionDuration: 0.65, // Seconds blast flames & shockwaves stay visible
      gameOverDelay: 0.72,     // Dramatic beat after detonation before showing Game Over card
      levelCompleteDelay: 0.55,// Celebratory beat after final secure before showing Level Complete card
      warnThreshold: 3.0,      // Seconds left when blinking accelerates to amber/orange
      criticalThreshold: 1.5,  // Seconds left when rapid urgent red blink begins
      scorchPerBlast: 0.55,    // Persistent floor scorch opacity added per blast
      bumpDuration: 0.16,      // Rattle nudge duration when a pushed bomb hits an obstacle
      bumpDistanceRatio: 0.14, // Fraction of cell size for blocked-bomb rattle nudge
    },

    SCORE: {
      crateDestroyed: 100,       // Points awarded when a bomb shatters a destructible crate
      bombSecured: 250,          // Base points for every bomb secured in a safe zone
      speedBonusPerSecond: 20,   // Bonus points per second remaining when secured quickly
      fastSaveRatio: 0.55,       // Remaining/duration ratio threshold labeled as "FAST SAVE"
      levelClearBonus: 500,      // Bonus awarded when all bombs in a level are secured
    },

    LEVELS: [
      {
        level: 1,
        name: "SECTOR 01 — TRAINING BAY",
        spawn: { col: 5, row: 3 },
        timeLimit: 40, // Seconds on the top HUD countdown timer
        // Simple symmetrical pillars forming wide beginner-friendly push lanes.
        walls: [
          [3, 2], [8, 2],
          [3, 5], [8, 5],
          [5, 1], [6, 1],
          [4, 6], [7, 6],
        ],
        // Three clearly visible glowing safe zones aligned with the three starter bombs.
        safeZones: [
          [1, 3],
          [10, 3],
          [6, 6],
        ],
        // Optional destructible corner crates out of the main starter push lanes.
        crates: [
          [1, 1],
          [10, 1],
        ],
        // Exactly 3 timed bombs with generous countdowns and straight 2-tile push paths.
        bombs: [
          { col: 3, row: 3, timer: 20.0, radius: 2 }, // Push LEFT 2 tiles -> [1, 3]
          { col: 8, row: 3, timer: 28.0, radius: 2 }, // Push RIGHT 2 tiles -> [10, 3]
          { col: 6, row: 4, timer: 36.0, radius: 2 }, // Push DOWN 2 tiles -> [6, 6]
        ],
      },
      {
        level: 2,
        name: "SECTOR 02 — CROSSROADS",
        spawn: { col: 5, row: 4 },
        timeLimit: 48,
        walls: [
          [2, 1], [3, 1],
          [8, 1], [9, 1],
          [2, 2], [9, 2],
          [5, 2], [6, 2],
          [1, 4], [10, 4],
          [3, 5], [4, 5],
          [7, 5], [8, 5],
          [2, 6], [9, 6],
        ],
        safeZones: [
          [1, 3],
          [7, 1],
          [10, 7],
        ],
        crates: [
          [1, 0],
          [4, 1],
          [8, 3],
          [5, 6],
          [6, 6],
          [11, 6],
        ],
        bombs: [
          { col: 1, row: 2, timer: 16.0, radius: 2 }, // Push DOWN -> [1, 3]
          { col: 7, row: 3, timer: 22.0, radius: 2 }, // Push UP 2 -> [7, 1]
          { col: 4, row: 3, timer: 26.0, radius: 2 }, // Push LEFT 3 -> [1, 3]
          { col: 10, row: 6, timer: 30.0, radius: 2 }, // Push DOWN -> [10, 7]
        ],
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
      wallTop: "#495752",
      wallTopHighlight: "#5c6d67",
      wallSide: "#2a3330",
      wallEdge: "#181f1d",
      wallHazard: "#f2a93b",
      crateTop: "#8b643b",
      crateTopHighlight: "#aa7e4c",
      crateSide: "#563b21",
      crateEdge: "#2b1c0e",
      crateBrace: "#6e4d2b",
      bombBody: "#25292d",
      bombHighlight: "#495259",
      bombBand: "#f2a93b",
      bombDanger: "#ff4f3a",
      safeZone: "#38d996",
      safeZoneGlow: "rgba(56, 217, 150, 0.48)",
      safeZoneCore: "rgba(56, 217, 150, 0.16)",
      collisionFlash: "#ff7a45",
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
