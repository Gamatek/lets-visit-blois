import fp from "fastify-plugin";

function formatSseEvent(event, data) {
    return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export default fp(async function ssePlugin(fastify) {
    const teamClients = new Map(); // teamId -> Set<ServerResponse>
    const adminClients = new Set(); // Set<ServerResponse>

    function setupStream(request, reply, onCleanup) {
        reply.hijack();
        const res = reply.raw;

        res.writeHead(200, {
            ...reply.getHeaders(), // Preserve CORS headers
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-cache, no-transform",
            Connection: "keep-alive",
            "X-Accel-Buffering": "no" // Disable reverse-proxy buffering (Nginx)
        });

        res.write(formatSseEvent("connected", { timestamp: Date.now() }));

        // Keep-alive ping to prevent mobile network / proxy timeouts
        const heartbeat = setInterval(() => {
            if (!res.writableEnded) res.write(": ping\n\n");
        }, 25_000);

        request.raw.on("close", () => {
            clearInterval(heartbeat);
            onCleanup(res);
        });

        return res;
    }

    function broadcast(clients, event, data) {
        if (!clients || clients.size === 0) return;
        const payload = formatSseEvent(event, data);
        for (const res of clients) {
            if (!res.writableEnded) res.write(payload);
        }
    }

    fastify.decorate("sse", {
        subscribeTeam(teamId, request, reply) {
            let clients = teamClients.get(teamId);
            if (!clients) {
                clients = new Set();
                teamClients.set(teamId, clients);
            }

            const res = setupStream(request, reply, (closedRes) => {
                clients.delete(closedRes);
                if (clients.size === 0) teamClients.delete(teamId);
            });

            clients.add(res);
        },

        subscribeAdmin(request, reply) {
            const res = setupStream(request, reply, (closedRes) => {
                adminClients.delete(closedRes);
            });

            adminClients.add(res);
        },

        notifyTeam(teamId, event, data) {
            broadcast(teamClients.get(teamId), event, data);
        },

        notifyAdmins(event, data) {
            broadcast(adminClients, event, data);
        }
    });
});