import { initializeApp } from "https://www.gstatic.com/firebasejs/9.22.0/firebase-app.js";
import { getDatabase } from "https://www.gstatic.com/firebasejs/9.22.0/firebase-database.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/9.22.0/firebase-auth.js";

const firebaseConfig = {
    apiKey: "AIzaSyCRloUJSnAw5y0djtowJibjPtyaf64_ixk",
    authDomain: "chinese-checkers-65c45.firebaseapp.com",
    projectId: "chinese-checkers-65c45",
    storageBucket: "chinese-checkers-65c45.firebasestorage.app",
    messagingSenderId: "778537259594",
    appId: "1:778537259594:web:d388a3173b68bf4c34ccb3",
    measurementId: "G-XRE1NGCMLG"
};

let db = null;
let auth = null;

try {
    const app = initializeApp(firebaseConfig);
    db = getDatabase(app);
    auth = getAuth(app);
} catch (error) {
    console.error("Firebase initialization failed:", error);
}

export { db, auth };

export const SVG_NS = "http://www.w3.org/2000/svg";

// Unambiguous room-code alphabet (excludes 0, O, 1, I, L)
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const ROOM_CODE_LENGTH = 6;
export const SHORT_CODE_REGEX = /^[A-Z0-9]{6}$/;
export const LEGACY_PUSH_ID_REGEX = /^-[A-Za-z0-9_-]{15,30}$/;

export const PLAYER_COLORS = ["red", "green", "yellow", "blue", "black", "white"];

export const COLOR_PALETTE = {
    red:    { label: "Red",    swatch: "#ef4444", stops: ["#ff8a8a", "#e74c3c", "#991b1b"], triangle: "#ef4444" },
    green:  { label: "Green",  swatch: "#22c55e", stops: ["#86efac", "#22c55e", "#166534"], triangle: "#22c55e" },
    yellow: { label: "Yellow", swatch: "#facc15", stops: ["#fef08a", "#eab308", "#a16207"], triangle: "#facc15" },
    blue:   { label: "Blue",   swatch: "#3b82f6", stops: ["#93c5fd", "#3b82f6", "#1d4ed8"], triangle: "#3b82f6" },
    black:  { label: "Black",  swatch: "#475569", stops: ["#94a3b8", "#334155", "#0f172a"], triangle: "#64748b" },
    white:  { label: "White",  swatch: "#f1f5f9", stops: ["#ffffff", "#e2e8f0", "#94a3b8"], triangle: "#cbd5e1" }
};

export function getActiveColors(maxPlayers) {
    switch (Number(maxPlayers)) {
        case 2:
            return ["red", "green"];
        case 3:
            return ["red", "yellow", "black"];
        case 4:
            return ["red", "green", "blue", "yellow"];
        case 6:
        default:
            return [...PLAYER_COLORS];
    }
}

export const INITIAL_POSITIONS = {
    red:    ["1,-5", "2,-5", "3,-5", "4,-5", "2,-6", "3,-6", "4,-6", "3,-7", "4,-7", "4,-8"],
    green:  ["-1,5", "-2,5", "-3,5", "-4,5", "-2,6", "-3,6", "-4,6", "-3,7", "-4,7", "-4,8"],
    yellow: ["1,4", "2,4", "3,4", "4,4", "2,3", "3,3", "4,3", "3,2", "4,2", "4,1"],
    blue:   ["-1,-4", "-2,-4", "-3,-4", "-4,-4", "-2,-3", "-3,-3", "-4,-3", "-3,-2", "-4,-2", "-4,-1"],
    black:  ["-5,1", "-5,2", "-5,3", "-5,4", "-6,2", "-6,3", "-6,4", "-7,3", "-7,4", "-8,4"],
    white:  ["5,-1", "5,-2", "5,-3", "5,-4", "6,-2", "6,-3", "6,-4", "7,-3", "7,-4", "8,-4"]
};

export const HOME_CORNER_HEXES = {
    red:    [[1, -5], [4, -5], [4, -8]],
    green:  [[-1, 5], [-4, 5], [-4, 8]],
    yellow: [[1, 4],  [4, 1],  [4, 4]],
    blue:   [[-1, -4], [-4, -1], [-4, -4]],
    black:  [[-5, 1], [-5, 4], [-8, 4]],
    white:  [[5, -1], [5, -4], [8, -4]]
};

export const WIN_POSITIONS = {
    red:    INITIAL_POSITIONS.green,
    green:  INITIAL_POSITIONS.red,
    yellow: INITIAL_POSITIONS.blue,
    blue:   INITIAL_POSITIONS.yellow,
    black:  INITIAL_POSITIONS.white,
    white:  INITIAL_POSITIONS.black
};

// Matches SVG viewBox="0 0 1120 990"
export const BOARD_GEOMETRY = {
    size: 40,
    centerX: 560,
    centerY: 495,
    pegRadius: 10,
    pieceRadius: 25,
    maxLongJumpSpan: 4
};

export const DIRECTIONS = [
    { q: 1, r: 0 }, { q: 1, r: -1 }, { q: 0, r: -1 },
    { q: -1, r: 0 }, { q: -1, r: 1 }, { q: 0, r: 1 }
];