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
 * Computes the circular step order for a team based on its starting step and direction.
 * Prevents teams from crowding the same checkpoint at the same time.
 */
export function getTeamStepOrder(totalSteps, startStep, direction) {
    if (totalSteps <= 0) return [];

    const delta = direction === "reverse" ? -1 : 1;
    const order = [];

    for (let i = 0; i < totalSteps; i++) {
        const stepNumber =
            ((((startStep - 1 + i * delta) % totalSteps) + totalSteps) % totalSteps) + 1;
        order.push(stepNumber);
    }

    return order;
}

function normalizeText(text) {
    return String(text ?? "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "") // Strip diacritics (e.g. "Orléans" -> "orleans")
        .toLowerCase()
        .trim()
        .replace(/\s+/g, " ");
}

/**
 * Computes the Levenshtein edit distance between two strings (O(n) memory).
 */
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

    // Never fuzzy-match numbers/dates (e.g. "1678", "13th", "120") or very short words
    if (/\d/.test(expected) || expected.length < 5) {
        return false;
    }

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