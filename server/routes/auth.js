import * as argon2 from "argon2";

export default async function authRoutes(fastify) {
    fastify.post("/register", {
        schema: {
            body: {
                type: "object",
                required: ["username", "password", "firstName", "lastName"],
                properties: {
                    username: { type: "string", minLength: 3, maxLength: 64 },
                    password: { type: "string", minLength: 8, maxLength: 128 },
                    firstName: { type: "string", minLength: 1, maxLength: 255 },
                    lastName: { type: "string", minLength: 1, maxLength: 255 }
                }
            }
        }
    }, async (request, reply) => {
        const username = request.body.username.trim();
        const firstName = request.body.firstName.trim();
        const lastName = request.body.lastName.trim();
        const passwordHash = await argon2.hash(request.body.password);

        try {
            const [result] = await fastify.mysql.execute(
                `INSERT INTO users (created_at, username, password_hash, first_name, last_name)
                 VALUES (?, ?, ?, ?, ?)`,
                [Date.now(), username, passwordHash, firstName, lastName]
            );

            const token = fastify.jwt.sign({
                id: result.insertId,
                username,
                role: "participant"
            });

            return reply.code(201).send({
                token,
                user: { id: result.insertId, username, firstName, lastName, role: "participant", teamId: null }
            });
        } catch (err) {
            if (err.code === "ER_DUP_ENTRY") {
                return reply.code(409).send({ error: "Username already taken" });
            }
            throw err;
        }
    });

    fastify.post("/login", {
        schema: {
            body: {
                type: "object",
                required: ["username", "password"],
                properties: {
                    username: { type: "string" },
                    password: { type: "string" }
                }
            }
        }
    }, async (request, reply) => {
        const username = request.body.username.trim();
        const [rows] = await fastify.mysql.execute(
            "SELECT * FROM users WHERE username = ?",
            [username]
        );

        const user = rows[0];
        if (!user || !(await argon2.verify(user.password_hash, request.body.password))) {
            return reply.code(401).send({ error: "Invalid credentials" });
        }

        const token = fastify.jwt.sign({
            id: user.id,
            username: user.username,
            role: user.role
        });

        return {
            token,
            user: {
                id: user.id,
                username: user.username,
                firstName: user.first_name,
                lastName: user.last_name,
                role: user.role,
                teamId: user.team_id
            }
        };
    });

    fastify.get("/me", { onRequest: [fastify.authenticate] }, async (request, reply) => {
        // Passwordless team session
        if (request.user.type === "team") {
            const [teams] = await fastify.mysql.execute(
                `SELECT id, event_id AS eventId, name, establishment,
                        join_code AS joinCode, start_step AS startStep, direction
                 FROM teams WHERE id = ?`,
                [request.user.teamId]
            );
            if (!teams[0]) return reply.code(404).send({ error: "Team no longer exists" });
            return { type: "team", role: "participant", teamId: teams[0].id, team: teams[0] };
        }

        // Organizer / Admin session
        const [rows] = await fastify.mysql.execute(
            `SELECT id, username, first_name AS firstName, last_name AS lastName, role
             FROM users WHERE id = ?`,
            [request.user.id]
        );
        if (!rows[0]) return reply.code(404).send({ error: "User not found" });
        return { type: "user", ...rows[0] };
    });
}