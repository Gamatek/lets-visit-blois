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
    const [session, setSession] = useState(null);
    const [loading, setLoading] = useState(true);
    const [showOrganizerAuth, setShowOrganizerAuth] = useState(false);
    const [joinFallback, setJoinFallback] = useState({ code: "", error: "" });

    useEffect(() => {
        async function bootstrap() {
            const params = new URLSearchParams(window.location.search);
            const urlCode = params.get("join")?.trim().toUpperCase();

            // 1. Scanned QR code (?join=BLOIS-01) -> join immediately with zero account!
            if (urlCode) {
                params.delete("join");
                const cleanUrl = window.location.pathname + (params.toString() ? `?${params}` : "");
                window.history.replaceState({}, "", cleanUrl);

                try {
                    const data = await api.teams.join(urlCode);
                    storage.setToken(data.token);
                    setSession({ type: "team", role: "participant", teamId: data.team.id, team: data.team });
                    setLoading(false);
                    return;
                } catch (err) {
                    setJoinFallback({ code: urlCode, error: err.message });
                    setLoading(false);
                    return;
                }
            }

            // 2. Otherwise restore existing team or organizer session
            if (!storage.getToken()) {
                setLoading(false);
                return;
            }

            try {
                const me = await api.auth.me();
                setSession(me);
            } catch {
                storage.clearToken();
                setSession(null);
            } finally {
                setLoading(false);
            }
        }

        bootstrap();
    }, []);

    function handleLogout() {
        storage.clearToken();
        setSession(null);
        setShowOrganizerAuth(false);
    }

    if (loading) {
        return (
            <main class={ui.centerScreen}>
                <img src="/trefle.svg" alt="Loading" class={ui.logo} />
                <p class={ui.subtitle}>Loading Let's Visit Blois...</p>
            </main>
        );
    }

    if (!session) {
        if (showOrganizerAuth) {
            return (
                <AuthPage
                    onAuthenticated={(user) => setSession({ type: "user", ...user })}
                    onBack={() => setShowOrganizerAuth(false)}
                />
            );
        }
        return (
            <JoinTeamPage
                initialCode={joinFallback.code}
                initialError={joinFallback.error}
                onJoined={(team) => setSession({ type: "team", role: "participant", teamId: team.id, team })}
                onOpenOrganizer={() => setShowOrganizerAuth(true)}
            />
        );
    }

    if (session.type === "team") {
        return (
            <PlayPage
                onLogout={() => {
                    if (confirm("Leave your team session on this device?")) handleLogout();
                }}
            />
        );
    }

    if (["organizer", "admin"].includes(session.role)) {
        return <AdminPage user={session} onLogout={handleLogout} />;
    }

    // Newly registered SAM member waiting to be promoted to "organizer" by an admin
    return (
        <main class={ui.centerScreen}>
            <div class={ui.card} style="text-align:center;">
                <img src="/trefle.svg" alt="Pending" class={ui.logo} />
                <h1 class={ui.title}>Access Pending</h1>
                <p class={ui.subtitle}>
                    Your organizer account <strong>@{session.username}</strong> has been created.
                    Ask an administrator to grant you Organizer access in the Users tab.
                </p>
                <button type="button" class={cx(ui.btn, ui.btnSecondary)} onClick={handleLogout}>
                    Back to Home
                </button>
            </div>
        </main>
    );
}

render(<App/>, document.getElementById("app"));