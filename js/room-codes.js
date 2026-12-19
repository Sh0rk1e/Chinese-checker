import {
    ROOM_CODE_ALPHABET,
    ROOM_CODE_LENGTH,
    SHORT_CODE_REGEX,
    LEGACY_PUSH_ID_REGEX
} from "./config.js";

/**
 * Generates an unambiguous uppercase room code using crypto randomness
 * with rejection sampling to avoid modulo bias.
 */
export function generateRoomCode(length = ROOM_CODE_LENGTH) {
    const alphabetLen = ROOM_CODE_ALPHABET.length;
    let code = "";

    if (window.crypto?.getRandomValues) {
        const maxValid = 256 - (256 % alphabetLen);
        const buf = new Uint8Array(length * 2);
        while (code.length < length) {
            window.crypto.getRandomValues(buf);
            for (let i = 0; i < buf.length && code.length < length; i++) {
                if (buf[i] < maxValid) {
                    code += ROOM_CODE_ALPHABET[buf[i] % alphabetLen];
                }
            }
        }
        return code;
    }

    for (let i = 0; i < length; i++) {
        code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * alphabetLen)];
    }
    return code;
}

/**
 * Normalizes a pasted room code or full invite URL into a safe Firebase key.
 * Returns null if the input cannot be a valid room code.
 */
export function normalizeRoomCode(rawInput) {
    if (typeof rawInput !== "string") return null;

    let candidate = rawInput.replace(/[\u200B-\u200D\uFEFF]/g, "").trim();
    if (!candidate) return null;

    if (candidate.includes("game=")) {
        try {
            const parsedUrl = new URL(candidate, window.location.origin);
            const fromParam = parsedUrl.searchParams.get("game");
            if (fromParam) candidate = fromParam.trim();
        } catch {
            const match = candidate.match(/[?&]game=([^&#\s]+)/);
            if (match) {
                try {
                    candidate = decodeURIComponent(match[1]).trim();
                } catch {
                    candidate = match[1].trim();
                }
            }
        }
    }

    // Keep legacy 20-char Firebase push IDs case-sensitive
    if (LEGACY_PUSH_ID_REGEX.test(candidate)) {
        return candidate;
    }

    const compact = candidate.replace(/[\s-]+/g, "").toUpperCase();
    if (SHORT_CODE_REGEX.test(compact)) {
        return compact;
    }

    return null;
}