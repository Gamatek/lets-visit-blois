import { useState } from "preact/hooks";
import cx from "classnames";
import { api, storage } from "../services/api.js";
import { IconArrowRight, IconSliders } from "../components/Icons.jsx";
import ui from "../styles/ui.module.css";
import styles from "./JoinTeamPage.module.css";

export default function JoinTeamPage({ initialCode = "", initialError = "", onJoined, onOpenOrganizer }) {
    const [joinCode, setJoinCode] = useState(initialCode);
    const [error, setError] = useState(initialError);
    const [loading, setLoading] = useState(false);

    async function handleJoin(e) {
        e.preventDefault();
        setError("");
        setLoading(true);

        try {
            const data = await api.teams.join(joinCode);
            storage.setToken(data.token);
            onJoined(data.team);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }

    return (
        <main class={ui.centerScreen}>
            <div class={ui.card}>
                <img src="/trefle.svg" alt="Let's Visit Blois" class={ui.logo} />
                <h1 class={ui.title}>Let's Visit Blois</h1>
                <p class={ui.subtitle}>
                    Scan your team's QR code with your camera or enter your join code to start the rally.
                </p>

                {error && <div class={cx(ui.banner, ui.bannerError)}>{error}</div>}

                <form onSubmit={handleJoin}>
                    <div class={ui.field}>
                        <label>Team Join Code</label>
                        <input
                            class={cx(ui.input, styles.codeInput)}
                            type="text"
                            placeholder="BLOIS-01"
                            required
                            maxLength={16}
                            value={joinCode}
                            onInput={(e) => setJoinCode(e.currentTarget.value.toUpperCase())}
                        />
                    </div>

                    <button class={cx(ui.btn, ui.btnPrimary)} type="submit" disabled={loading || !joinCode.trim()}>
                        <span>{loading ? "Joining..." : "Start Rally"}</span>
                        <IconArrowRight />
                    </button>
                </form>

                <button type="button" class={cx(ui.btn, ui.btnGhost, styles.logoutBtn)} onClick={onOpenOrganizer}>
                    <IconSliders />
                    <span>Organizer Access (BTS SAM)</span>
                </button>
            </div>
        </main>
    );
}