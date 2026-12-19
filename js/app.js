import { COLOR_PALETTE, getActiveColors } from "./config.js";
import { normalizeRoomCode } from "./room-codes.js";
import {
    initializeBoard,
    calculateMovePaths,
    checkWinCondition
} from "./board-engine.js";
import {
    subscribeAuth,
    signOutGuest,
    createRoom,
    joinRoom,
    subscribeToRoom,
    leaveWaitingRoom,
    submitMove,
    setRoomHideMoves,
    getPlayerColor,
    isUserHost
} from "./firebase-service.js";
import {
    resetBoardCache,
    renderGameView,
    renderBoard,
    renderPathPreview
} from "./renderer.js";
import { initRulesModal, closeRulesModal } from "./rules-i18n.js";
import {
    showToast,
    copyText,
    setUrlGameParam,
    syncOverlayMountPoint,
    showWinScreen,
    hideWinScreen,
    toggleBoardFullscreen,
    updateFullscreenButton
} from "./ui.js";

const state = {
    currentUser: null,
    currentGameId: null,
    gameState: null,
    isOffline: false,
    selectedCoords: null,
    validMovePaths: new Map(),
    unsubscribeRoom: null,
    hasShownWinScreen: false,
    lastAnimatedMoveCount: -1,
    isRoomActionPending: false,
    isMovePending: false,
    hasCheckedInitialUrl: false
};

function setSelectedCoords(coords) {
    state.selectedCoords = coords;
    if (coords && state.gameState) {
        state.validMovePaths = calculateMovePaths(coords, state.gameState.boardState);
    } else {
        state.validMovePaths = new Map();
    }
    renderPathPreview(null);
}

function updateControlsAvailability() {
    const canInteract = Boolean(state.currentUser) && !state.isRoomActionPending;
    document.getElementById("create-game-btn").disabled = !canInteract;
    document.getElementById("join-game-btn").disabled = !canInteract;
}

function handleRoomUpdate(nextState) {
    const previousTurn = state.gameState?.turn;
    state.gameState = nextState;

    if (previousTurn !== nextState.turn || (state.selectedCoords && !nextState.boardState[state.selectedCoords])) {
        setSelectedCoords(null);
    } else if (state.selectedCoords) {
        state.validMovePaths = calculateMovePaths(state.selectedCoords, nextState.boardState);
    }

    let moveToAnimate = null;
    if (state.lastAnimatedMoveCount !== -1 && nextState.moveHistory.length > state.lastAnimatedMoveCount) {
        moveToAnimate = nextState.moveHistory[nextState.moveHistory.length - 1];
    }
    state.lastAnimatedMoveCount = nextState.moveHistory.length;

    renderGameView(nextState, {
        gameId: state.currentGameId,
        currentUid: state.currentUser?.uid,
        selectedCoords: state.selectedCoords,
        moveToAnimate
    });

    if (nextState.status === "finished" && nextState.winner) {
        if (!state.hasShownWinScreen) {
            state.hasShownWinScreen = true;
            showWinScreen(nextState);
        }
    } else {
        hideWinScreen();
    }
}

function startOfflineGame(maxPlayers) {
    if (state.unsubscribeRoom) {
        state.unsubscribeRoom();
        state.unsubscribeRoom = null;
    }

    const activeColors = getActiveColors(maxPlayers);
    const keepHideMoves = Boolean(state.isOffline && state.gameState?.hideMoves);

    state.isOffline = true;
    state.hasCheckedInitialUrl = true;
    state.currentGameId = null;
    state.gameState = null;
    setSelectedCoords(null);
    state.hasShownWinScreen = false;
    state.lastAnimatedMoveCount = -1;
    state.isMovePending = false;
    resetBoardCache();
    setUrlGameParam(null);

    const now = Date.now();
    handleRoomUpdate({
        isOffline: true,
        status: "in-progress",
        players: activeColors.map((color, idx) => ({
            userId: `local-${idx + 1}`,
            color,
            isHost: idx === 0
        })),
        maxPlayers: Number(maxPlayers),
        turn: activeColors[0],
        boardState: initializeBoard(maxPlayers),
        moveHistory: [],
        hideMoves: keepHideMoves,
        createdAt: now,
        startedAt: now,
        finishedAt: null,
        winner: null
    });

    showToast(`Offline ${maxPlayers}-player match started!`, "success");
}

function applyOfflineMove(origin, destination, path) {
    const current = state.gameState;
    if (!current) return;

    const newBoardState = { ...current.boardState };
    const pieceColor = newBoardState[origin];
    if (!pieceColor) return;

    newBoardState[destination] = pieceColor;
    delete newBoardState[origin];

    const hasWon = checkWinCondition(newBoardState, pieceColor);
    let nextTurnColor = current.turn;
    if (!hasWon) {
        const currentIndex = current.players.findIndex((p) => p.color === current.turn);
        const nextIndex = (currentIndex + 1) % current.players.length;
        nextTurnColor = current.players[nextIndex].color;
    }

    const movePath = Array.isArray(path) && path.length >= 2 ? path : [origin, destination];

    handleRoomUpdate({
        ...current,
        boardState: newBoardState,
        turn: nextTurnColor,
        status: hasWon ? "finished" : "in-progress",
        winner: hasWon ? pieceColor : null,
        finishedAt: hasWon ? Date.now() : null,
        moveHistory: [
            ...current.moveHistory,
            {
                from: origin,
                to: destination,
                path: movePath,
                player: current.turn,
                time: Date.now()
            }
        ]
    });
}

function attachRoom(gameId) {
    if (state.unsubscribeRoom) {
        state.unsubscribeRoom();
        state.unsubscribeRoom = null;
    }

    state.isOffline = false;
    state.currentGameId = gameId;
    setSelectedCoords(null);
    state.hasShownWinScreen = false;
    state.lastAnimatedMoveCount = -1;
    resetBoardCache();
    setUrlGameParam(gameId);

    state.unsubscribeRoom = subscribeToRoom(gameId, {
        onUpdate: handleRoomUpdate,
        onDeleted: () => {
            showToast("This game room was closed.", "info");
            leaveGame({ skipCleanup: true });
        },
        onError: () => {
            showToast("Connection lost to game room.", "error");
        }
    });
}

async function handleCreateGame(maxPlayers) {
    if (!state.currentUser || state.isRoomActionPending) return;

    state.isOffline = false;
    state.isRoomActionPending = true;
    updateControlsAvailability();

    try {
        const code = await createRoom(state.currentUser, maxPlayers);
        attachRoom(code);
        showToast(`Room ${code} created! Share the code or link.`, "success");
    } catch (error) {
        console.error("Error creating room:", error);
        showToast(
            error?.code === "PERMISSION_DENIED"
                ? "Permission denied by database rules."
                : "Failed to create game. Please try again.",
            "error"
        );
    } finally {
        state.isRoomActionPending = false;
        updateControlsAvailability();
    }
}

async function handleJoinGame(rawInput, { fromUrl = false } = {}) {
    if (!state.currentUser || state.isRoomActionPending) return;

    const gameId = normalizeRoomCode(rawInput);
    if (!gameId) {
        showToast("Enter a 6-character room code (or paste an invite link).", "error");
        if (fromUrl) setUrlGameParam(null);
        return;
    }

    state.isOffline = false;
    state.isRoomActionPending = true;
    updateControlsAvailability();

    try {
        const result = await joinRoom(gameId, state.currentUser);
        if (result.status === "not-found") {
            showToast(`Room ${gameId} not found or already closed.`, "error");
            if (fromUrl) setUrlGameParam(null);
            return;
        }

        if (result.status === "joined") {
            showToast(`Joined ${gameId} as ${COLOR_PALETTE[result.color].label}!`, "success");
        } else if (result.status === "rejoined") {
            showToast(`Rejoined room ${gameId}.`, "info");
        } else {
            showToast(`Room ${gameId} is full or in progress — spectating.`, "info");
        }

        document.getElementById("game-id-input").value = "";
        attachRoom(gameId);
    } catch (error) {
        console.error("Error joining room:", error);
        showToast(
            error?.code === "PERMISSION_DENIED"
                ? "Permission denied by database rules."
                : "Could not connect to room. Please try again.",
            "error"
        );
    } finally {
        state.isRoomActionPending = false;
        updateControlsAvailability();
    }
}

async function leaveGame({ skipCleanup = false } = {}) {
    const gameIdToLeave = state.currentGameId;
    const wasOffline = state.isOffline;
    const snapshot = state.gameState;

    if (state.unsubscribeRoom) {
        state.unsubscribeRoom();
        state.unsubscribeRoom = null;
    }

    if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
    }

    state.isOffline = false;
    state.currentGameId = null;
    state.gameState = null;
    setSelectedCoords(null);
    state.hasShownWinScreen = false;
    state.lastAnimatedMoveCount = -1;
    state.isMovePending = false;
    resetBoardCache();
    setUrlGameParam(null);

    hideWinScreen();
    document.getElementById("game-board-container").classList.add("hidden");
    document.getElementById("game-lobby").classList.remove("hidden");
    document.getElementById("game-id-display").classList.add("hidden");

    if (!wasOffline && !skipCleanup && gameIdToLeave && state.currentUser && snapshot?.status === "waiting") {
        try {
            await leaveWaitingRoom(gameIdToLeave, state.currentUser.uid);
        } catch (error) {
            console.error("Failed to clean up waiting room:", error);
        }
    }
}

async function handleBoardActivation(target) {
    const { gameState, currentUser, currentGameId, isOffline } = state;
    if (!gameState || gameState.status !== "in-progress" || state.isMovePending) return;
    if (!isOffline && !currentUser) return;

    const activeColor = isOffline ? gameState.turn : getPlayerColor(gameState, currentUser.uid);
    if (!activeColor || activeColor !== gameState.turn) return;

    const coords = target.dataset?.coords;
    if (!coords) return;

    if (target.classList.contains("game-piece")) {
        if (gameState.boardState[coords] === activeColor) {
            setSelectedCoords(state.selectedCoords === coords ? null : coords);
            renderBoard(gameState, {
                currentUid: currentUser?.uid,
                selectedCoords: state.selectedCoords
            });
        }
        return;
    }

    if (
        state.selectedCoords &&
        (target.classList.contains("move-highlight") ||
         target.classList.contains("peg") ||
         target.dataset.hiddenTarget === "true")
    ) {
        const movePath = state.validMovePaths.get(coords);
        if (!movePath) return;

        const origin = state.selectedCoords;
        setSelectedCoords(null);

        if (isOffline) {
            applyOfflineMove(origin, coords, movePath);
            return;
        }

        state.isMovePending = true;

        try {
            await submitMove(currentGameId, gameState, origin, coords, movePath);
        } catch (error) {
            console.error("Failed to submit move:", error);
            showToast("Move failed to sync. Please retry.", "error");
        } finally {
            state.isMovePending = false;
        }
    }
}

function handleBoardHoverStart(target) {
    if (!state.gameState || state.gameState.hideMoves || !state.selectedCoords) return;
    if (!target.classList?.contains("move-highlight")) return;

    const coords = target.dataset?.coords;
    const path = coords ? state.validMovePaths.get(coords) : null;
    renderPathPreview(path || null);
}

function handleBoardHoverEnd(target) {
    if (target.classList?.contains("move-highlight")) {
        renderPathPreview(null);
    }
}

function checkPendingUrlJoin() {
    if (state.hasCheckedInitialUrl || !state.currentUser) return;
    state.hasCheckedInitialUrl = true;

    const rawGame = new URLSearchParams(window.location.search).get("game");
    if (rawGame) {
        handleJoinGame(rawGame, { fromUrl: true });
    }
}

function bindEvents() {
    initRulesModal();

    document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") return;
        const closedModal = closeRulesModal();
        if (!closedModal && state.selectedCoords && state.gameState) {
            setSelectedCoords(null);
            renderBoard(state.gameState, {
                currentUid: state.currentUser?.uid,
                selectedCoords: null
            });
        }
    });

    document.getElementById("new-session-btn").addEventListener("click", async () => {
        if (state.currentGameId) {
            await leaveGame();
        }
        try {
            await signOutGuest();
            showToast("Generating a new guest ID...", "info");
        } catch (error) {
            console.error("Failed to reset session:", error);
            showToast("Could not reset guest ID.", "error");
        }
    });

    document.getElementById("create-game-btn").addEventListener("click", () => {
        const count = parseInt(document.getElementById("player-count-select").value, 10);
        handleCreateGame(count);
    });

    document.getElementById("offline-game-btn").addEventListener("click", () => {
        const count = parseInt(document.getElementById("offline-player-count-select").value, 10);
        startOfflineGame(count);
    });

    const gameIdInput = document.getElementById("game-id-input");
    document.getElementById("join-game-btn").addEventListener("click", () => {
        handleJoinGame(gameIdInput.value);
    });
    gameIdInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
            document.getElementById("join-game-btn").click();
        }
    });

    document.getElementById("leave-game-btn").addEventListener("click", () => leaveGame());

    document.getElementById("copy-code-btn").addEventListener("click", () => {
        if (!state.currentGameId) return;
        copyText(state.currentGameId, `Code ${state.currentGameId} copied!`);
    });

    document.getElementById("copy-link-btn").addEventListener("click", () => {
        if (!state.currentGameId) return;
        const url = `${window.location.origin}${window.location.pathname}?game=${encodeURIComponent(state.currentGameId)}`;
        copyText(url, "Invite link copied!");
    });

    document.getElementById("hide-moves-toggle").addEventListener("change", async (event) => {
        if (!state.gameState) return;

        if (state.isOffline) {
            const nextVal = event.target.checked;
            state.gameState = { ...state.gameState, hideMoves: nextVal };
            if (nextVal) renderPathPreview(null);
            renderBoard(state.gameState, {
                currentUid: state.currentUser?.uid,
                selectedCoords: state.selectedCoords
            });
            showToast(
                nextVal ? "Move hints hidden." : "Move hints visible.",
                "info"
            );
            return;
        }

        if (!state.currentGameId || !isUserHost(state.gameState, state.currentUser?.uid)) {
            event.target.checked = Boolean(state.gameState?.hideMoves);
            return;
        }

        const nextVal = event.target.checked;
        try {
            await setRoomHideMoves(state.currentGameId, nextVal);
            showToast(
                nextVal ? "Move hints hidden for all players." : "Move hints visible for all players.",
                "info"
            );
        } catch (error) {
            console.error("Failed to update hideMoves:", error);
            event.target.checked = Boolean(state.gameState?.hideMoves);
            showToast("Could not update hint setting.", "error");
        }
    });

    const boardSvg = document.getElementById("chinese-checkers-board");
    boardSvg.addEventListener("click", (event) => handleBoardActivation(event.target));
    boardSvg.addEventListener("mouseover", (event) => handleBoardHoverStart(event.target));
    boardSvg.addEventListener("mouseout", (event) => handleBoardHoverEnd(event.target));
    boardSvg.addEventListener("focusin", (event) => handleBoardHoverStart(event.target));
    boardSvg.addEventListener("focusout", (event) => handleBoardHoverEnd(event.target));
    boardSvg.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            handleBoardActivation(event.target);
        }
    });

    document.getElementById("fullscreen-board-btn").addEventListener("click", toggleBoardFullscreen);
    document.addEventListener("fullscreenchange", () => {
        syncOverlayMountPoint();
        updateFullscreenButton();
    });

    document.getElementById("play-again-btn").addEventListener("click", () => {
        const count = state.gameState ? state.gameState.maxPlayers : 6;
        const wasOffline = state.isOffline;
        hideWinScreen();
        if (wasOffline) {
            startOfflineGame(count);
        } else {
            handleCreateGame(count);
        }
    });

    document.getElementById("leave-game-win-btn").addEventListener("click", () => {
        hideWinScreen();
        leaveGame();
    });
}

function bootstrap() {
    bindEvents();

    subscribeAuth({
        onMissingFirebase: () => {
            document.getElementById("user-info").textContent = "Firebase Error";
            document.getElementById("auth-dot").classList.add("error");
        },
        onUser: (user) => {
            state.currentUser = user;
            const shortId = user.uid.substring(0, 8);
            document.getElementById("user-info").textContent = `Guest ${shortId}`;
            document.getElementById("user-uid").textContent = shortId;
            document.getElementById("auth-dot").classList.remove("error");
            document.getElementById("auth-dot").classList.add("connected");
            document.getElementById("new-session-btn").classList.remove("hidden");
            updateControlsAvailability();
            checkPendingUrlJoin();
        },
        onSignedOut: () => {
            state.currentUser = null;
            document.getElementById("user-info").textContent = "Connecting...";
            document.getElementById("user-uid").textContent = "Connecting...";
            document.getElementById("auth-dot").classList.remove("connected");
            document.getElementById("new-session-btn").classList.add("hidden");
            updateControlsAvailability();
        },
        onAuthError: () => {
            document.getElementById("user-info").textContent = "Auth Failed";
            document.getElementById("auth-dot").classList.add("error");
            showToast("Unable to connect to game server.", "error");
        }
    });
}

bootstrap();