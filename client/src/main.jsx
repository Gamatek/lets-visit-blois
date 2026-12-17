import { render } from "preact";
import { useState, useEffect } from "preact/hooks";

import { api, storage } from "./services/api.js";

import AdminPage from "./pages/AdminPage.jsx";
import AuthPage from "./pages/AuthPage.jsx";
import JoinTeamPage from "./pages/JoinTeamPage.jsx";
import PlayPage from "./pages/PlayPage.jsx";

import "./index.css";
import ui from "./styles/ui.module.css";

function App() {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);
    const [pendingJoinCode, setPendingJoinCode] = useState(null);

    // Detect ?join=BLOIS-02 from scanned QR code URLs
    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const urlCode = params.get("join")?.trim().toUpperCase();

        if (urlCode) {
            storage.setPendingJoin(urlCode);
            setPendingJoinCode(urlCode);
            // Clean ?join= from URL bar
            params.delete("join");
            const cleanUrl = window.location.pathname + (params.toString() ? `?${params}` : "");
            window.history.replaceState({}, "", cleanUrl);
        } else {
            setPendingJoinCode(storage.getPendingJoin());
        }
    }, []);

    // Restore session on startup
    useEffect(() => {
        async function restoreSession() {
            if (!storage.getToken()) {
                setLoading(false);
                return;
            }
            try {
                const me = await api.auth.me();
                await applyPendingJoinIfNeeded(me);
            } catch {
                storage.clearToken();
                setUser(null);
            } finally {
                setLoading(false);
            }
        }
        restoreSession();
    }, []);

    async function applyPendingJoinIfNeeded(authenticatedUser) {
        const code = storage.getPendingJoin();
        if (code && authenticatedUser.role === "participant" && !authenticatedUser.teamId) {
            try {
                const { team } = await api.teams.join(code);
                storage.clearPendingJoin();
                setPendingJoinCode(null);
                setUser({ ...authenticatedUser, teamId: team.id });
                return;
            } catch {
                // Keep code prefilled on JoinTeamPage if invalid
            }
        }
        setUser(authenticatedUser);
    }

    function handleLogout() {
        storage.clearToken();
        setUser(null);
    }

    if (loading) {
        return (
            <main class={ui.centerScreen}>
                <img src="/trefle.svg" alt="Loading" class={ui.logo} />
                <p class={ui.subtitle}>Loading Let's Visit Blois...</p>
            </main>
        );
    }

    if (!user) {
        return <AuthPage pendingJoinCode={pendingJoinCode} onAuthenticated={applyPendingJoinIfNeeded} />;
    }

    if (["organizer", "admin"].includes(user.role)) {
        return <AdminPage user={user} onLogout={handleLogout} />;
    }

    if (!user.teamId) {
        return (
            <JoinTeamPage
                user={user}
                initialCode={pendingJoinCode || ""}
                onJoined={(team) => {
                    storage.clearPendingJoin();
                    setPendingJoinCode(null);
                    setUser({ ...user, teamId: team.id });
                }}
                onLogout={handleLogout}
            />
        );
    }

    return <PlayPage onLogout={handleLogout} />;
}

render(<App/>, document.getElementById("app"));