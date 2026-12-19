import { COLOR_PALETTE } from "./config.js";

export function showToast(message, type = "info") {
    const container = document.getElementById("toast-container");
    if (!container) return;

    const toast = document.createElement("div");
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(() => {
        toast.style.opacity = "0";
        toast.style.transform = "translateY(8px)";
        toast.style.transition = "opacity 0.25s ease, transform 0.25s ease";
        setTimeout(() => toast.remove(), 260);
    }, 3400);
}

export async function copyText(text, successMessage) {
    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(text);
        } else {
            const textArea = document.createElement("textarea");
            textArea.value = text;
            textArea.style.position = "fixed";
            textArea.style.opacity = "0";
            document.body.appendChild(textArea);
            textArea.select();
            document.execCommand("copy");
            textArea.remove();
        }
        showToast(successMessage, "success");
    } catch (error) {
        console.error("Copy failed:", error);
        showToast("Could not copy automatically — please copy manually.", "error");
    }
}

export function formatDuration(startedAt, endedAt) {
    if (!startedAt) return "Unknown";
    const totalSeconds = Math.max(0, Math.floor(((endedAt || Date.now()) - startedAt) / 1000));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    if (minutes === 0) return `${seconds}s`;
    return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
}

export function setUrlGameParam(gameId) {
    const url = new URL(window.location.href);
    if (gameId) {
        url.searchParams.set("game", gameId);
    } else {
        url.searchParams.delete("game");
    }
    window.history.replaceState({}, "", url.toString());
}

/**
 * Ensures modals and toasts stay visible when the board enters Fullscreen mode.
 */
export function syncOverlayMountPoint() {
    const modalParent = document.fullscreenElement || document.querySelector(".app-main") || document.body;
    ["rules-modal-overlay", "win-screen-overlay"].forEach((id) => {
        const el = document.getElementById(id);
        if (el && el.parentElement !== modalParent) {
            modalParent.appendChild(el);
        }
    });

    const toastParent = document.fullscreenElement || document.body;
    const toastContainer = document.getElementById("toast-container");
    if (toastContainer && toastContainer.parentElement !== toastParent) {
        toastParent.appendChild(toastContainer);
    }
}

function triggerConfetti() {
    if (typeof window.confetti !== "function") return;

    const base = {
        zIndex: 10001,
        colors: ["#ef4444", "#22c55e", "#facc15", "#3b82f6", "#a855f7", "#f8fafc"]
    };

    window.confetti({ ...base, particleCount: 90, spread: 70, origin: { x: 0.5, y: 0.2 } });
    setTimeout(() => window.confetti({ ...base, particleCount: 70, angle: 60, spread: 55, origin: { x: 0, y: 0.55 } }), 200);
    setTimeout(() => window.confetti({ ...base, particleCount: 70, angle: 120, spread: 55, origin: { x: 1, y: 0.55 } }), 380);
    setTimeout(() => window.confetti({ ...base, particleCount: 110, spread: 95, origin: { x: 0.5, y: 0.5 } }), 620);
}

export function showWinScreen(gameState) {
    syncOverlayMountPoint();
    const overlay = document.getElementById("win-screen-overlay");
    if (!overlay || !gameState.winner) return;

    const palette = COLOR_PALETTE[gameState.winner] || { label: gameState.winner, swatch: "#f59e0b" };
    document.getElementById("winner-color").textContent = palette.label;
    document.getElementById("winner-dot").style.backgroundColor = palette.swatch;
    document.getElementById("moves-count").textContent = String(gameState.moveHistory.length);
    document.getElementById("duration-text").textContent = formatDuration(
        gameState.startedAt || gameState.createdAt,
        gameState.finishedAt
    );

    overlay.classList.remove("hidden");
    triggerConfetti();
}

export function hideWinScreen() {
    document.getElementById("win-screen-overlay")?.classList.add("hidden");
}

export function toggleBoardFullscreen() {
    const container = document.getElementById("game-board-container");
    if (!document.fullscreenEnabled) {
        showToast("Fullscreen is not supported in this browser.", "info");
        return;
    }

    if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
    } else {
        container.requestFullscreen().catch(() => {
            showToast("Unable to enter fullscreen mode.", "error");
        });
    }
}

export function updateFullscreenButton() {
    const btn = document.getElementById("fullscreen-board-btn");
    if (!btn) return;
    if (document.fullscreenElement) {
        btn.textContent = "✕";
        btn.title = "Exit Fullscreen";
    } else {
        btn.textContent = "⛶";
        btn.title = "Enter Fullscreen";
    }
}