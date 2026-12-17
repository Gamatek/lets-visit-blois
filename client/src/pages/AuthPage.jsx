import { useState } from "preact/hooks";
import cx from "classnames";
import { api, storage } from "../services/api.js";
import { IconQrCode } from "../components/Icons.jsx";
import ui from "../styles/ui.module.css";
import styles from "./AuthPage.module.css";

export default function AuthPage({ pendingJoinCode, onAuthenticated, onBack }) {
    const [mode, setMode] = useState("login");
    const [username, setUsername] = useState("");
    const [password, setPassword] = useState("");
    const [firstName, setFirstName] = useState("");
    const [lastName, setLastName] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    async function handleSubmit(e) {
        e.preventDefault();
        setError("");
        setLoading(true);

        try {
            const data = mode === "login"
                ? await api.auth.login({ username, password })
                : await api.auth.register({ username, password, firstName, lastName });

            storage.setToken(data.token);
            onAuthenticated(data.user);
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
                <p class={ui.subtitle}>St. Patrick's Day 2027 Urban Rally</p>

                {pendingJoinCode && (
                    <div class={cx(ui.banner, ui.bannerGreen)}>
                        <IconQrCode style="flex-shrink:0;" />
                        <span>QR detected — sign in to join team <strong>{pendingJoinCode}</strong>.</span>
                    </div>
                )}

                <div class={styles.segmented}>
                    <button
                        type="button"
                        class={cx(styles.segment, { [styles.segmentActive]: mode === "login" })}
                        onClick={() => { setMode("login"); setError(""); }}
                    >
                        Sign In
                    </button>
                    <button
                        type="button"
                        class={cx(styles.segment, { [styles.segmentActive]: mode === "register" })}
                        onClick={() => { setMode("register"); setError(""); }}
                    >
                        Create Account
                    </button>
                </div>

                {error && <div class={cx(ui.banner, ui.bannerError)}>{error}</div>}

                <form onSubmit={handleSubmit}>
                    {mode === "register" && (
                        <div class={styles.nameRow}>
                            <div class={ui.field}>
                                <label>First Name</label>
                                <input class={ui.input} type="text" required value={firstName} onInput={(e) => setFirstName(e.currentTarget.value)} />
                            </div>
                            <div class={ui.field}>
                                <label>Last Name</label>
                                <input class={ui.input} type="text" required value={lastName} onInput={(e) => setLastName(e.currentTarget.value)} />
                            </div>
                        </div>
                    )}

                    <div class={ui.field}>
                        <label>Username</label>
                        <input class={ui.input} type="text" required minLength={3} autoComplete="username" value={username} onInput={(e) => setUsername(e.currentTarget.value)} />
                    </div>

                    <div class={ui.field}>
                        <label>Password</label>
                        <input
                            class={ui.input}
                            type="password"
                            required
                            minLength={mode === "register" ? 8 : 1}
                            autoComplete={mode === "login" ? "current-password" : "new-password"}
                            value={password}
                            onInput={(e) => setPassword(e.currentTarget.value)}
                        />
                    </div>

                    <button class={cx(ui.btn, ui.btnPrimary)} type="submit" disabled={loading}>
                        {loading ? "Loading..." : mode === "login" ? "Sign In" : "Create Account"}
                    </button>

                    <button type="button" class={cx(ui.btn, ui.btnGhost)} style="margin-top:10px;" onClick={onBack}>
                        ← Back to Team Join
                    </button>
                </form>
            </div>
        </main>
    );
}