import fp from "fastify-plugin";
import fastifyJwt from "@fastify/jwt";

export default fp(async function authPlugin(fastify) {
    if (!process.env.JWT_SECRET) {
        throw new Error("Missing JWT_SECRET environment variable");
    }

    fastify.register(fastifyJwt, {
        secret: process.env.JWT_SECRET,
        sign: { expiresIn: "24h" }
    });

    fastify.decorate("authenticate", async (request, reply) => {
        try {
            await request.jwtVerify();
        } catch {
            return reply.code(401).send({ error: "Authentication required" });
        }
    });

    fastify.decorate("requireOrganizer", async (request, reply) => {
        try {
            await request.jwtVerify();
        } catch {
            return reply.code(401).send({ error: "Authentication required" });
        }

        if (!["organizer", "admin"].includes(request.user.role)) {
            return reply.code(403).send({ error: "Organizer privileges required" });
        }
    });
});