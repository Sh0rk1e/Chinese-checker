import {
    ref,
    update,
    onValue,
    get,
    runTransaction
} from "https://www.gstatic.com/firebasejs/9.22.0/firebase-database.js";
import {
    signInAnonymously,
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/9.22.0/firebase-auth.js";

import { db, auth, ROOM_CODE_LENGTH, getActiveColors } from "./config.js";
import { generateRoomCode } from "./room-codes.js";
import { initializeBoard, checkWinCondition } from "./board-engine.js";

export function normalizeArray(val) {
    if (!val) return [];
    return Array.isArray(val) ? val : Object.values(val);
}

function normalizeMoveHistory(rawHistory) {
    return normalizeArray(rawHistory).map((entry) => ({
        ...entry,
        path: entry?.path ? normalizeArray(entry.path) : null
    }));
}

export function getPlayerColor(gameState, uid) {
    if (!gameState || !uid) return null;
    const players = normalizeArray(gameState.players);
    return players.find((p) => p.userId === uid)?.color || null;
}

export function isUserHost(gameState, uid) {
    if (!gameState || !uid) return false;
    const players = normalizeArray(gameState.players);
    const me = players.find((p) => p.userId === uid);
    if (!me) return false;
    if (players.some((p) => p.isHost)) {
        return Boolean(me.isHost);
    }
    return players[0]?.userId === uid;
}

export function subscribeAuth({ onUser, onSignedOut, onAuthError, onMissingFirebase }) {
    if (!auth || !db) {
        onMissingFirebase?.();
        return () => {};
    }

    return onAuthStateChanged(auth, (user) => {
        if (user) {
            onUser(user);
        } else {
            onSignedOut();
            signInAnonymously(auth).catch((error) => {
                console.error("Anonymous sign-in failed:", error);
                onAuthError(error);
            });
        }
    });
}

export async function signOutGuest() {
    if (!auth) throw new Error("Firebase Auth not initialized.");
    await signOut(auth);
}

async function reserveShortRoom(initialGameState, maxAttempts = 12) {
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const code = generateRoomCode(ROOM_CODE_LENGTH);
        const gameRef = ref(db, `games/${code}`);

        const result = await runTransaction(
            gameRef,
            (current) => {
                if (current !== null) return;
                return { ...initialGameState, roomCode: code };
            },
            { applyLocally: false }
        );

        if (result.committed) {
            return code;
        }
    }
    throw new Error("Could not allocate a unique room code.");
}

export async function createRoom(user, maxPlayers = 6) {
    const activeColors = getActiveColors(maxPlayers);
    const initialGameState = {
        status: "waiting",
        players: [{ userId: user.uid, color: activeColors[0], isHost: true }],
        maxPlayers: Number(maxPlayers),
        turn: activeColors[0],
        boardState: initializeBoard(maxPlayers),
        moveHistory: [],
        hideMoves: false,
        createdAt: Date.now()
    };

    return reserveShortRoom(initialGameState);
}

export async function joinRoom(gameId, user) {
    const gameRef = ref(db, `games/${gameId}`);
    const existingSnap = await get(gameRef);

    if (!existingSnap.exists()) {
        return { status: "not-found", color: null };
    }

    const existingData = existingSnap.val();
    const existingPlayers = normalizeArray(existingData.players);
    const alreadySeated = existingPlayers.find((p) => p.userId === user.uid);

    if (alreadySeated) {
        return { status: "rejoined", color: alreadySeated.color };
    }

    if (existingData.status !== "waiting" || existingPlayers.length >= existingData.maxPlayers) {
        return { status: "spectating", color: null };
    }

    const txResult = await runTransaction(
        gameRef,
        (gameData) => {
            if (gameData === null) return null;

            const players = normalizeArray(gameData.players);
            if (players.some((p) => p.userId === user.uid)) {
                return;
            }
            if (gameData.status !== "waiting" || players.length >= gameData.maxPlayers) {
                return;
            }

            const activeColors = getActiveColors(gameData.maxPlayers);
            const takenColors = new Set(players.map((p) => p.color));
            const nextColor = activeColors.find((c) => !takenColors.has(c));
            if (!nextColor) return;

            players.push({ userId: user.uid, color: nextColor });
            gameData.players = players;

            if (players.length >= gameData.maxPlayers) {
                gameData.status = "in-progress";
                gameData.startedAt = Date.now();
                if (!players.some((p) => p.color === gameData.turn)) {
                    gameData.turn = players[0].color;
                }
            }

            return gameData;
        },
        { applyLocally: false }
    );

    if (!txResult.snapshot.exists()) {
        return { status: "not-found", color: null };
    }

    const finalPlayers = normalizeArray(txResult.snapshot.val().players);
    const mySeat = finalPlayers.find((p) => p.userId === user.uid);

    if (mySeat) {
        return { status: "joined", color: mySeat.color };
    }
    return { status: "spectating", color: null };
}

export function subscribeToRoom(gameId, { onUpdate, onDeleted, onError }) {
    const gameRef = ref(db, `games/${gameId}`);
    return onValue(
        gameRef,
        (snapshot) => {
            if (snapshot.exists()) {
                const raw = snapshot.val();
                onUpdate({
                    ...raw,
                    players: normalizeArray(raw.players),
                    moveHistory: normalizeMoveHistory(raw.moveHistory),
                    boardState: raw.boardState || {},
                    hideMoves: Boolean(raw.hideMoves)
                });
            } else {
                onDeleted?.();
            }
        },
        (error) => {
            console.error("Room listener error:", error);
            onError?.(error);
        }
    );
}

export async function leaveWaitingRoom(gameId, uid) {
    const gameRef = ref(db, `games/${gameId}`);
    await runTransaction(
        gameRef,
        (gameData) => {
            if (!gameData || gameData.status !== "waiting") return;
            const players = normalizeArray(gameData.players);
            const remaining = players.filter((p) => p.userId !== uid);
            if (remaining.length === players.length) return;
            if (remaining.length === 0) {
                return null;
            }
            if (!remaining.some((p) => p.isHost)) {
                remaining[0] = { ...remaining[0], isHost: true };
            }
            gameData.players = remaining;
            if (!remaining.some((p) => p.color === gameData.turn)) {
                gameData.turn = remaining[0].color;
            }
            return gameData;
        },
        { applyLocally: false }
    );
}

export async function submitMove(gameId, gameState, origin, destination, path = null) {
    const newBoardState = { ...gameState.boardState };
    const pieceColor = newBoardState[origin];
    if (!pieceColor) return;

    newBoardState[destination] = pieceColor;
    delete newBoardState[origin];

    const hasWon = checkWinCondition(newBoardState, pieceColor);
    const status = hasWon ? "finished" : "in-progress";
    const winner = hasWon ? pieceColor : null;

    let nextTurnColor = gameState.turn;
    if (!hasWon) {
        const currentIndex = gameState.players.findIndex((p) => p.color === gameState.turn);
        const nextIndex = (currentIndex + 1) % gameState.players.length;
        nextTurnColor = gameState.players[nextIndex].color;
    }

    const movePath = Array.isArray(path) && path.length >= 2 ? path : [origin, destination];

    const moveHistory = [
        ...gameState.moveHistory,
        {
            from: origin,
            to: destination,
            path: movePath,
            player: gameState.turn,
            time: Date.now()
        }
    ];

    await update(ref(db, `games/${gameId}`), {
        boardState: newBoardState,
        turn: nextTurnColor,
        status,
        winner,
        finishedAt: hasWon ? Date.now() : null,
        moveHistory
    });
}

export async function setRoomHideMoves(gameId, hideMoves) {
    await update(ref(db, `games/${gameId}`), { hideMoves: Boolean(hideMoves) });
}