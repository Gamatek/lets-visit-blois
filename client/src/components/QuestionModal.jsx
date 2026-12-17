import { useState, useEffect } from "preact/hooks";
import cx from "classnames";
import confetti from "canvas-confetti";
import { api, storage } from "../services/api.js";
import { IconArrowRight, IconCheck, IconLightbulb, IconMapPin, IconX } from "./Icons.jsx";
import ui from "../styles/ui.module.css";
import styles from "./QuestionModal.module.css";

const LETTERS = ["A", "B", "C", "D", "E", "F"];

export default function QuestionModal({ step, userPos, syncedClue, onClose, onCompleted }) {
    const [answer, setAnswer] = useState(() => storage.getDraft(step.id));
    const [clue, setClue] = useState(syncedClue || "");
    const [clueLoading, setClueLoading] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [result, setResult] = useState(null);
    const [error, setError] = useState("");

    useEffect(() => {
        if (syncedClue) setClue(syncedClue);
    }, [syncedClue]);

    function updateAnswer(value) {
        setAnswer(value);
        storage.setDraft(step.id, value);
    }

    async function handleUnlockClue() {
        setClueLoading(true);
        setError("");
        try {
            const data = await api.rally.unlockClue(step.id);
            setClue(data.clue);
        } catch (err) {
            setError(err.message);
        } finally {
            setClueLoading(false);
        }
    }

    async function handleSubmit(e) {
        e.preventDefault();
        if (!answer.trim()) return;
        setSubmitting(true);
        setError("");

        try {
            const data = await api.rally.submitAnswer(step.id, {
                answer: answer.trim(),
                lat: userPos.lat,
                lng: userPos.lng
            });
            storage.clearDraft(step.id);
            setResult(data);

            if (data.status === "correct") {
                confetti({
                    particleCount: 70,
                    spread: 65,
                    origin: { y: 0.72 },
                    colors: ["#059669", "#10b981", "#f59e0b"]
                });
            }
        } catch (err) {
            setError(err.message);
            if (err.status === 409) {
                storage.clearDraft(step.id);
                setTimeout(() => onCompleted(), 1200);
            }
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <div class={ui.modalBackdrop} onClick={(e) => e.target === e.currentTarget && !result && onClose()}>
            <div class={ui.modalCard}>
                <div class={styles.header}>
                    <span class={cx(ui.pill, ui.pillGold)}>Step #{step.number} • {step.maxPoints} pts</span>
                    {!result && (
                        <button type="button" class={cx(ui.btn, ui.btnGhost, ui.btnIcon)} onClick={onClose} aria-label="Close">
                            <IconX />
                        </button>
                    )}
                </div>

                <div class={styles.placeRow}>
                    <IconMapPin width={15} height={15} />
                    <span>{step.positionName}</span>
                </div>

                {!result ? (
                    <form onSubmit={handleSubmit}>
                        <p class={styles.questionText}>{step.question}</p>

                        {clue && (
                            <div class={styles.clueBox}>
                                <IconLightbulb style="flex-shrink:0; margin-top:2px;" />
                                <div><strong>Clue:</strong> {clue}</div>
                            </div>
                        )}

                        {error && <div class={cx(ui.banner, ui.bannerError)}>{error}</div>}

                        {step.questionType === "mcq" && Array.isArray(step.options) && (
                            <div class={styles.mcqList}>
                                {step.options.map((opt, idx) => (
                                    <button
                                        key={opt}
                                        type="button"
                                        class={cx(styles.mcqOption, { [styles.mcqOptionSelected]: answer === opt })}
                                        onClick={() => updateAnswer(opt)}
                                    >
                                        <span class={styles.mcqKey}>{LETTERS[idx] || idx + 1}</span>
                                        <span>{opt}</span>
                                    </button>
                                ))}
                            </div>
                        )}

                        {step.questionType === "short_text" && (
                            <div class={ui.field}>
                                <input
                                    class={ui.input}
                                    type="text"
                                    placeholder="Type your answer..."
                                    value={answer}
                                    onInput={(e) => updateAnswer(e.currentTarget.value)}
                                />
                            </div>
                        )}

                        {step.questionType === "open" && (
                            <div class={ui.field}>
                                <textarea
                                    class={ui.input}
                                    rows={4}
                                    placeholder="Write your answer in English... (auto-saved locally)"
                                    value={answer}
                                    onInput={(e) => updateAnswer(e.currentTarget.value)}
                                />
                            </div>
                        )}

                        {step.hasClue && !clue && (
                            <button
                                type="button"
                                class={cx(ui.btn, ui.btnGhost, styles.clueBtn)}
                                disabled={clueLoading}
                                onClick={handleUnlockClue}
                            >
                                <IconLightbulb />
                                <span>{clueLoading ? "Loading clue..." : "Unlock clue (-50% points)"}</span>
                            </button>
                        )}

                        <button class={cx(ui.btn, ui.btnPrimary)} type="submit" disabled={submitting || !answer.trim()}>
                            <IconCheck />
                            <span>{submitting ? "Checking..." : "Submit Answer"}</span>
                        </button>
                    </form>
                ) : (
                    <div>
                        {result.status === "correct" && (
                            <div class={cx(ui.banner, ui.bannerGreen)}>
                                <IconCheck />
                                <span>Correct! +{result.pointsEarned} points awarded</span>
                            </div>
                        )}
                        {result.status === "pending" && (
                            <div class={cx(ui.banner, ui.bannerInfo)}>
                                <span>Answer submitted! Organizers will review and award your points shortly.</span>
                            </div>
                        )}
                        {result.status === "incorrect" && (
                            <div class={cx(ui.banner, ui.bannerError)}>
                                <IconX />
                                <span>Not quite! (0 point)</span>
                            </div>
                        )}

                        <div class={styles.anecdote}>
                            <div class={styles.anecdoteTitle}>Did you know?</div>
                            <div>{result.officialAnswer}</div>
                        </div>

                        <button type="button" class={cx(ui.btn, ui.btnPrimary)} onClick={onCompleted}>
                            <span>Continue to Next Step</span>
                            <IconArrowRight />
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}