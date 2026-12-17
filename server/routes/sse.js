function verifySseUser(fastify, request) {
    const authHeader = request.headers.authorization;
    const token = authHeader?.startsWith("Bearer ")
        ? authHeader.slice(7)
        : request.query?.token;

    if (!token) return null;

    try {
        return fastify.jwt.verify(token);
    } catch {
        return null;
    }
}

export default async function sseRoutes(fastify) {
    fastify.get("/team", async (request, reply) => {
        const user = verifySseUser(fastify, request);
        if (!user) return reply.code(401).send({ error: "Authentication required" });

        const [rows] = await fastify.mysql.execute(
            "SELECT team_id FROM users WHERE id = ?",
            [user.id]
        );

        const teamId = rows[0]?.team_id;
        if (!teamId) return reply.code(400).send({ error: "You must join a team first" });

        fastify.sse.subscribeTeam(teamId, request, reply);
    });

    fastify.get("/admin", async (request, reply) => {
        const user = verifySseUser(fastify, request);
        if (!user) return reply.code(401).send({ error: "Authentication required" });

        if (!["organizer", "admin"].includes(user.role)) {
            return reply.code(403).send({ error: "Organizer privileges required" });
        }

        fastify.sse.subscribeAdmin(request, reply);
    });
}