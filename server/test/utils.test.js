import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { orderStepsForTeam, evaluateAnswer, detectGpsSpoofing, toCsv } from "../utils.js";

describe("Circular route ordering (SAM spreadsheet logic)", () => {
    const steps23 = Array.from({ length: 23 }, (_, i) => ({ number: i + 1 }));

    it("handles forward route starting at step 3 (Team 3)", () => {
        const ordered = orderStepsForTeam(steps23, 3, "forward").map((s) => s.number);
        assert.equal(ordered[0], 3);
        assert.equal(ordered[21], 1);
        assert.equal(ordered[22], 2);
    });

    it("handles reverse route starting at step 2 (Team 2)", () => {
        const ordered = orderStepsForTeam(steps23, 2, "reverse").map((s) => s.number);
        assert.equal(ordered[0], 2);
        assert.equal(ordered[1], 1);
        assert.equal(ordered[2], 23);
        assert.equal(ordered[22], 3);
    });

    it("stays safe when a step number is missing (gap after deletion)", () => {
        const withGap = [{ number: 1 }, { number: 2 }, { number: 4 }, { number: 5 }];
        const ordered = orderStepsForTeam(withGap, 2, "reverse").map((s) => s.number);
        assert.deepEqual(ordered, [2, 1, 5, 4]);
    });
});

describe("Hybrid answer evaluator & Levenshtein fuzzy matching (REQ 1.3 / 1.4)", () => {
    it("accepts minor English typos on short_text", () => {
        const step = { question_type: "short_text", accepted_answers: ["Porcupine"], max_points: 10 };
        assert.deepEqual(evaluateAnswer(step, "porcupin", false), { status: "correct", pointsEarned: 10 });
    });

    it("halves points when a clue was used", () => {
        const step = { question_type: "short_text", accepted_answers: ["Orléans"], max_points: 10 };
        assert.deepEqual(evaluateAnswer(step, "orleans", true), { status: "correct", pointsEarned: 5 });
    });

    it("strictly rejects wrong numbers/dates (no fuzzy on digits)", () => {
        const step = { question_type: "short_text", accepted_answers: ["1678"], max_points: 10 };
        assert.deepEqual(evaluateAnswer(step, "1679", false), { status: "incorrect", pointsEarned: 0 });
    });

    it("marks open questions as pending for organizer review", () => {
        const step = { question_type: "open", accepted_answers: null, max_points: 10 };
        assert.deepEqual(evaluateAnswer(step, "Because it is high on the hill", false), { status: "pending", pointsEarned: 0 });
    });
});

describe("GPS anti-spoofing detection (REQ 4.2)", () => {
    it("allows normal walking speed", () => {
        const prev = { lat: 47.5855, lng: 1.3309, timestamp: 1_000_000 };
        const next = { lat: 47.5856, lng: 1.3310, timestamp: 1_010_000 };
        assert.equal(detectGpsSpoofing(prev, next).suspicious, false);
    });

    it("flags teleportation across Blois", () => {
        const prev = { lat: 47.5855, lng: 1.3309, timestamp: 1_000_000 };
        const next = { lat: 47.5955, lng: 1.3450, timestamp: 1_005_000 };
        assert.equal(detectGpsSpoofing(prev, next).suspicious, true);
    });
});

describe("CSV export helper", () => {
    it("escapes quotes and prepends UTF-8 BOM", () => {
        const csv = toCsv(["Team", "Answer"], [["Team 1", 'King "Louis XII", Blois']]);
        assert.ok(csv.startsWith("\uFEFF"));
        assert.ok(csv.includes('"King ""Louis XII"", Blois"'));
    });
});