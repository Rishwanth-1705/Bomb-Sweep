/**
 * BOMB SWEEP — Central Configuration
 * Single source of truth for palette, grid geometry, movement tuning, and level presets.
 */
(function (root) {
  const BombSweep = (root.BombSweep = root.BombSweep || {});

  BombSweep.GameState = Object.freeze({
    MENU: "MENU",
    LEVEL_SELECT: "LEVEL_SELECT",
    BRIEFING: "BRIEFING",
    PLAYING: "PLAYING",
    PAUSED: "PAUSED",
    LEVEL_COMPLETE: "LEVEL_COMPLETE",
    VICTORY: "VICTORY",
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
      moveBonus: 10,             // Efficiency bonus per unused move on limited-resource levels
      pushBonus: 25,             // Efficiency bonus per unused push on limited-resource levels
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
        name: "SECTOR 02 — SWITCHYARD",
        spawn: { col: 5, row: 3 },
        timeLimit: 52, // Tighter tactical run for 5 timed bombs & 2 blast gates
        moveLimit: 82, // Challenging but fair (optimal clean route = 67 moves)
        pushLimit: 26, // Challenging but fair (optimal clean route = 20 pushes)
        briefing: [
          "Push all 5 timed bombs onto glowing SAFE zones before any timer hits 0.",
          "Step on cyan switch A or amber switch B to open or close their linked blast gates.",
          "Watch your resource bars: you have 82 moves and 26 pushes — plan efficient routes!",
        ],
        // Brand-new arena with 18 solid walls sealing West and East Safe Zone bays.
        walls: [
          [5, 0], [6, 0],
          [1, 1], [10, 1],
          [0, 2], [1, 2], [2, 2], [10, 2],
          [9, 3], [10, 3], [11, 3],
          [0, 4], [1, 4], [2, 4],
          [3, 5], [9, 5], [10, 5], [11, 5],
        ],
        // Three designated safe zones (West bay, East bay, South chamber).
        safeZones: [
          [0, 3],
          [11, 4],
          [5, 7],
        ],
        // Destructible supply crates adding obstacles and bonus points.
        crates: [
          [3, 1],
          [8, 1],
          [1, 6],
          [8, 5],
        ],
        // Environmental switches that toggle linked blast gates when stepped on by the player.
        switches: [
          { id: "sw-west", col: 4, row: 2, targetGate: "gate-west", color: "#38bdf8", label: "A" },
          { id: "sw-east", col: 7, row: 4, targetGate: "gate-east", color: "#f59e0b", label: "B" },
        ],
        // Blast gates blocking safe-zone bays until their matching switch is activated.
        gates: [
          { id: "gate-west", col: 2, row: 3, orientation: "vertical", color: "#38bdf8", label: "A" },
          { id: "gate-east", col: 9, row: 4, orientation: "vertical", color: "#f59e0b", label: "B" },
        ],
        // Five staggered timed bombs requiring switches, pushing, and route planning.
        bombs: [
          { col: 3, row: 3, timer: 16.0, radius: 2 }, // Push LEFT through Gate A -> [0, 3]
          { col: 4, row: 6, timer: 19.0, radius: 2 }, // Push RIGHT + DOWN -> [5, 7]
          { col: 6, row: 4, timer: 22.0, radius: 2 }, // Push DOWN x3 + LEFT -> [5, 7]
          { col: 7, row: 3, timer: 25.0, radius: 2 }, // Push DOWN + RIGHT through Gate B -> [11, 4]
          { col: 10, row: 6, timer: 30.0, radius: 2 }, // Push LEFT x5 + DOWN -> [5, 7]
        ],
      },
      {
        level: 3,
        name: "SECTOR 03 — GAUNTLET",
        spawn: { col: 5, row: 4 },
        timeLimit: 68, // Strategic routing for 6 prioritized color-matched bombs
        moveLimit: 88, // Challenging but fair with zone matching & moving barriers
        pushLimit: 28,
        briefing: [
          "Prioritize the shortest countdown first — follow the pulsing NEXT reticle & HUD alert.",
          "Match each color-coded bomb (W, N, E) to its matching safe zone & use Switch A for N.",
          "Grab glowing power-ups for +10s TIME, SPEED BOOST, and bomb countdown FREEZE!",
        ],
        // Power-ups placed along risk/reward corridors in Level 3.
        powerUps: [
          { col: 2, row: 3, type: "time", bonusSeconds: 10, bombBonus: 5 },
          { col: 6, row: 5, type: "speed", duration: 6.0 },
          { col: 9, row: 3, type: "freeze", duration: 5.0 },
        ],
        walls: [
          [4, 0], [7, 0],
          [4, 1], [7, 1],
          [4, 2], [6, 2], [7, 2],
          [1, 3], [10, 3],
          [1, 5], [10, 5],
          [3, 7], [8, 7],
          [0, 2], [11, 2], // Narrows upper outer flanks for tighter routing
        ],
        // Color-coded designated safe zones: matching bombs ONLY are accepted.
        safeZones: [
          { col: 5, row: 0, zoneId: "N", color: "#a78bfa", label: "N" },
          { col: 0, row: 4, zoneId: "W", color: "#38bdf8", label: "W" },
          { col: 11, row: 4, zoneId: "E", color: "#f59e0b", label: "E" },
        ],
        crates: [
          [2, 1], [9, 1],
          [5, 7], [6, 7],
        ],
        switches: [
          { id: "sw-north", col: 3, row: 3, targetGate: "gate-north", color: "#a78bfa", label: "A" },
        ],
        gates: [
          { id: "gate-north", col: 5, row: 2, orientation: "vertical", color: "#a78bfa", label: "A" },
        ],
        // Moving armored patrol barriers oscillating smoothly along industrial rail tracks.
        movingBarriers: [
          {
            id: "mb-west",
            startCol: 4, startRow: 6,
            endCol: 4, endRow: 4,
            moveDuration: 0.42,
            pauseDuration: 0.65,
            color: "#ff6b57",
          },
          {
            id: "mb-east",
            startCol: 7, startRow: 3,
            endCol: 7, endRow: 5,
            moveDuration: 0.42,
            pauseDuration: 0.65,
            color: "#ff6b57",
          },
        ],
        // Six bombs with distinct staggered timers requiring priority order & zone matching.
        bombs: [
          { col: 3, row: 5, timer: 16.0, radius: 2, zoneId: "W", color: "#38bdf8", label: "W" }, // #1 URGENT
          { col: 5, row: 3, timer: 22.0, radius: 2, zoneId: "N", color: "#a78bfa", label: "N" }, // #2 Vault
          { col: 9, row: 4, timer: 26.0, radius: 2, zoneId: "E", color: "#f59e0b", label: "E" }, // #3 East
          { col: 6, row: 4, timer: 32.0, radius: 2, zoneId: "E", color: "#f59e0b", label: "E" }, // #4 Past Barrier
          { col: 2, row: 4, timer: 36.0, radius: 2, zoneId: "W", color: "#38bdf8", label: "W" }, // #5 West
          { col: 8, row: 5, timer: 42.0, radius: 2, zoneId: "E", color: "#f59e0b", label: "E" }, // #6 East South
        ],
      },
      {
        level: 4,
        name: "SECTOR 04 — OMEGA CORE",
        spawn: { col: 5, row: 4 },
        timeLimit: 70, // Intense finale clock for 7 bombs across 4 tricky zones
        moveLimit: 118, // Careful planning required (live full-clear used 111 moves)
        pushLimit: 36,  // Challenging corner-turn push budget (live full-clear used 26 pushes)
        briefing: [
          "OMEGA CORE: 7 bombs with shorter timers across 4 tucked-away safe zones (N, S, W, E).",
          "Three moving patrol barriers guard the baffles — time corner pushes carefully!",
          "Open Switch A (N) and Switch B (S), grab TIME/SPEED/FREEZE power-ups, and clear the core!",
        ],
        walls: [
          // Locked North vault sealing [6, 0] N
          [5, 0], [7, 0],
          [5, 1], [7, 1],
          // Locked South vault sealing [5, 7] S
          [4, 6], [6, 6],
          [4, 7], [6, 7],
          // Asymmetric baffles framing tucked corner safe zones W [0,1] and E [11,6]
          [0, 3],
          [11, 4],
          [2, 5], [9, 2],
          [1, 0], [10, 7],
        ],
        safeZones: [
          { col: 6, row: 0, zoneId: "N", color: "#a78bfa", label: "N" }, // Locked North vault
          { col: 5, row: 7, zoneId: "S", color: "#34d399", label: "S" }, // Locked South vault
          { col: 0, row: 1, zoneId: "W", color: "#38bdf8", label: "W" }, // Tucked NW corner
          { col: 11, row: 6, zoneId: "E", color: "#f59e0b", label: "E" }, // Tucked SE corner
        ],
        crates: [
          [3, 0],
          [8, 7],
          [0, 6],
          [11, 1],
        ],
        switches: [
          { id: "sw-omega-n", col: 4, row: 2, targetGate: "gate-omega-n", color: "#a78bfa", label: "A" },
          { id: "sw-omega-s", col: 7, row: 5, targetGate: "gate-omega-s", color: "#34d399", label: "B" },
        ],
        gates: [
          { id: "gate-omega-n", col: 6, row: 1, orientation: "vertical", color: "#a78bfa", label: "A" },
          { id: "gate-omega-s", col: 5, row: 6, orientation: "vertical", color: "#34d399", label: "B" },
        ],
        // Three oscillating moving obstacles guarding key intersections.
        movingBarriers: [
          {
            id: "mb-nw",
            startCol: 3, startRow: 3,
            endCol: 3, endRow: 4,
            moveDuration: 0.4,
            pauseDuration: 0.6,
            color: "#ff6b57",
          },
          {
            id: "mb-se",
            startCol: 8, startRow: 3,
            endCol: 8, endRow: 4,
            moveDuration: 0.4,
            pauseDuration: 0.6,
            color: "#ff6b57",
          },
          {
            id: "mb-top",
            startCol: 7, startRow: 2,
            endCol: 7, endRow: 3,
            moveDuration: 0.38,
            pauseDuration: 0.55,
            color: "#ff8c5a",
          },
        ],
        powerUps: [
          { col: 1, row: 4, type: "time", bonusSeconds: 10, bombBonus: 5 },
          { col: 6, row: 4, type: "speed", duration: 6.5 },
          { col: 10, row: 3, type: "freeze", duration: 5.5 },
        ],
        // Seven bombs with shorter staggered countdowns & multi-turn routes.
        bombs: [
          { col: 6, row: 2, timer: 16.0, radius: 2, zoneId: "N", color: "#a78bfa", label: "N" }, // #1 URGENT
          { col: 5, row: 5, timer: 20.0, radius: 2, zoneId: "S", color: "#34d399", label: "S" }, // #2 South vault
          { col: 2, row: 2, timer: 24.0, radius: 2, zoneId: "W", color: "#38bdf8", label: "W" }, // #3 NW corner turn
          { col: 9, row: 5, timer: 28.0, radius: 2, zoneId: "E", color: "#f59e0b", label: "E" }, // #4 SE corner turn
          { col: 4, row: 4, timer: 32.0, radius: 2, zoneId: "W", color: "#38bdf8", label: "W" }, // #5 Past West barrier
          { col: 7, row: 4, timer: 36.0, radius: 2, zoneId: "E", color: "#f59e0b", label: "E" }, // #6 Past East barrier
          { col: 5, row: 2, timer: 40.0, radius: 2, zoneId: "N", color: "#a78bfa", label: "N" }, // #7 Thread to N vault
        ],
      },
      {
        level: 5,
        name: "SECTOR 05 — APEX PROTOCOL",
        spawn: { col: 5, row: 4 },
        timeLimit: 78,  // Fast-paced grand finale clock for 8 bombs
        moveLimit: 186, // Challenging yet fair (verified live full-clear used 166 moves)
        pushLimit: 32,  // Challenging 8-bomb push budget (verified live used 22 pushes)
        briefing: [
          "FINAL PROTOCOL: 8 bombs, 4 moving barriers, dual locked vaults & 4 corner safe zones.",
          "Switch A opens the NE vault (N); Switch B opens the SW vault (S). Match every color!",
          "4 power-ups (2x TIME, SPEED, FREEZE) are on the field — stay sharp and prioritize fast!",
        ],
        walls: [
          // Locked NE vault sealing [10, 0] N
          [9, 0], [11, 0],
          [9, 1], [11, 1],
          // Locked SW vault sealing [1, 7] S
          [0, 6], [2, 6],
          [0, 7], [2, 7],
          // Symmetric fortress baffles
          [1, 1], [10, 6],
          [4, 3], [7, 4],
          [4, 4], [7, 3],
          [2, 3], [9, 4],
        ],
        safeZones: [
          { col: 10, row: 0, zoneId: "N", color: "#a78bfa", label: "N" }, // Locked NE vault
          { col: 1, row: 7, zoneId: "S", color: "#34d399", label: "S" },  // Locked SW vault
          { col: 0, row: 0, zoneId: "W", color: "#38bdf8", label: "W" },  // Extreme NW corner
          { col: 11, row: 7, zoneId: "E", color: "#f59e0b", label: "E" }, // Extreme SE corner
        ],
        crates: [
          [3, 0], [8, 7],
          [0, 4], [11, 3],
        ],
        switches: [
          { id: "sw-apex-n", col: 6, row: 2, targetGate: "gate-apex-n", color: "#a78bfa", label: "A" },
          { id: "sw-apex-s", col: 5, row: 5, targetGate: "gate-apex-s", color: "#34d399", label: "B" },
        ],
        gates: [
          { id: "gate-apex-n", col: 10, row: 1, orientation: "vertical", color: "#a78bfa", label: "A" },
          { id: "gate-apex-s", col: 1, row: 6, orientation: "vertical", color: "#34d399", label: "B" },
        ],
        // Four oscillating moving barriers framing the entire arena.
        movingBarriers: [
          {
            id: "mb-n",
            startCol: 4, startRow: 1,
            endCol: 6, endRow: 1,
            moveDuration: 0.36,
            pauseDuration: 0.5,
            color: "#ff6b57",
          },
          {
            id: "mb-s",
            startCol: 5, startRow: 6,
            endCol: 7, endRow: 6,
            moveDuration: 0.36,
            pauseDuration: 0.5,
            color: "#ff6b57",
          },
          {
            id: "mb-w",
            startCol: 3, startRow: 2,
            endCol: 3, endRow: 4,
            moveDuration: 0.4,
            pauseDuration: 0.55,
            color: "#ff8c5a",
          },
          {
            id: "mb-e",
            startCol: 8, startRow: 3,
            endCol: 8, endRow: 5,
            moveDuration: 0.4,
            pauseDuration: 0.55,
            color: "#ff8c5a",
          },
        ],
        powerUps: [
          { col: 6, row: 4, type: "speed", duration: 7.0 },
          { col: 2, row: 1, type: "time", bonusSeconds: 10, bombBonus: 5 },
          { col: 9, row: 6, type: "freeze", duration: 6.0 },
          { col: 5, row: 2, type: "time", bonusSeconds: 8, bombBonus: 4 },
        ],
        // Eight bombs: 2 per color (N, S, W, E) with faster staggered countdowns!
        bombs: [
          { col: 1, row: 0, timer: 16.0, radius: 2, zoneId: "W", color: "#38bdf8", label: "W" },  // #1 URGENT NW
          { col: 10, row: 7, timer: 20.0, radius: 2, zoneId: "E", color: "#f59e0b", label: "E" }, // #2 SE corner
          { col: 10, row: 2, timer: 25.0, radius: 2, zoneId: "N", color: "#a78bfa", label: "N" }, // #3 NE vault
          { col: 1, row: 5, timer: 29.0, radius: 2, zoneId: "S", color: "#34d399", label: "S" },  // #4 SW vault
          { col: 2, row: 2, timer: 34.0, radius: 2, zoneId: "W", color: "#38bdf8", label: "W" },  // #5 NW turn
          { col: 9, row: 5, timer: 38.0, radius: 2, zoneId: "E", color: "#f59e0b", label: "E" },  // #6 SE turn
          { col: 8, row: 2, timer: 42.0, radius: 2, zoneId: "N", color: "#a78bfa", label: "N" },  // #7 NE vault
          { col: 3, row: 5, timer: 46.0, radius: 2, zoneId: "S", color: "#34d399", label: "S" },  // #8 SW vault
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
      gateFrame: "#2e3936",
      gatePanel: "#3f4d48",
      gateBar: "#ff8c5a",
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
