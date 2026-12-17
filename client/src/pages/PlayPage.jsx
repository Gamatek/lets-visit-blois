import { useState, useEffect, useRef } from "preact/hooks";
import cx from "classnames";
import confetti from "canvas-confetti";
import { api, createSseStream } from "../services/api.js";
import MapView from "../components/MapView.jsx";
import QuestionModal from "../components/QuestionModal.jsx";
import { IconAlert, IconArrowRight, IconLogOut, IconTrophy } from "../components/Icons.jsx";
import ui from "../styles/ui.module.css";
import styles from "./PlayPage.module.css";

export default function PlayPage({ onLogout }) {
    const [rally, setRally] = useState(null);
    const [userPos, setUserPos] = useState(null);
    const [gpsError, setGpsError] = useState("");
    const [distanceMeters, setDistanceMeters] = useState(null);
    const [unlockedStep, setUnlockedStep] = useState(null);
    const [modalOpen, setModalOpen] = useState(false);
    const [syncedClue, setSyncedClue] = useState("");
    const [sseOnline, setSseOnline] = useState(false);
    const [isOnline, setIsOnline] = useState(() => navigator.onLine);
    const [toast, setToast] = useState("");

    const lastCheckRef = useRef(0);
    const wasUnlockedRef = useRef(false);

    function showToast(msg) {
        setToast(msg);
        setTimeout(() => setToast(""), 3500);
    }

    async function loadState() {
        try {
            const data = await api.rally.getState();
            setRally(data);
            if (data.finished) {
                confetti({ particleCount: 120, spread: 90, colors: ["#059669", "#10b981", "#f59e0b"] });
            }
        } catch (err) {
            showToast(err.message);
        }
    }

    useEffect(() => {
        loadState();
        const goOnline = () => { setIsOnline(true); loadState(); };
        const goOffline = () => setIsOnline(false);
        window.addEventListener("online", goOnline);
        window.addEventListener("offline", goOffline);
        return () => {
            window.removeEventListener("online", goOnline);
            window.removeEventListener("offline", goOffline);
        };
    }, []);

    useEffect(() => {
        const es = createSseStream("team");
        if (!es) return;

        es.addEventListener("connected", () => setSseOnline(true));
        es.addEventListener("clue_unlocked", (e) => {
            const data = JSON.parse(e.data);
            setSyncedClue(data.clue);
            showToast("A teammate unlocked the clue!");
        });
        es.addEventListener("step_completed", () => {
            setModalOpen(false);
            setUnlockedStep(null);
            setSyncedClue("");
            wasUnlockedRef.current = false;
            showToast("Step completed! Moving to next checkpoint.");
            loadState();
        });
        es.addEventListener("submission_graded", (e) => {
            const data = JSON.parse(e.data);
            showToast(`Answer graded: +${data.pointsEarned} pts`);
            loadState();
        });
        es.addEventListener("team_reset", () => {
            setModalOpen(false);
            setUnlockedStep(null);
            setSyncedClue("");
            wasUnlockedRef.current = false;
            showToast("Team progress reset by an organizer.");
            loadState();
        });
        es.onerror = () => setSseOnline(false);

        return () => es.close();
    }, []);

    useEffect(() => {
        if (!navigator.geolocation) {
            setGpsError("Geolocation is not supported by your browser.");
            return;
        }

        const watchId = navigator.geolocation.watchPosition(
            (pos) => {
                setGpsError("");
                setUserPos({
                    lat: pos.coords.latitude,
                    lng: pos.coords.longitude,
                    accuracy: Math.round(pos.coords.accuracy)
                });
            },
            (err) => {
                setGpsError(err.code === 1 ? "Please allow GPS access to play." : "Waiting for GPS signal...");
            },
            { enableHighAccuracy: true, maximumAge: 3000, timeout: 10_000 }
        );

        return () => navigator.geolocation.clearWatch(watchId);
    }, []);

    async function verifyLocation(pos, force = false) {
        if (!pos || !rally?.currentStep || !navigator.onLine) return;
        const now = Date.now();
        if (!force && now - lastCheckRef.current < 4000) return;
        lastCheckRef.current = now;

        try {
            const res = await api.rally.checkLocation(pos.lat, pos.lng);
            setDistanceMeters(res.distanceMeters ?? null);

            if (res.unlocked && res.step) {
                setUnlockedStep(res.step);
                if (!wasUnlockedRef.current) {
                    wasUnlockedRef.current = true;
                    navigator.vibrate?.(200);
                }
            } else {
                setUnlockedStep(null);
                wasUnlockedRef.current = false;
            }
        } catch {
            // Silently retry on next GPS tick
        }
    }

    useEffect(() => {
        verifyLocation(userPos);
    }, [userPos, rally?.currentStep?.id]);

    if (!rally) {
        return (
            <main class={ui.centerScreen}>
                <img src="/trefle.svg" alt="Loading" class={ui.logo} />
                <p class={ui.subtitle}>Loading Blois map...</p>
            </main>
        );
    }

    if (rally.finished) {
        return (
            <main class={ui.centerScreen}>
                <div class={ui.card} style="text-align:center;">
                    <img src="/trefle.svg" alt="Finished" class={ui.logo} />
                    <h1 class={ui.title}>Congratulations!</h1>
                    <p class={ui.subtitle}>
                        Team <strong>{rally.team.name}</strong> completed all {rally.totalSteps} checkpoints.
                    </p>
                    <div class={cx(ui.pill, ui.pillGold, styles.finishScore)}>
                        <IconTrophy />
                        <span>{rally.totalScore} pts</span>
                    </div>
                    <button class={cx(ui.btn, ui.btnGhost)} onClick={onLogout}>
                        <IconLogOut />
                        <span>Sign Out</span>
                    </button>
                </div>
            </main>
        );
    }

    const current = rally.currentStep;
    const progressPct = rally.totalSteps > 0 ? Math.round((rally.completedCount / rally.totalSteps) * 100) : 0;

    return (
        <div class={styles.shell}>
            <MapView steps={rally.steps} currentStep={current} userPos={userPos} />

            <header class={styles.hudTop}>
                <div class={styles.teamGroup}>
                    <span class={cx(ui.liveDot, { [ui.liveDotOnline]: sseOnline })} title={sseOnline ? "Live sync active" : "Reconnecting..."} />
                    <span class={styles.teamName}>{rally.team.name}</span>
                </div>
                <div class={styles.hudStats}>
                    <span class={ui.pill}>{rally.completedCount}/{rally.totalSteps}</span>
                    <span class={cx(ui.pill, ui.pillGold)}>{rally.totalScore} pts</span>
                    <button type="button" class={cx(ui.btn, ui.btnGhost, ui.btnIcon)} onClick={onLogout} title="Sign Out" aria-label="Sign Out">
                        <IconLogOut />
                    </button>
                </div>
            </header>

            {!isOnline && (
                <div class={cx(ui.banner, ui.bannerWarn, styles.offlineBar)}>
                    <IconAlert />
                    <span>Offline — drafts stay saved locally.</span>
                </div>
            )}

            {toast && <div class={styles.toast}>{toast}</div>}

            <section class={styles.bottomSheet}>
                <div class={styles.handle} />

                {gpsError && (
                    <div class={cx(ui.banner, ui.bannerError)}>
                        <IconAlert />
                        <span>{gpsError}</span>
                    </div>
                )}

                {current ? (
                    <>
                        <div class={styles.stepRow}>
                            <div>
                                <div class={styles.stepOverline}>Checkpoint {current.rank} of {rally.totalSteps}</div>
                                <h2 class={styles.stepTitle}>{current.positionName}</h2>
                            </div>
                            <div class={styles.gpsMeta}>
                                <span class={styles.distance}>
                                    {distanceMeters != null ? `${distanceMeters} m` : "Locating..."}
                                </span>
                                {userPos?.accuracy != null && (
                                    <span class={styles.accuracy}>GPS ±{userPos.accuracy} m</span>
                                )}
                            </div>
                        </div>

                        <div class={styles.progressTrack}>
                            <div class={styles.progressFill} style={{ width: `${progressPct}%` }} />
                        </div>

                        {unlockedStep ? (
                            <button type="button" class={cx(ui.btn, ui.btnPrimary, ui.btnGlow)} onClick={() => setModalOpen(true)}>
                                <span>Unlock Question</span>
                                <IconArrowRight />
                            </button>
                        ) : (
                            <p class={styles.hintText}>
                                Move within <strong>{current.radiusMeters} m</strong> of the checkpoint to unlock the question.
                            </p>
                        )}

                        {import.meta.env.DEV && !unlockedStep && (
                            <button
                                type="button"
                                class={cx(ui.btn, ui.btnGhost, styles.devBtn)}
                                onClick={() => {
                                    const fakePos = { lat: current.lat, lng: current.lng, accuracy: 5 };
                                    setUserPos(fakePos);
                                    verifyLocation(fakePos, true);
                                }}
                            >
                                [DEV] Simulate arrival at checkpoint
                            </button>
                        )}
                    </>
                ) : (
                    <p class={styles.hintText}>No checkpoints configured yet for this event.</p>
                )}
            </section>

            {modalOpen && unlockedStep && userPos && (
                <QuestionModal
                    step={unlockedStep}
                    userPos={userPos}
                    syncedClue={syncedClue}
                    onClose={() => setModalOpen(false)}
                    onCompleted={() => {
                        setModalOpen(false);
                        setUnlockedStep(null);
                        setSyncedClue("");
                        wasUnlockedRef.current = false;
                        loadState();
                    }}
                />
            )}
        </div>
    );
}