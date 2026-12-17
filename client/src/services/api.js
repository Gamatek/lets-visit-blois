const TOKEN_KEY = "lvb_token";
const PENDING_JOIN_KEY = "lvb_pending_join";

export const storage = {
    getToken: () => localStorage.getItem(TOKEN_KEY),
    setToken: (token) => localStorage.setItem(TOKEN_KEY, token),
    clearToken: () => localStorage.removeItem(TOKEN_KEY),
    getPendingJoin: () => localStorage.getItem(PENDING_JOIN_KEY),
    setPendingJoin: (code) => localStorage.setItem(PENDING_JOIN_KEY, code),
    clearPendingJoin: () => localStorage.removeItem(PENDING_JOIN_KEY),
    getDraft: (stepId) => localStorage.getItem(`lvb_draft_${stepId}`) || "",
    setDraft: (stepId, val) => localStorage.setItem(`lvb_draft_${stepId}`, val),
    clearDraft: (stepId) => localStorage.removeItem(`lvb_draft_${stepId}`)
};

async function request(path, options = {}) {
    const token = storage.getToken();
    const headers = {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...options.headers
    };

    const res = await fetch(path, {
        ...options,
        headers,
        body: options.body ? JSON.stringify(options.body) : undefined
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        const err = new Error(data.error || `Request failed (${res.status})`);
        err.status = res.status;
        throw err;
    }
    return data;
}

export const api = {
    auth: {
        register: (payload) => request("/api/auth/register", { method: "POST", body: payload }),
        login: (payload) => request("/api/auth/login", { method: "POST", body: payload }),
        me: () => request("/api/auth/me")
    },
    teams: {
        join: (joinCode) => request("/api/teams/join", { method: "POST", body: { joinCode } })
    },
    rally: {
        getState: () => request("/api/rally/state"),
        checkLocation: (lat, lng) => request("/api/rally/location", { method: "POST", body: { lat, lng } }),
        unlockClue: (stepId) => request(`/api/rally/steps/${stepId}/clue`, { method: "POST" }),
        submitAnswer: (stepId, payload) =>
            request(`/api/rally/steps/${stepId}/answer`, { method: "POST", body: payload })
    },
    admin: {
        getDashboard: () => request("/api/admin/dashboard"),
        getAlerts: () => request("/api/admin/alerts"),
        resolveAlert: (id) => request(`/api/admin/alerts/${id}/resolve`, { method: "PATCH" }),
        getPendingSubmissions: () => request("/api/admin/submissions/pending"),
        gradeSubmission: (id, payload) =>
            request(`/api/admin/submissions/${id}`, { method: "PATCH", body: payload }),
        getEvents: () => request("/api/admin/events"),
        createEvent: (payload) => request("/api/admin/events", { method: "POST", body: payload }),
        deleteEvent: (id) => request(`/api/admin/events/${id}`, { method: "DELETE" }),
        createTeam: (payload) => request("/api/admin/teams", { method: "POST", body: payload }),
        updateTeam: (id, payload) => request(`/api/admin/teams/${id}`, { method: "PUT", body: payload }),
        resetTeam: (id) => request(`/api/admin/teams/${id}/reset`, { method: "POST" }),
        deleteTeam: (id) => request(`/api/admin/teams/${id}`, { method: "DELETE" }),
        getSteps: (eventId) => request(`/api/admin/steps${eventId ? `?eventId=${eventId}` : ""}`),
        createStep: (payload) => request("/api/admin/steps", { method: "POST", body: payload }),
        updateStep: (id, payload) => request(`/api/admin/steps/${id}`, { method: "PUT", body: payload }),
        deleteStep: (id) => request(`/api/admin/steps/${id}`, { method: "DELETE" }),
        getUsers: () => request("/api/admin/users"),
        updateUserRole: (id, role) => request(`/api/admin/users/${id}/role`, { method: "PATCH", body: { role } }),
        async downloadCsv() {
            const res = await fetch("/api/admin/export", {
                headers: { Authorization: `Bearer ${storage.getToken()}` }
            });
            if (!res.ok) throw new Error("Failed to export CSV");
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = "lets-visit-blois-results.csv";
            a.click();
            URL.revokeObjectURL(url);
        }
    }
};

export function createSseStream(channel) {
    const token = storage.getToken();
    if (!token) return null;
    return new EventSource(`/api/sse/${channel}?token=${encodeURIComponent(token)}`);
}