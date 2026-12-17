import { generateJoinCode } from "../utils.js";

export default async function adminRoutes(fastify) {
    fastify.addHook("onRequest", fastify.requireOrganizer);

    fastify.get("/dashboard", async () => {
        const [teams] = await fastify.mysql.execute(`
            SELECT t.id, t.name, t.establishment, t.join_code AS joinCode,
                   t.start_step AS startStep, t.direction,
                   COUNT(CASE WHEN tp.completed_at IS NOT NULL THEN 1 END) AS completedSteps,
                   COUNT(CASE WHEN tp.status = 'pending' THEN 1 END) AS pendingReviews,
                   COALESCE(SUM(tp.points_earned), 0) AS totalScore
            FROM teams t
            LEFT JOIN team_progress tp ON tp.team_id = t.id
            GROUP BY t.id
            ORDER BY totalScore DESC, completedSteps DESC
        `);
        return teams;
    });

    fastify.get("/submissions/pending", async () => {
        const [rows] = await fastify.mysql.execute(`
            SELECT tp.id, tp.submitted_answer AS submittedAnswer, tp.used_clue AS usedClue,
                   tp.completed_at AS completedAt,
                   t.name AS teamName,
                   s.number AS stepNumber, s.position_name AS positionName,
                   s.question, s.official_answer AS officialAnswer, s.max_points AS maxPoints
            FROM team_progress tp
            JOIN teams t ON t.id = tp.team_id
            JOIN steps s ON s.id = tp.step_id
            WHERE tp.status = 'pending'
            ORDER BY tp.completed_at ASC
        `);
        return rows;
    });

    fastify.patch("/submissions/:id", {
        schema: {
            body: {
                type: "object",
                required: ["status", "pointsEarned"],
                properties: {
                    status: { type: "string", enum: ["correct", "partial", "incorrect"] },
                    pointsEarned: { type: "integer", minimum: 0 }
                }
            }
        }
    }, async (request, reply) => {
        const { status, pointsEarned } = request.body;
        const submissionId = Number(request.params.id);

        const [subRows] = await fastify.mysql.execute("SELECT team_id, step_id FROM team_progress WHERE id = ?", [submissionId]);
        if (!subRows[0]) return reply.code(404).send({ error: "Submission not found" });

        await fastify.mysql.execute(
            "UPDATE team_progress SET status = ?, points_earned = ? WHERE id = ?",
            [status, pointsEarned, submissionId]
        );

        fastify.sse.notifyTeam(subRows[0].team_id, "submission_graded", {
            stepId: subRows[0].step_id,
            status,
            pointsEarned
        });
        fastify.sse.notifyAdmins("dashboard_updated", { submissionId });

        return { updated: true };
    });

    fastify.post("/events", {
        schema: {
            body: {
                type: "object",
                required: ["name"],
                properties: {
                    name: { type: "string", minLength: 1, maxLength: 255 },
                    isActive: { type: "boolean", default: false }
                }
            }
        }
    }, async (request, reply) => {
        const { name, isActive = false } = request.body;
        const [result] = await fastify.mysql.execute(
            "INSERT INTO events (created_at, name, is_active) VALUES (?, ?, ?)",
            [Date.now(), name.trim(), isActive]
        );
        return reply.code(201).send({ id: result.insertId, name: name.trim(), isActive });
    });

    fastify.post("/teams", {
        schema: {
            body: {
                type: "object",
                required: ["eventId", "name"],
                properties: {
                    eventId: { type: "integer" },
                    name: { type: "string", minLength: 1, maxLength: 255 },
                    establishment: { type: ["string", "null"], maxLength: 255 },
                    startStep: { type: "integer", minimum: 1, default: 1 },
                    direction: { type: "string", enum: ["forward", "reverse"], default: "forward" },
                    joinCode: { type: "string", minLength: 2, maxLength: 16 }
                }
            }
        }
    }, async (request, reply) => {
        const {
            eventId, name, establishment = null,
            startStep = 1, direction = "forward", joinCode
        } = request.body;
        const code = (joinCode || generateJoinCode()).trim().toUpperCase();

        try {
            const [result] = await fastify.mysql.execute(
                `INSERT INTO teams (created_at, event_id, name, establishment, join_code, start_step, direction)
                 VALUES (?, ?, ?, ?, ?, ?, ?)`,
                [Date.now(), eventId, name.trim(), establishment, code, startStep, direction]
            );
            return reply.code(201).send({ id: result.insertId, joinCode: code });
        } catch (err) {
            if (err.code === "ER_DUP_ENTRY") {
                return reply.code(409).send({ error: "Join code already in use" });
            }
            throw err;
        }
    });

    fastify.post("/steps", {
        schema: {
            body: {
                type: "object",
                required: ["eventId", "number", "lat", "lng", "positionName", "question", "officialAnswer"],
                properties: {
                    eventId: { type: "integer" },
                    number: { type: "integer", minimum: 1 },
                    lat: { type: "number", minimum: -90, maximum: 90 },
                    lng: { type: "number", minimum: -180, maximum: 180 },
                    positionName: { type: "string", minLength: 1, maxLength: 255 },
                    radiusMeters: { type: "integer", minimum: 5, maximum: 500, default: 25 },
                    question: { type: "string", minLength: 1 },
                    questionType: { type: "string", enum: ["mcq", "short_text", "open"], default: "open" },
                    options: { type: ["array", "null"], items: { type: "string" } },
                    acceptedAnswers: { type: ["array", "null"], items: { type: "string" } },
                    officialAnswer: { type: "string", minLength: 1 },
                    clue: { type: ["string", "null"] },
                    maxPoints: { type: "integer", minimum: 1, default: 10 }
                }
            }
        }
    }, async (request, reply) => {
        const {
            eventId, number, lat, lng, positionName, radiusMeters = 25,
            question, questionType = "open", options = null, acceptedAnswers = null,
            officialAnswer, clue = null, maxPoints = 10
        } = request.body;

        try {
            const [result] = await fastify.mysql.execute(
                `INSERT INTO steps (
                    created_at, event_id, number, position, position_name, radius_meters,
                    question, question_type, options, accepted_answers, official_answer, clue, max_points
                 ) VALUES (?, ?, ?, ST_SRID(POINT(?, ?), 4326), ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    Date.now(), eventId, number, lng, lat, positionName.trim(), radiusMeters,
                    question, questionType,
                    options ? JSON.stringify(options) : null,
                    acceptedAnswers ? JSON.stringify(acceptedAnswers) : null,
                    officialAnswer, clue, maxPoints
                ]
            );
            return reply.code(201).send({ id: result.insertId });
        } catch (err) {
            if (err.code === "ER_DUP_ENTRY") {
                return reply.code(409).send({ error: "A step with this number already exists for this event" });
            }
            throw err;
        }
    });
}