import { useState, useEffect } from "preact/hooks";
import cx from "classnames";
import { api, createSseStream } from "../services/api.js";
import QrCodeModal from "../components/QrCodeModal.jsx";
import LocationPickerMap from "../components/LocationPickerMap.jsx";
import {
    IconAlert, IconCheck, IconClipboard, IconDownload, IconLogOut,
    IconMapPin, IconPrinter, IconQrCode, IconSliders, IconTrophy, IconUsers, IconX
} from "../components/Icons.jsx";
import ui from "../styles/ui.module.css";
import styles from "./AdminPage.module.css";

const EMPTY_STEP = {
    number: 1, positionName: "", lat: "", lng: "", radiusMeters: 25,
    questionType: "open", question: "", optionsText: "", acceptedText: "",
    officialAnswer: "", clue: "", maxPoints: 10
};

const EMPTY_TEAM = {
    name: "", establishment: "", startStep: 1, direction: "forward", joinCode: ""
};

export default function AdminPage({ user, onLogout }) {
    const [tab, setTab] = useState("leaderboard");
    const [teams, setTeams] = useState([]);
    const [pending, setPending] = useState([]);
    const [alerts, setAlerts] = useState([]);
    const [events, setEvents] = useState([]);
    const [steps, setSteps] = useState([]);
    const [users, setUsers] = useState([]);
    const [sseOnline, setSseOnline] = useState(false);
    const [qrTarget, setQrTarget] = useState(null);
    const [feedback, setFeedback] = useState({ type: "", text: "" });

    const [selectedEventId, setSelectedEventId] = useState("");
    const [eventName, setEventName] = useState("St. Patrick 2027 - Blois");
    const [editingTeamId, setEditingTeamId] = useState(null);
    const [teamForm, setTeamForm] = useState(EMPTY_TEAM);
    const [editingStepId, setEditingStepId] = useState(null);
    const [stepForm, setStepForm] = useState(EMPTY_STEP);

    function notify(type, text) {
        setFeedback({ type, text });
        setTimeout(() => setFeedback({ type: "", text: "" }), 4000);
    }

    async function refreshCore() {
        try {
            const [dashData, pendingData, alertsData, eventsData, usersData] = await Promise.all([
                api.admin.getDashboard(),
                api.admin.getPendingSubmissions(),
                api.admin.getAlerts(),
                api.admin.getEvents(),
                api.admin.getUsers()
            ]);
            setTeams(dashData);
            setPending(pendingData);
            setAlerts(alertsData);
            setEvents(eventsData);
            setUsers(usersData);

            if (!selectedEventId && eventsData.length > 0) {
                setSelectedEventId(String(eventsData[0].id));
            }
        } catch (err) {
            notify("error", err.message);
        }
    }

    async function refreshSteps(evId) {
        if (!evId) return setSteps([]);
        try {
            const data = await api.admin.getSteps(evId);
            setSteps(data);
            if (!editingStepId) {
                const nextNum = data.length > 0 ? Math.max(...data.map((s) => s.number)) + 1 : 1;
                setStepForm((prev) => ({ ...prev, number: nextNum }));
            }
        } catch (err) {
            notify("error", err.message);
        }
    }

    useEffect(() => { refreshCore(); }, []);
    useEffect(() => { refreshSteps(selectedEventId); }, [selectedEventId]);

    useEffect(() => {
        const es = createSseStream("admin");
        if (!es) return;

        es.addEventListener("connected", () => setSseOnline(true));
        es.addEventListener("submission_created", refreshCore);
        es.addEventListener("dashboard_updated", refreshCore);
        es.addEventListener("cheat_alert", (e) => {
            const data = JSON.parse(e.data);
            notify("error", `GPS alert: ${data.teamName} moved ${data.distanceMeters}m (${data.speedKmh} km/h)`);
            refreshCore();
        });
        es.onerror = () => setSseOnline(false);

        return () => es.close();
    }, []);

    async function handleGrade(sub, status, pointsEarned) {
        try {
            await api.admin.gradeSubmission(sub.id, { status, pointsEarned });
            notify("green", `Graded ${sub.teamName} (+${pointsEarned} pts)`);
            refreshCore();
        } catch (err) {
            notify("error", err.message);
        }
    }

    async function handleCreateEvent(e) {
        e.preventDefault();
        try {
            const res = await api.admin.createEvent({ name: eventName, isActive: true });
            setSelectedEventId(String(res.id));
            notify("green", `Event "${res.name}" created (#${res.id})`);
            refreshCore();
        } catch (err) {
            notify("error", err.message);
        }
    }

    async function handleSaveTeam(e) {
        e.preventDefault();
        if (!selectedEventId) return notify("error", "Create or select an event first.");
        try {
            if (editingTeamId) {
                await api.admin.updateTeam(editingTeamId, {
                    name: teamForm.name,
                    establishment: teamForm.establishment || null,
                    startStep: Number(teamForm.startStep),
                    direction: teamForm.direction
                });
                notify("green", `Team "${teamForm.name}" updated`);
                setEditingTeamId(null);
                setTeamForm(EMPTY_TEAM);
            } else {
                const res = await api.admin.createTeam({
                    eventId: Number(selectedEventId),
                    name: teamForm.name,
                    establishment: teamForm.establishment || null,
                    startStep: Number(teamForm.startStep),
                    direction: teamForm.direction,
                    ...(teamForm.joinCode.trim() ? { joinCode: teamForm.joinCode.trim() } : {})
                });
                notify("green", `Team created — Join code: ${res.joinCode}`);
                setTeamForm({
                    ...EMPTY_TEAM,
                    startStep: Number(teamForm.startStep) + 1,
                    direction: teamForm.direction === "forward" ? "reverse" : "forward"
                });
            }
            refreshCore();
        } catch (err) {
            notify("error", err.message);
        }
    }

    function startEditTeam(t) {
        setEditingTeamId(t.id);
        setSelectedEventId(String(t.eventId));
        setTeamForm({
            name: t.name,
            establishment: t.establishment || "",
            startStep: t.startStep,
            direction: t.direction,
            joinCode: t.joinCode
        });
        setTab("manage");
    }

    async function handleSaveStep(e) {
        e.preventDefault();
        if (!selectedEventId) return notify("error", "Create or select an event first.");
        if (stepForm.lat === "" || stepForm.lng === "") {
            return notify("error", "Click on the map to pick GPS coordinates.");
        }

        const payload = {
            eventId: Number(selectedEventId),
            number: Number(stepForm.number),
            positionName: stepForm.positionName,
            lat: Number(stepForm.lat),
            lng: Number(stepForm.lng),
            radiusMeters: Number(stepForm.radiusMeters),
            questionType: stepForm.questionType,
            question: stepForm.question,
            options: stepForm.questionType === "mcq"
                ? stepForm.optionsText.split("\n").map((s) => s.trim()).filter(Boolean)
                : null,
            acceptedAnswers: stepForm.questionType !== "open"
                ? stepForm.acceptedText.split(/[,\n]/).map((s) => s.trim()).filter(Boolean)
                : null,
            officialAnswer: stepForm.officialAnswer,
            clue: stepForm.clue.trim() || null,
            maxPoints: Number(stepForm.maxPoints)
        };

        try {
            if (editingStepId) {
                await api.admin.updateStep(editingStepId, payload);
                notify("green", `Step #${payload.number} updated`);
                setEditingStepId(null);
                setStepForm(EMPTY_STEP);
            } else {
                await api.admin.createStep(payload);
                notify("green", `Step #${payload.number} (${payload.positionName}) added`);
                setStepForm({ ...EMPTY_STEP, number: payload.number + 1 });
            }
            refreshSteps(selectedEventId);
        } catch (err) {
            notify("error", err.message);
        }
    }

    function startEditStep(s) {
        setEditingStepId(s.id);
        setStepForm({
            number: s.number,
            positionName: s.positionName,
            lat: s.lat,
            lng: s.lng,
            radiusMeters: s.radiusMeters,
            questionType: s.questionType,
            question: s.question,
            optionsText: Array.isArray(s.options) ? s.options.join("\n") : "",
            acceptedText: Array.isArray(s.acceptedAnswers) ? s.acceptedAnswers.join(", ") : "",
            officialAnswer: s.officialAnswer,
            clue: s.clue || "",
            maxPoints: s.maxPoints
        });
    }

    return (
        <div class={styles.page}>
            <header class={styles.topbar}>
                <div class={styles.topbarInner}>
                    <div class={styles.brand}>
                        <img src="/trefle.svg" alt="" style="width:32px; height:32px;" />
                        <div>
                            <div class={styles.brandTitle}>
                                <span>Let's Visit Blois</span>
                                <span class={cx(ui.liveDot, { [ui.liveDotOnline]: sseOnline })} title={sseOnline ? "Live SSE" : "Offline"} />
                            </div>
                            <div class={styles.brandMeta}>{user.firstName} • {user.role}</div>
                        </div>
                    </div>

                    <div class={styles.headerActions}>
                        <button
                            type="button"
                            class={cx(ui.btn, ui.btnSecondary, ui.btnSm)}
                            onClick={() => api.admin.downloadCsv().catch((e) => notify("error", e.message))}
                        >
                            <IconDownload />
                            <span>Export CSV</span>
                        </button>
                        {teams.length > 0 && (
                            <button type="button" class={cx(ui.btn, ui.btnPrimary, ui.btnSm)} onClick={() => setQrTarget(teams)}>
                                <IconPrinter />
                                <span>Print All QRs</span>
                            </button>
                        )}
                        <button type="button" class={cx(ui.btn, ui.btnGhost, ui.btnIcon)} onClick={onLogout} title="Sign Out" aria-label="Sign Out">
                            <IconLogOut />
                        </button>
                    </div>
                </div>
            </header>

            <main class={styles.container}>
                {/* KPI Cards */}
                <div class={styles.kpiGrid}>
                    <div class={styles.kpiCard}>
                        <div class={styles.kpiHeader}><span>Teams</span><IconUsers /></div>
                        <div class={styles.kpiValue}>{teams.length}</div>
                    </div>
                    <div class={styles.kpiCard}>
                        <div class={styles.kpiHeader}><span>Checkpoints</span><IconMapPin /></div>
                        <div class={styles.kpiValue}>{steps.length}</div>
                    </div>
                    <div class={styles.kpiCard}>
                        <div class={styles.kpiHeader}><span>Pending Reviews</span><IconClipboard /></div>
                        <div class={cx(styles.kpiValue, { [styles.kpiWarn]: pending.length > 0 })}>{pending.length}</div>
                    </div>
                    <div class={styles.kpiCard}>
                        <div class={styles.kpiHeader}><span>GPS Alerts</span><IconAlert /></div>
                        <div class={cx(styles.kpiValue, { [styles.kpiDanger]: alerts.length > 0 })}>{alerts.length}</div>
                    </div>
                </div>

                {/* Anti-Spoofing Alerts */}
                {alerts.length > 0 && (
                    <div class={styles.alertBox}>
                        <div class={styles.alertHeader}>
                            <IconAlert />
                            <span>GPS Anti-Cheat Alerts ({alerts.length})</span>
                        </div>
                        {alerts.map((a) => (
                            <div key={a.id} class={styles.alertRow}>
                                <span>
                                    <strong>{a.teamName}</strong> (@{a.username}) moved <strong>{a.distanceMeters} m</strong> in {a.elapsedSeconds}s ({a.speedKmh} km/h)
                                </span>
                                <button
                                    type="button"
                                    class={cx(ui.btn, ui.btnGhost, ui.btnSm)}
                                    onClick={async () => { await api.admin.resolveAlert(a.id); refreshCore(); }}
                                >
                                    Dismiss
                                </button>
                            </div>
                        ))}
                    </div>
                )}

                {feedback.text && (
                    <div class={cx(ui.banner, feedback.type === "error" ? ui.bannerError : ui.bannerGreen)}>
                        {feedback.type === "error" ? <IconAlert /> : <IconCheck />}
                        <span>{feedback.text}</span>
                    </div>
                )}

                {/* Navigation Tabs */}
                <nav class={styles.tabs}>
                    <button type="button" class={cx(styles.tab, { [styles.tabActive]: tab === "leaderboard" })} onClick={() => setTab("leaderboard")}>
                        <IconTrophy />
                        <span>Leaderboard</span>
                    </button>
                    <button type="button" class={cx(styles.tab, { [styles.tabActive]: tab === "reviews" })} onClick={() => setTab("reviews")}>
                        <IconClipboard />
                        <span>Reviews</span>
                        {pending.length > 0 && <span class={styles.badge}>{pending.length}</span>}
                    </button>
                    <button type="button" class={cx(styles.tab, { [styles.tabActive]: tab === "manage" })} onClick={() => setTab("manage")}>
                        <IconSliders />
                        <span>Manage</span>
                    </button>
                    <button type="button" class={cx(styles.tab, { [styles.tabActive]: tab === "users" })} onClick={() => setTab("users")}>
                        <IconUsers />
                        <span>Users</span>
                    </button>
                </nav>

                {/* TAB 1: LEADERBOARD */}
                {tab === "leaderboard" && (
                    <section class={styles.panel}>
                        <div class={styles.panelHeader}>
                            <h2 class={styles.panelTitle}>Live Standings</h2>
                        </div>
                        {teams.length === 0 ? (
                            <div class={styles.emptyState}>No teams yet. Create your first team in the Manage tab.</div>
                        ) : (
                            teams.map((t, idx) => (
                                <div key={t.id} class={styles.row}>
                                    <div class={styles.rankGroup}>
                                        <span class={cx(styles.rankBadge, {
                                            [styles.rank1]: idx === 0,
                                            [styles.rank2]: idx === 1,
                                            [styles.rank3]: idx === 2
                                        })}>
                                            {idx + 1}
                                        </span>
                                        <div>
                                            <div class={styles.rowTitle}>
                                                {t.name}
                                                {t.establishment && <span style="font-weight:500; color:var(--muted);"> — {t.establishment}</span>}
                                            </div>
                                            <div class={styles.rowSub}>
                                                Code <strong>{t.joinCode}</strong> • Start #{t.startStep} ({t.direction}) • {t.completedSteps} completed
                                                {t.pendingReviews > 0 && <span style="color:var(--gold);"> • {t.pendingReviews} pending</span>}
                                            </div>
                                        </div>
                                    </div>
                                    <div class={styles.rowActions}>
                                        <span class={cx(ui.pill, ui.pillGold)}>{t.totalScore} pts</span>
                                        <button type="button" class={cx(ui.btn, ui.btnSecondary, ui.btnSm)} onClick={() => setQrTarget(t)}>
                                            <IconQrCode />
                                            <span>QR</span>
                                        </button>
                                        <button type="button" class={cx(ui.btn, ui.btnGhost, ui.btnSm)} onClick={() => startEditTeam(t)}>Edit</button>
                                        <button
                                            type="button"
                                            class={cx(ui.btn, ui.btnGhost, ui.btnSm)}
                                            onClick={async () => {
                                                if (!confirm(`Reset all progress for ${t.name}?`)) return;
                                                await api.admin.resetTeam(t.id);
                                                notify("green", `${t.name} progress reset`);
                                                refreshCore();
                                            }}
                                        >
                                            Reset
                                        </button>
                                        <button
                                            type="button"
                                            class={cx(ui.btn, ui.btnDangerGhost, ui.btnSm)}
                                            onClick={async () => {
                                                if (!confirm(`Delete team ${t.name}?`)) return;
                                                await api.admin.deleteTeam(t.id);
                                                notify("green", `${t.name} deleted`);
                                                refreshCore();
                                            }}
                                        >
                                            Delete
                                        </button>
                                    </div>
                                </div>
                            ))
                        )}
                    </section>
                )}

                {/* TAB 2: REVIEWS */}
                {tab === "reviews" && (
                    <section>
                        {pending.length === 0 ? (
                            <div class={cx(styles.panel, styles.emptyState)}>
                                All caught up — no open answers waiting for review.
                            </div>
                        ) : (
                            pending.map((sub) => {
                                const fullPts = sub.usedClue ? Math.ceil(sub.maxPoints / 2) : sub.maxPoints;
                                const partialPts = Math.ceil(fullPts / 2);

                                return (
                                    <article key={sub.id} class={styles.panel}>
                                        <div class={styles.panelHeader}>
                                            <strong>{sub.teamName} — Step #{sub.stepNumber} ({sub.positionName})</strong>
                                            {sub.usedClue && <span class={cx(ui.pill, ui.pillGold)}>Clue used • max {fullPts} pts</span>}
                                        </div>
                                        <p style="margin:0; font-weight:600;">{sub.question}</p>

                                        <div class={styles.answerCompare}>
                                            <div class={styles.answerBox}>
                                                <div class={styles.answerLabel}>TEAM ANSWER</div>
                                                <div>{sub.submittedAnswer}</div>
                                            </div>
                                            <div class={cx(styles.answerBox, styles.answerBoxOfficial)}>
                                                <div class={styles.answerLabel}>OFFICIAL ANSWER</div>
                                                <div>{sub.officialAnswer}</div>
                                            </div>
                                        </div>

                                        <div class={styles.rowActions}>
                                            <button type="button" class={cx(ui.btn, ui.btnPrimary, ui.btnSm)} onClick={() => handleGrade(sub, "correct", fullPts)}>
                                                <IconCheck />
                                                <span>Correct (+{fullPts})</span>
                                            </button>
                                            <button type="button" class={cx(ui.btn, ui.btnWarn, ui.btnSm)} onClick={() => handleGrade(sub, "partial", partialPts)}>
                                                Partial (+{partialPts})
                                            </button>
                                            <button type="button" class={cx(ui.btn, ui.btnDangerGhost, ui.btnSm)} onClick={() => handleGrade(sub, "incorrect", 0)}>
                                                <IconX />
                                                <span>Incorrect (0)</span>
                                            </button>
                                        </div>
                                    </article>
                                );
                            })
                        )}
                    </section>
                )}

                {/* TAB 3: MANAGE */}
                {tab === "manage" && (
                    <section>
                        <form class={styles.panel} onSubmit={handleCreateEvent}>
                            <div class={styles.panelHeader}>
                                <h3 class={styles.panelTitle}>1. Event</h3>
                            </div>
                            <div class={styles.grid2}>
                                <div class={ui.field}>
                                    <label>Selected Event</label>
                                    <select class={ui.input} value={selectedEventId} onChange={(e) => setSelectedEventId(e.currentTarget.value)}>
                                        <option value="">-- Choose an event --</option>
                                        {events.map((ev) => (
                                            <option key={ev.id} value={ev.id}>#{ev.id} — {ev.name}</option>
                                        ))}
                                    </select>
                                </div>
                                <div class={ui.field}>
                                    <label>Create New Event</label>
                                    <div class={styles.inlineInputRow}>
                                        <input class={ui.input} required value={eventName} onInput={(e) => setEventName(e.currentTarget.value)} />
                                        <button type="submit" class={cx(ui.btn, ui.btnPrimary, ui.btnSm)}>Create</button>
                                    </div>
                                </div>
                            </div>
                        </form>

                        <form class={styles.panel} onSubmit={handleSaveTeam}>
                            <div class={styles.panelHeader}>
                                <h3 class={styles.panelTitle}>{editingTeamId ? "Edit Team" : "2. Create Team"}</h3>
                                {editingTeamId && (
                                    <button type="button" class={cx(ui.btn, ui.btnGhost, ui.btnSm)} onClick={() => { setEditingTeamId(null); setTeamForm(EMPTY_TEAM); }}>
                                        Cancel Edit
                                    </button>
                                )}
                            </div>
                            <div class={styles.grid2}>
                                <div class={ui.field}>
                                    <label>Team Name</label>
                                    <input class={ui.input} required placeholder="Team 1" value={teamForm.name} onInput={(e) => setTeamForm({ ...teamForm, name: e.currentTarget.value })} />
                                </div>
                                <div class={ui.field}>
                                    <label>Establishment (optional)</label>
                                    <input class={ui.input} placeholder="Campus La Providence" value={teamForm.establishment} onInput={(e) => setTeamForm({ ...teamForm, establishment: e.currentTarget.value })} />
                                </div>
                                <div class={ui.field}>
                                    <label>Starting Step #</label>
                                    <input class={ui.input} type="number" min={1} required value={teamForm.startStep} onInput={(e) => setTeamForm({ ...teamForm, startStep: e.currentTarget.value })} />
                                </div>
                                <div class={ui.field}>
                                    <label>Direction</label>
                                    <select class={ui.input} value={teamForm.direction} onChange={(e) => setTeamForm({ ...teamForm, direction: e.currentTarget.value })}>
                                        <option value="forward">Forward (Parcours +1)</option>
                                        <option value="reverse">Reverse (Inverse -1)</option>
                                    </select>
                                </div>
                                {!editingTeamId && (
                                    <div class={ui.field}>
                                        <label>Custom Join Code (optional)</label>
                                        <input class={ui.input} placeholder="Auto-generated if empty" value={teamForm.joinCode} onInput={(e) => setTeamForm({ ...teamForm, joinCode: e.currentTarget.value.toUpperCase() })} />
                                    </div>
                                )}
                            </div>
                            <button type="submit" class={cx(ui.btn, ui.btnPrimary, ui.btnSm)}>
                                {editingTeamId ? "Save Team Changes" : "Create Team"}
                            </button>
                        </form>

                        <form class={styles.panel} onSubmit={handleSaveStep}>
                            <div class={styles.panelHeader}>
                                <h3 class={styles.panelTitle}>{editingStepId ? `Edit Step #${stepForm.number}` : "3. Checkpoints Map & Editor"}</h3>
                                {editingStepId && (
                                    <button type="button" class={cx(ui.btn, ui.btnGhost, ui.btnSm)} onClick={() => { setEditingStepId(null); setStepForm(EMPTY_STEP); }}>
                                        Cancel Edit
                                    </button>
                                )}
                            </div>
                            <p class={styles.panelHint}>
                                Click on the Blois map to place a checkpoint, or click an existing numbered pin to edit it.
                            </p>

                            <LocationPickerMap
                                lat={stepForm.lat}
                                lng={stepForm.lng}
                                existingSteps={steps}
                                onSelect={({ lat, lng }) => setStepForm((prev) => ({ ...prev, lat, lng }))}
                                onStepClick={startEditStep}
                            />

                            <div class={styles.grid2}>
                                <div class={ui.field}>
                                    <label>Step Number</label>
                                    <input class={ui.input} type="number" min={1} required value={stepForm.number} onInput={(e) => setStepForm({ ...stepForm, number: e.currentTarget.value })} />
                                </div>
                                <div class={ui.field}>
                                    <label>Location Name</label>
                                    <input class={ui.input} required placeholder="Château de Blois" value={stepForm.positionName} onInput={(e) => setStepForm({ ...stepForm, positionName: e.currentTarget.value })} />
                                </div>
                                <div class={ui.field}>
                                    <label>Latitude</label>
                                    <input class={ui.input} type="number" step="any" required value={stepForm.lat} onInput={(e) => setStepForm({ ...stepForm, lat: e.currentTarget.value })} />
                                </div>
                                <div class={ui.field}>
                                    <label>Longitude</label>
                                    <input class={ui.input} type="number" step="any" required value={stepForm.lng} onInput={(e) => setStepForm({ ...stepForm, lng: e.currentTarget.value })} />
                                </div>
                                <div class={ui.field}>
                                    <label>Radius (meters)</label>
                                    <input class={ui.input} type="number" min={5} max={500} required value={stepForm.radiusMeters} onInput={(e) => setStepForm({ ...stepForm, radiusMeters: e.currentTarget.value })} />
                                </div>
                                <div class={ui.field}>
                                    <label>Question Type</label>
                                    <select class={ui.input} value={stepForm.questionType} onChange={(e) => setStepForm({ ...stepForm, questionType: e.currentTarget.value })}>
                                        <option value="open">Open (Organizer Review)</option>
                                        <option value="short_text">Short Text (Auto + Fuzzy)</option>
                                        <option value="mcq">Multiple Choice (MCQ)</option>
                                    </select>
                                </div>
                            </div>

                            <div class={ui.field}>
                                <label>Question (English)</label>
                                <textarea class={ui.input} rows={2} required value={stepForm.question} onInput={(e) => setStepForm({ ...stepForm, question: e.currentTarget.value })} />
                            </div>

                            {stepForm.questionType === "mcq" && (
                                <div class={ui.field}>
                                    <label>MCQ Options (one per line)</label>
                                    <textarea class={ui.input} rows={4} required value={stepForm.optionsText} onInput={(e) => setStepForm({ ...stepForm, optionsText: e.currentTarget.value })} />
                                </div>
                            )}

                            {stepForm.questionType !== "open" && (
                                <div class={ui.field}>
                                    <label>Accepted Answers (comma or newline separated)</label>
                                    <input class={ui.input} required value={stepForm.acceptedText} onInput={(e) => setStepForm({ ...stepForm, acceptedText: e.currentTarget.value })} />
                                </div>
                            )}

                            <div class={ui.field}>
                                <label>Official Answer / Did You Know?</label>
                                <textarea class={ui.input} rows={2} required value={stepForm.officialAnswer} onInput={(e) => setStepForm({ ...stepForm, officialAnswer: e.currentTarget.value })} />
                            </div>

                            <div class={styles.grid2}>
                                <div class={ui.field}>
                                    <label>Clue (optional)</label>
                                    <input class={ui.input} value={stepForm.clue} onInput={(e) => setStepForm({ ...stepForm, clue: e.currentTarget.value })} />
                                </div>
                                <div class={ui.field}>
                                    <label>Max Points</label>
                                    <input class={ui.input} type="number" min={1} required value={stepForm.maxPoints} onInput={(e) => setStepForm({ ...stepForm, maxPoints: e.currentTarget.value })} />
                                </div>
                            </div>

                            <button type="submit" class={cx(ui.btn, ui.btnPrimary, ui.btnSm)}>
                                {editingStepId ? "Save Step Changes" : "Add Step"}
                            </button>
                        </form>

                        {steps.length > 0 && (
                            <div class={styles.panel}>
                                <div class={styles.panelHeader}>
                                    <h3 class={styles.panelTitle}>Existing Checkpoints ({steps.length})</h3>
                                </div>
                                {steps.map((s) => (
                                    <div key={s.id} class={styles.row}>
                                        <div>
                                            <div class={styles.rowTitle}>#{s.number} — {s.positionName}</div>
                                            <div class={styles.rowSub}>{s.questionType} • {s.radiusMeters} m • {s.maxPoints} pts</div>
                                        </div>
                                        <div class={styles.rowActions}>
                                            <button type="button" class={cx(ui.btn, ui.btnSecondary, ui.btnSm)} onClick={() => startEditStep(s)}>Edit</button>
                                            <button
                                                type="button"
                                                class={cx(ui.btn, ui.btnDangerGhost, ui.btnSm)}
                                                onClick={async () => {
                                                    if (!confirm(`Delete step #${s.number} (${s.positionName})?`)) return;
                                                    await api.admin.deleteStep(s.id);
                                                    notify("green", `Step #${s.number} deleted`);
                                                    refreshSteps(selectedEventId);
                                                }}
                                            >
                                                Delete
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </section>
                )}

                {/* TAB 4: USERS */}
                {tab === "users" && (
                    <section class={styles.panel}>
                        <div class={styles.panelHeader}>
                            <h2 class={styles.panelTitle}>Users & Organizers ({users.length})</h2>
                        </div>
                        {users.map((u) => (
                            <div key={u.id} class={styles.row}>
                                <div>
                                    <div class={styles.rowTitle}>
                                        {u.firstName} {u.lastName} <span style="font-weight:500; color:var(--muted);">@{u.username}</span>
                                    </div>
                                    <div class={styles.rowSub}>{u.teamName ? `Team: ${u.teamName}` : "No team"}</div>
                                </div>
                                <div class={styles.rowActions}>
                                    <span class={cx(ui.pill, {
                                        [ui.pillGold]: u.role === "admin",
                                        [ui.pillGreen]: u.role === "organizer"
                                    })}>
                                        {u.role}
                                    </span>
                                    {user.role === "admin" && u.role !== "admin" && (
                                        <button
                                            type="button"
                                            class={cx(ui.btn, ui.btnSecondary, ui.btnSm)}
                                            onClick={async () => {
                                                const nextRole = u.role === "organizer" ? "participant" : "organizer";
                                                await api.admin.updateUserRole(u.id, nextRole);
                                                notify("green", `@${u.username} is now ${nextRole}`);
                                                refreshCore();
                                            }}
                                        >
                                            {u.role === "organizer" ? "Demote" : "Make Organizer"}
                                        </button>
                                    )}
                                </div>
                            </div>
                        ))}
                    </section>
                )}
            </main>

            {qrTarget && <QrCodeModal teams={qrTarget} onClose={() => setQrTarget(null)} />}
        </div>
    );
}