import {
    SVG_NS,
    COLOR_PALETTE,
    HOME_CORNER_HEXES,
    BOARD_GEOMETRY,
    getActiveColors
} from "./config.js";
import {
    PEG_MAP,
    keyToCoord,
    hexDistance,
    axialToPixel,
    calculateMovePaths
} from "./board-engine.js";
import { getPlayerColor, isUserHost } from "./firebase-service.js";

let cachedStaticMaxPlayers = null;
let activeFxTimeouts = [];

export function resetBoardCache() {
    cachedStaticMaxPlayers = null;
    clearActiveFx();
}

function clearActiveFx() {
    activeFxTimeouts.forEach((id) => clearTimeout(id));
    activeFxTimeouts = [];
}

function createSvgElement(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    return el;
}

/**
 * Computes a quadratic Bézier curve between two board pixels so jumps
 * visually arch over the marbles they clear.
 */
function buildArcPath(fromPixel, toPixel, isJump) {
    const dx = toPixel.x - fromPixel.x;
    const dy = toPixel.y - fromPixel.y;
    const dist = Math.hypot(dx, dy) || 1;

    let nx = -dy / dist;
    let ny = dx / dist;
    if (ny > 0.15 || (Math.abs(ny) <= 0.15 && nx < 0)) {
        nx = -nx;
        ny = -ny;
    }

    const bend = isJump
        ? Math.min(46, Math.max(18, dist * 0.22))
        : Math.min(12, dist * 0.12);

    const cx = (fromPixel.x + toPixel.x) / 2 + nx * bend;
    const cy = (fromPixel.y + toPixel.y) / 2 + ny * bend;

    return {
        d: `M ${fromPixel.x.toFixed(1)} ${fromPixel.y.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${toPixel.x.toFixed(1)} ${toPixel.y.toFixed(1)}`,
        cx,
        cy
    };
}

function ensureStaticBoard(svg, maxPlayers) {
    if (cachedStaticMaxPlayers === maxPlayers && svg.querySelector("#board-static-layer")) {
        return;
    }

    cachedStaticMaxPlayers = maxPlayers;
    svg.innerHTML = "";

    const { centerX, centerY, pegRadius } = BOARD_GEOMETRY;
    const defs = createSvgElement("defs");

    const boardGrad = createSvgElement("radialGradient", {
        id: "board-surface", cx: "50%", cy: "40%", r: "65%"
    });
    boardGrad.append(
        createSvgElement("stop", { offset: "0%", "stop-color": "#242c40" }),
        createSvgElement("stop", { offset: "70%", "stop-color": "#181e2c" }),
        createSvgElement("stop", { offset: "100%", "stop-color": "#111622" })
    );
    defs.appendChild(boardGrad);

    const pegGrad = createSvgElement("radialGradient", {
        id: "peg-recess", cx: "40%", cy: "40%", r: "65%"
    });
    pegGrad.append(
        createSvgElement("stop", { offset: "0%", "stop-color": "#090b10" }),
        createSvgElement("stop", { offset: "80%", "stop-color": "#111622" }),
        createSvgElement("stop", { offset: "100%", "stop-color": "#263046" })
    );
    defs.appendChild(pegGrad);

    Object.entries(COLOR_PALETTE).forEach(([color, { stops }]) => {
        const grad = createSvgElement("radialGradient", {
            id: `marble-${color}`, cx: "32%", cy: "28%", r: "70%"
        });
        grad.append(
            createSvgElement("stop", { offset: "0%", "stop-color": stops[0] }),
            createSvgElement("stop", { offset: "62%", "stop-color": stops[1] }),
            createSvgElement("stop", { offset: "100%", "stop-color": stops[2] })
        );
        defs.appendChild(grad);
    });

    svg.appendChild(defs);

    const staticLayer = createSvgElement("g", { id: "board-static-layer" });

    // Outer 6-pointed star silhouette
    const starOutlineHexes = [
        [8, -4], [4, 0], [4, 4], [0, 4], [-4, 8], [-4, 4],
        [-8, 4], [-4, 0], [-4, -4], [0, -4], [4, -8], [4, -4]
    ];
    const starPoints = starOutlineHexes
        .map(([q, r]) => {
            const p = axialToPixel(q, r);
            const sx = centerX + (p.x - centerX) * 1.11;
            const sy = centerY + (p.y - centerY) * 1.11;
            return `${sx.toFixed(1)},${sy.toFixed(1)}`;
        })
        .join(" ");
    staticLayer.appendChild(createSvgElement("polygon", {
        points: starPoints,
        class: "board-star-base"
    }));

    // Central hexagon accent
    const centerHexCorners = [[4, 0], [0, 4], [-4, 4], [-4, 0], [0, -4], [4, -4]];
    const centerHexPoints = centerHexCorners
        .map(([q, r]) => {
            const p = axialToPixel(q, r);
            return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
        })
        .join(" ");
    staticLayer.appendChild(createSvgElement("polygon", {
        points: centerHexPoints,
        class: "board-center-hex"
    }));

    // Home triangles computed directly from axial corners
    getActiveColors(maxPlayers).forEach((color) => {
        const corners = HOME_CORNER_HEXES[color].map(([q, r]) => axialToPixel(q, r));
        const cx = (corners[0].x + corners[1].x + corners[2].x) / 3;
        const cy = (corners[0].y + corners[1].y + corners[2].y) / 3;

        const expanded = corners
            .map((p) => {
                const ex = cx + (p.x - cx) * 1.34;
                const ey = cy + (p.y - cy) * 1.34;
                return `${ex.toFixed(1)},${ey.toFixed(1)}`;
            })
            .join(" ");

        const tint = COLOR_PALETTE[color].triangle;
        staticLayer.appendChild(createSvgElement("polygon", {
            points: expanded,
            fill: tint,
            "fill-opacity": "0.14",
            stroke: tint,
            "stroke-opacity": "0.45",
            class: "home-triangle"
        }));
    });

    // Draw all 121 peg recesses once
    for (const key of PEG_MAP.keys()) {
        const { q, r } = keyToCoord(key);
        const { x, y } = axialToPixel(q, r);
        const peg = createSvgElement("circle", {
            cx: x.toFixed(1),
            cy: y.toFixed(1),
            r: pegRadius,
            class: "peg"
        });
        peg.dataset.coords = key;
        staticLayer.appendChild(peg);
    }

    svg.appendChild(staticLayer);
    svg.appendChild(createSvgElement("g", { id: "board-lastmove-layer" }));
    svg.appendChild(createSvgElement("g", { id: "board-highlights-layer" }));
    svg.appendChild(createSvgElement("g", { id: "board-pieces-layer" }));
    svg.appendChild(createSvgElement("g", { id: "board-fx-layer" }));
    svg.appendChild(createSvgElement("g", { id: "board-preview-layer" }));
}

function drawLastMoveTrail(layer, move) {
    if (!move) return;

    const rawPath = Array.isArray(move.path) && move.path.length >= 2
        ? move.path
        : [move.from, move.to];
    const validPath = rawPath.filter((key) => key && PEG_MAP.has(key));
    if (validPath.length < 2) return;

    const { pieceRadius } = BOARD_GEOMETRY;
    const pixels = validPath.map((key) => {
        const { q, r } = keyToCoord(key);
        return axialToPixel(q, r);
    });

    for (let i = 0; i < pixels.length - 1; i++) {
        const isJump = validPath.length > 2 || hexDistance(validPath[i], validPath[i + 1]) > 1;
        const { d } = buildArcPath(pixels[i], pixels[i + 1], isJump);
        layer.appendChild(createSvgElement("path", {
            d,
            class: "last-move-arc"
        }));
    }

    [pixels[0], pixels[pixels.length - 1]].forEach((pt) => {
        layer.appendChild(createSvgElement("circle", {
            cx: pt.x.toFixed(1),
            cy: pt.y.toFixed(1),
            r: pieceRadius + 3,
            class: "last-move-marker"
        }));
    });

    for (let i = 1; i < pixels.length - 1; i++) {
        const pt = pixels[i];
        layer.appendChild(createSvgElement("circle", {
            cx: pt.x.toFixed(1),
            cy: pt.y.toFixed(1),
            r: 13,
            class: "last-move-waypoint"
        }));
        const label = createSvgElement("text", {
            x: pt.x.toFixed(1),
            y: pt.y.toFixed(1),
            class: "last-move-step-num"
        });
        label.textContent = String(i);
        layer.appendChild(label);
    }
}

function animatePieceAlongPath(pieceEl, fxLayer, move) {
    if (typeof pieceEl.animate !== "function") return;

    const rawPath = Array.isArray(move.path) && move.path.length >= 2
        ? move.path
        : [move.from, move.to];
    const validPath = rawPath.filter((key) => key && PEG_MAP.has(key));
    if (validPath.length < 2) return;

    const pixels = validPath.map((key) => {
        const { q, r } = keyToCoord(key);
        return axialToPixel(q, r);
    });
    const end = pixels[pixels.length - 1];
    const hopCount = pixels.length - 1;
    const isMultiHop = hopCount > 1;
    const isSingleJump = hopCount === 1 && hexDistance(validPath[0], validPath[1]) > 1;

    const perHopMs = isMultiHop ? 340 : (isSingleJump ? 360 : 250);
    const totalDuration = Math.min(2400, hopCount * perHopMs);
    const samplesPerHop = 8;
    const keyframes = [];

    for (let seg = 0; seg < hopCount; seg++) {
        const from = pixels[seg];
        const to = pixels[seg + 1];
        const isJump = isMultiHop || isSingleJump;
        const { cx, cy } = buildArcPath(from, to, isJump);

        const segStartOffset = seg / hopCount;
        const segSpan = 1 / hopCount;
        const travelFraction = seg < hopCount - 1 ? 0.86 : 1.0;

        for (let step = 0; step <= samplesPerHop; step++) {
            if (seg > 0 && step === 0) continue;

            const u = step / samplesPerHop;
            const t = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;

            const oneMinusT = 1 - t;
            const bx = oneMinusT * oneMinusT * from.x + 2 * oneMinusT * t * cx + t * t * to.x;
            const by = oneMinusT * oneMinusT * from.y + 2 * oneMinusT * t * cy + t * t * to.y;

            const dx = bx - end.x;
            const dy = by - end.y;
            const liftScale = 1 + 4 * t * (1 - t) * (isJump ? 0.24 : 0.08);
            const offset = Math.min(1, segStartOffset + u * segSpan * travelFraction);

            keyframes.push({
                offset,
                transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${liftScale.toFixed(3)})`
            });
        }

        if (seg < hopCount - 1) {
            const landOffset = (seg + 1) / hopCount;
            const landDx = to.x - end.x;
            const landDy = to.y - end.y;
            keyframes.push({
                offset: landOffset,
                transform: `translate(${landDx.toFixed(1)}px, ${landDy.toFixed(1)}px) scale(0.97)`
            });

            const rippleDelay = Math.round((segStartOffset + segSpan * travelFraction) * totalDuration);
            const timerId = setTimeout(() => {
                if (!fxLayer.isConnected) return;
                const ripple = createSvgElement("circle", {
                    cx: to.x.toFixed(1),
                    cy: to.y.toFixed(1),
                    r: 18,
                    class: "hop-ripple"
                });
                fxLayer.appendChild(ripple);
                setTimeout(() => ripple.remove(), 580);
            }, rippleDelay);
            activeFxTimeouts.push(timerId);
        }
    }

    keyframes[keyframes.length - 1] = {
        offset: 1,
        transform: "translate(0px, 0px) scale(1)"
    };

    pieceEl.animate(keyframes, {
        duration: totalDuration,
        easing: "linear"
    });
}

export function renderPathPreview(path) {
    const svg = document.getElementById("chinese-checkers-board");
    const previewLayer = svg?.querySelector("#board-preview-layer");
    if (!previewLayer) return;

    previewLayer.innerHTML = "";
    if (!Array.isArray(path) || path.length < 2) return;

    const validPath = path.filter((key) => key && PEG_MAP.has(key));
    if (validPath.length < 2) return;

    const pixels = validPath.map((key) => {
        const { q, r } = keyToCoord(key);
        return axialToPixel(q, r);
    });

    const isMultiHop = validPath.length > 2;

    for (let i = 0; i < pixels.length - 1; i++) {
        const isJump = isMultiHop || hexDistance(validPath[i], validPath[i + 1]) > 1;
        const { d } = buildArcPath(pixels[i], pixels[i + 1], isJump);
        previewLayer.appendChild(createSvgElement("path", {
            d,
            class: "preview-path-arc"
        }));
    }

    const endIdx = isMultiHop ? pixels.length : pixels.length - 1;
    for (let i = 1; i < endIdx; i++) {
        const pt = pixels[i];
        previewLayer.appendChild(createSvgElement("circle", {
            cx: pt.x.toFixed(1),
            cy: pt.y.toFixed(1),
            r: 14,
            class: "preview-waypoint-badge"
        }));
        const label = createSvgElement("text", {
            x: pt.x.toFixed(1),
            y: pt.y.toFixed(1),
            class: "preview-waypoint-num"
        });
        label.textContent = String(i);
        previewLayer.appendChild(label);
    }
}

export function renderBoard(gameState, { currentUid, selectedCoords, moveToAnimate = null }) {
    const svg = document.getElementById("chinese-checkers-board");
    if (!svg || !gameState) return;

    ensureStaticBoard(svg, gameState.maxPlayers);
    clearActiveFx();

    const lastMoveLayer = svg.querySelector("#board-lastmove-layer");
    const highlightsLayer = svg.querySelector("#board-highlights-layer");
    const piecesLayer = svg.querySelector("#board-pieces-layer");
    const fxLayer = svg.querySelector("#board-fx-layer");
    const previewLayer = svg.querySelector("#board-preview-layer");

    lastMoveLayer.innerHTML = "";
    highlightsLayer.innerHTML = "";
    piecesLayer.innerHTML = "";
    fxLayer.innerHTML = "";
    previewLayer.innerHTML = "";

    const { pieceRadius } = BOARD_GEOMETRY;
    const { boardState, moveHistory, hideMoves } = gameState;
    const isOffline = Boolean(gameState.isOffline);
    const activeColor = isOffline ? gameState.turn : getPlayerColor(gameState, currentUid);
    const isMyTurn = gameState.status === "in-progress" && Boolean(activeColor) && gameState.turn === activeColor;

    // 1. Last move trail (start, intermediate bounces, end)
    if (moveHistory.length > 0) {
        drawLastMoveTrail(lastMoveLayer, moveHistory[moveHistory.length - 1]);
    }

    // 2. Interactive pegs & valid move rings
    const movePaths = selectedCoords && isMyTurn
        ? calculateMovePaths(selectedCoords, boardState)
        : new Map();

    svg.querySelectorAll("#board-static-layer .peg").forEach((pegEl) => {
        const key = pegEl.dataset.coords;
        pegEl.classList.toggle("peg-interactive", Boolean(hideMoves && selectedCoords && isMyTurn && !boardState[key]));
    });

    if (movePaths.size > 0 && !hideMoves) {
        for (const [key, path] of movePaths.entries()) {
            const { q, r } = keyToCoord(key);
            const { x, y } = axialToPixel(q, r);
            const hops = path.length - 1;
            const highlight = createSvgElement("circle", {
                cx: x.toFixed(1),
                cy: y.toFixed(1),
                r: pieceRadius * 0.88,
                class: "move-highlight",
                role: "button",
                tabindex: "0",
                "aria-label": hops > 1
                    ? `Chain jump (${hops} hops) to position ${key}`
                    : `Move to position ${key}`
            });
            highlight.dataset.coords = key;
            highlightsLayer.appendChild(highlight);
        }
    }

    // 3. Marbles
    let pieceToAnimate = null;

    Object.entries(boardState).forEach(([key, color]) => {
        if (!PEG_MAP.has(key)) return;
        const { q, r } = keyToCoord(key);
        const { x, y } = axialToPixel(q, r);

        const isSelectable = isMyTurn && color === activeColor;
        const pieceAttrs = {
            cx: x.toFixed(1),
            cy: y.toFixed(1),
            r: pieceRadius,
            fill: `url(#marble-${color})`,
            class: `game-piece piece-${color}${key === selectedCoords ? " piece-selected" : ""}`,
            "aria-label": `${COLOR_PALETTE[color]?.label || color} marble at ${key}`
        };

        if (isSelectable) {
            pieceAttrs.role = "button";
            pieceAttrs.tabindex = "0";
        }

        const piece = createSvgElement("circle", pieceAttrs);
        piece.dataset.coords = key;
        piecesLayer.appendChild(piece);

        if (moveToAnimate && moveToAnimate.to === key && PEG_MAP.has(moveToAnimate.from)) {
            pieceToAnimate = piece;
        }
    });

    if (pieceToAnimate) {
        piecesLayer.appendChild(pieceToAnimate);
        animatePieceAlongPath(pieceToAnimate, fxLayer, moveToAnimate);
    }

    if (hideMoves && selectedCoords && isMyTurn) {
        for (const key of PEG_MAP.keys()) {
            if (boardState[key]) continue;
            const { q, r } = keyToCoord(key);
            const { x, y } = axialToPixel(q, r);
            const target = createSvgElement("circle", {
                cx: x.toFixed(1),
                cy: y.toFixed(1),
                r: pieceRadius * 0.85,
                fill: "transparent",
                class: "peg-interactive",
                role: "button",
                tabindex: "0",
                "aria-label": `Empty hole ${key}`
            });
            target.dataset.coords = key;
            target.dataset.hiddenTarget = "true";
            highlightsLayer.appendChild(target);
        }
    }
}

export function renderPlayerRoster(gameState, currentUid) {
    const roster = document.getElementById("player-roster");
    roster.innerHTML = "";

    const isOffline = Boolean(gameState.isOffline);
    const activeColors = getActiveColors(gameState.maxPlayers);
    const playersByColor = new Map(gameState.players.map((p) => [p.color, p]));
    const explicitHostExists = gameState.players.some((p) => p.isHost);

    activeColors.forEach((color) => {
        const player = playersByColor.get(color);
        const palette = COLOR_PALETTE[color];
        const isCurrentTurn = gameState.status === "in-progress" && gameState.turn === color;
        const isMe = !isOffline && player && player.userId === currentUid;
        const isHostSeat = !isOffline && player && (
            explicitHostExists ? Boolean(player.isHost) : gameState.players[0]?.userId === player.userId
        );

        const li = document.createElement("li");
        li.className = "roster-item";
        if (isCurrentTurn) li.classList.add("is-active-turn");
        if (!player) li.classList.add("is-empty");

        const left = document.createElement("div");
        left.className = "roster-left";

        const swatch = document.createElement("span");
        swatch.className = "color-swatch";
        swatch.style.backgroundColor = palette.swatch;

        const name = document.createElement("span");
        name.textContent = palette.label;

        left.append(swatch, name);

        if (isHostSeat) {
            const crown = document.createElement("span");
            crown.className = "host-crown";
            crown.textContent = "★";
            crown.title = "Room Host";
            left.appendChild(crown);
        }

        const tag = document.createElement("span");
        tag.className = "roster-tag";
        if (!player) {
            tag.textContent = "Open";
        } else if (isOffline && isCurrentTurn) {
            tag.textContent = "Turn";
            tag.classList.add("turn-tag");
        } else if (isOffline) {
            tag.textContent = "Local";
        } else if (isCurrentTurn && isMe) {
            tag.textContent = "Your Turn";
            tag.classList.add("turn-tag");
        } else if (isCurrentTurn) {
            tag.textContent = "Playing";
            tag.classList.add("turn-tag");
        } else if (isMe) {
            tag.textContent = "You";
            tag.classList.add("you-tag");
        } else {
            tag.textContent = "Ready";
        }

        li.append(left, tag);
        roster.appendChild(li);
    });
}

export function renderGameView(gameState, { gameId, currentUid, selectedCoords, moveToAnimate }) {
    document.getElementById("game-lobby").classList.add("hidden");
    document.getElementById("game-board-container").classList.remove("hidden");

    const isOffline = Boolean(gameState.isOffline);

    if (gameId && !isOffline) {
        document.getElementById("current-game-id").textContent = gameId;
        document.getElementById("game-id-display").classList.remove("hidden");
    } else {
        document.getElementById("game-id-display").classList.add("hidden");
    }

    const amHost = isOffline || isUserHost(gameState, currentUid);
    const hideMoves = Boolean(gameState.hideMoves);

    const hideControl = document.getElementById("host-hide-moves-control");
    hideControl.classList.toggle("hidden", !amHost);
    hideControl.title = isOffline
        ? "Hide move hints on this device"
        : "Host setting: hide move hints for all players";
    document.getElementById("hide-moves-toggle").checked = hideMoves;
    document.getElementById("guest-hints-badge").classList.toggle("hidden", amHost || !hideMoves);

    const myColor = isOffline ? null : getPlayerColor(gameState, currentUid);
    const badge = document.getElementById("game-status-badge");
    const turnHeading = document.getElementById("current-turn-display");
    badge.className = `status-badge status-${isOffline && gameState.status === "in-progress" ? "offline" : gameState.status}`;

    if (gameState.status === "waiting") {
        const needed = Math.max(0, gameState.maxPlayers - gameState.players.length);
        badge.textContent = "Waiting";
        turnHeading.textContent = needed === 1
            ? "Waiting for 1 more player..."
            : `Waiting for ${needed} more players...`;
    } else if (gameState.status === "finished" && gameState.winner) {
        const winnerName = COLOR_PALETTE[gameState.winner]?.label || gameState.winner;
        badge.textContent = "Finished";
        turnHeading.textContent = `${winnerName} wins!`;
    } else if (isOffline) {
        const turnName = COLOR_PALETTE[gameState.turn]?.label || gameState.turn;
        badge.textContent = "Offline · 1 Device";
        turnHeading.textContent = `${turnName}'s Turn`;
    } else {
        const turnName = COLOR_PALETTE[gameState.turn]?.label || gameState.turn;
        badge.textContent = myColor ? "In Progress" : "Spectating";
        turnHeading.textContent = myColor && gameState.turn === myColor
            ? `Your Turn (${turnName})`
            : `${turnName}'s Turn`;
    }

    document.getElementById("move-counter-display").textContent = String(gameState.moveHistory.length);
    renderPlayerRoster(gameState, currentUid);
    renderBoard(gameState, { currentUid, selectedCoords, moveToAnimate });
}