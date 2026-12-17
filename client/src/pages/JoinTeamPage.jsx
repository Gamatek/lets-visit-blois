import { useState } from "preact/hooks";
import cx from "classnames";
import { api } from "../services/api.js";
import { IconArrowRight, IconLogOut } from "../components/Icons.jsx";
import ui from "../styles/ui.module.css";
import styles from "./JoinTeamPage.module.css";

export default function JoinTeamPage({ user, initialCode = "", onJoined, onLogout }) {
    const [joinCode, setJoinCode] = useState(initialCode);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    async function handleJoin(e) {
        e.preventDefault();
        setError("");
        setLoading(true);

        try {
            const data = await api.teams.join(joinCode);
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
                <h1 class={ui.title}>Welcome, {user.firstName}</h1>
                <p class={ui.subtitle}>
                    Enter your team join code or scan your team's QR code with your phone camera.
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
                        <span>{loading ? "Joining..." : "Join Team"}</span>
                        <IconArrowRight />
                    </button>
                </form>

                <button type="button" class={cx(ui.btn, ui.btnGhost, styles.logoutBtn)} onClick={onLogout}>
                    <IconLogOut />
                    <span>Sign Out</span>
                </button>
            </div>
        </main>
    );
}