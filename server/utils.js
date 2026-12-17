import crypto from "node:crypto";

/**
 * Safely parses a MySQL JSON column (handles both raw strings and pre-parsed objects).
 */
export function parseJsonField(value) {
    if (value == null) return null;
    if (typeof value === "string") {
        try {
            return JSON.parse(value);
        } catch {
            return null;
        }
    }
    return value;
}

/**
 * Generates a short uppercase team join code (e.g. "BLOIS-A3F9").
 */
export function generateJoinCode(prefix = "BLOIS") {
    return `${prefix}-${crypto.randomBytes(2).toString("hex")}`.toUpperCase();
}

/**
 * Reorders an event's steps array into a team's circular route.
 * Safe even if step numbers have gaps (e.g. a step was deleted by an organizer).
 */
export function orderStepsForTeam(steps, startStepNumber, direction = "forward") {
    const n = steps.length;
    if (n === 0) return [];

    const startIdx = Math.max(0, steps.findIndex((s) => s.number === startStepNumber));
    const delta = direction === "reverse" ? -1 : 1;
    const ordered = [];

    for (let i = 0; i < n; i++) {
        const idx = (((startIdx + i * delta) % n) + n) % n;
        ordered.push(steps[idx]);
    }

    return ordered;
}

function normalizeText(text) {
    return String(text ?? "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .trim()
        .replace(/\s+/g, " ");
}

function levenshteinDistance(a, b) {
    const dp = Array.from({ length: a.length + 1 }, (_, i) => i);

    for (let j = 1; j <= b.length; j++) {
        let prev = dp[0];
        dp[0] = j;
        for (let i = 1; i <= a.length; i++) {
            const temp = dp[i];
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            dp[i] = Math.min(dp[i] + 1, dp[i - 1] + 1, prev + cost);
            prev = temp;
        }
    }

    return dp[a.length];
}

function similarityRatio(a, b) {
    const maxLen = Math.max(a.length, b.length);
    if (maxLen === 0) return 1;
    return 1 - levenshteinDistance(a, b) / maxLen;
}

function isFuzzyMatch(input, expected, threshold = 0.82) {
    if (input === expected) return true;
    if (/\d/.test(expected) || expected.length < 5) return false;
    return similarityRatio(input, expected) >= threshold;
}

export function evaluateAnswer(step, submittedAnswer, usedClue = false) {
    const maxPoints = usedClue ? Math.ceil(step.max_points / 2) : step.max_points;

    if (step.question_type === "open") {
        return { status: "pending", pointsEarned: 0 };
    }

    const accepted = parseJsonField(step.accepted_answers) || [];
    const normalizedInput = normalizeText(submittedAnswer);

    const isCorrect = accepted.some((ans) => {
        const normalizedExpected = normalizeText(ans);
        if (step.question_type === "mcq") {
            return normalizedInput === normalizedExpected;
        }
        return isFuzzyMatch(normalizedInput, normalizedExpected);
    });

    return {
        status: isCorrect ? "correct" : "incorrect",
        pointsEarned: isCorrect ? maxPoints : 0
    };
}

/**
 * Great-circle distance between two GPS coordinates in meters (Haversine formula).
 */
export function haversineMeters(lat1, lng1, lat2, lng2) {
    const R = 6_371_000;
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return Math.round(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

/**
 * Detects impossible walking speeds / GPS teleportation between two consecutive pings.
 */
export function detectGpsSpoofing(prevPing, nextPing) {
    if (!prevPing) return { suspicious: false };

    const elapsedSeconds = (nextPing.timestamp - prevPing.timestamp) / 1000;
    if (elapsedSeconds < 1 || elapsedSeconds > 180) return { suspicious: false };

    const distanceMeters = haversineMeters(prevPing.lat, prevPing.lng, nextPing.lat, nextPing.lng);
    const speedKmh = Number(((distanceMeters / elapsedSeconds) * 3.6).toFixed(1));

    // Walking rally threshold: >150m jump AND >45 km/h avoids urban GPS multipath false positives
    const suspicious = distanceMeters > 150 && speedKmh > 45;

    return {
        suspicious,
        distanceMeters,
        elapsedSeconds: Math.round(elapsedSeconds),
        speedKmh
    };
}

/**
 * Serializes rows into an Excel-compatible UTF-8 CSV string (with BOM).
 */
export function toCsv(headers, rows) {
    const escape = (val) => {
        const str = val == null ? "" : String(val);
        return /[",\n\r;]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
    };
    const lines = [
        headers.map(escape).join(","),
        ...rows.map((row) => row.map(escape).join(","))
    ];
    return "\uFEFF" + lines.join("\r\n");
}