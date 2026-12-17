import crypto from "node:crypto";

export default async function teamsRoutes(fastify) {
    fastify.post("/join", {
        config: { rateLimit: { max: 15, timeWindow: "1 minute" } },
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
            `SELECT id, event_id AS eventId, name, establishment,
                    join_code AS joinCode, start_step AS startStep, direction
             FROM teams WHERE join_code = ?`,
            [joinCode]
        );

        const team = teams[0];
        if (!team) {
            return reply.code(404).send({ error: "Team join code not found" });
        }

        const token = fastify.jwt.sign({
            type: "team",
            teamId: team.id,
            deviceId: crypto.randomUUID(),
            role: "participant"
        });

        return { token, team };
    });
}