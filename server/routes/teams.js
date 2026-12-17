export default async function teamsRoutes(fastify) {
    fastify.post("/join", {
        onRequest: [fastify.authenticate],
        schema: {
            body: {
                type: "object",
                required: ["joinCode"],
                properties: {
                    joinCode: { type: "string", minLength: 2, maxLength: 16 }
                }
            }
        }
    }, async (request, reply) => {
        const joinCode = request.body.joinCode.trim().toUpperCase();

        const [teams] = await fastify.mysql.execute(
            "SELECT id, event_id AS eventId, name, establishment, start_step AS startStep, direction FROM teams WHERE join_code = ?",
            [joinCode]
        );

        const team = teams[0];
        if (!team) {
            return reply.code(404).send({ error: "Team join code not found" });
        }

        await fastify.mysql.execute(
            "UPDATE users SET team_id = ? WHERE id = ?",
            [team.id, request.user.id]
        );

        return { message: `Joined team ${team.name}`, team };
    });
}