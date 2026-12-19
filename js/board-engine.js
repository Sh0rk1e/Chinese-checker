import {
    BOARD_GEOMETRY,
    DIRECTIONS,
    INITIAL_POSITIONS,
    WIN_POSITIONS,
    getActiveColors
} from "./config.js";

export const coordKey = (q, r) => `${q},${r}`;

export function keyToCoord(key) {
    const [q, r] = key.split(",").map(Number);
    return { q, r };
}

export function hexDistance(keyA, keyB) {
    const a = keyToCoord(keyA);
    const b = keyToCoord(keyB);
    const dq = b.q - a.q;
    const dr = b.r - a.r;
    const ds = -(a.q + a.r) - (-(b.q + b.r));
    return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(ds));
}

export function axialToPixel(q, r) {
    const { size, centerX, centerY } = BOARD_GEOMETRY;
    return {
        x: size * (1.5 * q) + centerX,
        y: size * ((Math.sqrt(3) / 2) * q + Math.sqrt(3) * r) + centerY
    };
}

/**
 * Generates the standard 121-hole Chinese Checkers star.
 * A hex (q, r, s = -q - r) belongs to the star iff at least two of |q|, |r|, |s| are <= 4.
 */
function generatePegMap() {
    const map = new Map();
    for (let q = -8; q <= 8; q++) {
        for (let r = -8; r <= 8; r++) {
            const s = -q - r;
            const withinFour = (Math.abs(q) <= 4 ? 1 : 0)
                             + (Math.abs(r) <= 4 ? 1 : 0)
                             + (Math.abs(s) <= 4 ? 1 : 0);
            if (withinFour >= 2) {
                map.set(coordKey(q, r), { q, r });
            }
        }
    }
    return map;
}

export const PEG_MAP = generatePegMap();

export function isValidPeg(key) {
    return PEG_MAP.has(key);
}

export function initializeBoard(maxPlayers) {
    const boardState = {};
    getActiveColors(maxPlayers).forEach((color) => {
        (INITIAL_POSITIONS[color] || []).forEach((key) => {
            boardState[key] = color;
        });
    });
    return boardState;
}

/**
 * Computes a Map<destinationKey, pathArray> of all valid moves from startKey.
 * Each pathArray is [startKey, hop1, hop2, ..., destinationKey].
 * BFS guarantees the shortest hop chain for every reachable hole.
 */
export function calculateMovePaths(startKey, boardState) {
    const paths = new Map();
    const hopPaths = new Map([[startKey, [startKey]]]);
    const startCoord = keyToCoord(startKey);
    const maxSpan = BOARD_GEOMETRY.maxLongJumpSpan;

    // 1. Adjacent single-step moves
    DIRECTIONS.forEach((dir) => {
        const neighborKey = coordKey(startCoord.q + dir.q, startCoord.r + dir.r);
        if (isValidPeg(neighborKey) && !boardState[neighborKey]) {
            paths.set(neighborKey, [startKey, neighborKey]);
        }
    });

    // 2. BFS jump chains (standard hops + symmetric long jumps)
    const hopQueue = [startKey];

    while (hopQueue.length > 0) {
        const currentKey = hopQueue.shift();
        const currentCoord = keyToCoord(currentKey);
        const currentPath = hopPaths.get(currentKey);

        DIRECTIONS.forEach((dir) => {
            for (let span = 1; span <= maxSpan; span++) {
                const jumpedKey = coordKey(currentCoord.q + dir.q * span, currentCoord.r + dir.r * span);
                const landingKey = coordKey(currentCoord.q + dir.q * 2 * span, currentCoord.r + dir.r * 2 * span);

                if (
                    boardState[jumpedKey] &&
                    jumpedKey !== startKey &&
                    isValidPeg(landingKey) &&
                    !boardState[landingKey] &&
                    !hopPaths.has(landingKey)
                ) {
                    let pathClear = true;

                    for (let k = 1; k < span; k++) {
                        const betweenKey = coordKey(currentCoord.q + dir.q * k, currentCoord.r + dir.r * k);
                        if (!isValidPeg(betweenKey) || (betweenKey !== startKey && boardState[betweenKey])) {
                            pathClear = false;
                            break;
                        }
                    }

                    if (pathClear) {
                        for (let k = span + 1; k < 2 * span; k++) {
                            const betweenKey = coordKey(currentCoord.q + dir.q * k, currentCoord.r + dir.r * k);
                            if (!isValidPeg(betweenKey) || (betweenKey !== startKey && boardState[betweenKey])) {
                                pathClear = false;
                                break;
                            }
                        }
                    }

                    if (pathClear) {
                        const nextPath = [...currentPath, landingKey];
                        hopPaths.set(landingKey, nextPath);
                        if (!paths.has(landingKey)) {
                            paths.set(landingKey, nextPath);
                        }
                        hopQueue.push(landingKey);
                    }
                }
            }
        });
    }

    paths.delete(startKey);
    return paths;
}

export function calculateValidMoves(startKey, boardState) {
    return Array.from(calculateMovePaths(startKey, boardState).keys());
}

export function checkWinCondition(boardState, color) {
    return WIN_POSITIONS[color].every((key) => boardState[key] === color);
}