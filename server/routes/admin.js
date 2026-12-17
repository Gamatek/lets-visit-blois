import { generateJoinCode, parseJsonField, toCsv } from "../utils.js";

const stepBodySchema = {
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
};

export default async function adminRoutes(fastify) {
    fastify.addHook("onRequest", fastify.requireOrganizer);

    // Dashboard / Leaderboard
    fastify.get("/dashboard", async () => {
        const [teams] = await fastify.mysql.execute(`
            SELECT t.id, t.event_id AS eventId, t.name, t.establishment, t.join_code AS joinCode,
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

    // GPS Anti-Spoofing Alerts
    fastify.get("/alerts", async () => {
        const [rows] = await fastify.mysql.execute(`
            SELECT a.id, a.distance_meters AS distanceMeters, a.elapsed_seconds AS elapsedSeconds,
                a.speed_kmh AS speedKmh, a.created_at AS createdAt,
                t.name AS teamName, COALESCE(u.username, 'team device') AS username
            FROM gps_alerts a
            JOIN teams t ON t.id = a.team_id
            LEFT JOIN users u ON u.id = a.user_id
            WHERE a.resolved = FALSE
            ORDER BY a.created_at DESC
        `);
        return rows;
    });

    fastify.patch("/alerts/:id/resolve", async (request, reply) => {
        const [result] = await fastify.mysql.execute(
            "UPDATE gps_alerts SET resolved = TRUE WHERE id = ?",
            [Number(request.params.id)]
        );
        if (result.affectedRows === 0) return reply.code(404).send({ error: "Alert not found" });
        fastify.sse.notifyAdmins("dashboard_updated", {});
        return { resolved: true };
    });

    // Submissions Review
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

        const [subRows] = await fastify.mysql.execute(
            "SELECT team_id, step_id FROM team_progress WHERE id = ?",
            [submissionId]
        );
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

    // Events CRUD
    fastify.get("/events", async () => {
        const [rows] = await fastify.mysql.execute(
            "SELECT id, name, is_active AS isActive, created_at AS createdAt FROM events ORDER BY id DESC"
        );
        return rows;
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

    fastify.delete("/events/:id", async (request, reply) => {
        const [result] = await fastify.mysql.execute("DELETE FROM events WHERE id = ?", [Number(request.params.id)]);
        if (result.affectedRows === 0) return reply.code(404).send({ error: "Event not found" });
        return { deleted: true };
    });

    // Teams CRUD + Reset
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
            fastify.sse.notifyAdmins("dashboard_updated", {});
            return reply.code(201).send({ id: result.insertId, joinCode: code });
        } catch (err) {
            if (err.code === "ER_DUP_ENTRY") {
                return reply.code(409).send({ error: "Join code already in use" });
            }
            throw err;
        }
    });

    fastify.put("/teams/:id", {
        schema: {
            body: {
                type: "object",
                required: ["name", "startStep", "direction"],
                properties: {
                    name: { type: "string", minLength: 1, maxLength: 255 },
                    establishment: { type: ["string", "null"], maxLength: 255 },
                    startStep: { type: "integer", minimum: 1 },
                    direction: { type: "string", enum: ["forward", "reverse"] }
                }
            }
        }
    }, async (request, reply) => {
        const { name, establishment = null, startStep, direction } = request.body;
        const [result] = await fastify.mysql.execute(
            "UPDATE teams SET name = ?, establishment = ?, start_step = ?, direction = ? WHERE id = ?",
            [name.trim(), establishment, startStep, direction, Number(request.params.id)]
        );
        if (result.affectedRows === 0) return reply.code(404).send({ error: "Team not found" });
        fastify.sse.notifyAdmins("dashboard_updated", {});
        return { updated: true };
    });

    fastify.post("/teams/:id/reset", async (request, reply) => {
        const teamId = Number(request.params.id);
        await fastify.mysql.execute("DELETE FROM team_progress WHERE team_id = ?", [teamId]);
        await fastify.mysql.execute("DELETE FROM gps_alerts WHERE team_id = ?", [teamId]);
        fastify.sse.notifyTeam(teamId, "team_reset", {});
        fastify.sse.notifyAdmins("dashboard_updated", {});
        return { reset: true };
    });

    fastify.delete("/teams/:id", async (request, reply) => {
        const [result] = await fastify.mysql.execute("DELETE FROM teams WHERE id = ?", [Number(request.params.id)]);
        if (result.affectedRows === 0) return reply.code(404).send({ error: "Team not found" });
        fastify.sse.notifyAdmins("dashboard_updated", {});
        return { deleted: true };
    });

    // Steps CRUD
    fastify.get("/steps", async (request) => {
        const eventId = request.query.eventId ? Number(request.query.eventId) : null;
        const sql = `
            SELECT id, event_id AS eventId, number, position_name AS positionName,
                   ST_Latitude(position) AS lat, ST_Longitude(position) AS lng,
                   radius_meters AS radiusMeters, question, question_type AS questionType,
                   options, accepted_answers AS acceptedAnswers,
                   official_answer AS officialAnswer, clue, max_points AS maxPoints
            FROM steps
            ${eventId ? "WHERE event_id = ?" : ""}
            ORDER BY event_id ASC, number ASC
        `;
        const [rows] = await fastify.mysql.execute(sql, eventId ? [eventId] : []);
        return rows.map((row) => ({
            ...row,
            options: parseJsonField(row.options),
            acceptedAnswers: parseJsonField(row.acceptedAnswers)
        }));
    });

    fastify.post("/steps", { schema: { body: stepBodySchema } }, async (request, reply) => {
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

    fastify.put("/steps/:id", { schema: { body: stepBodySchema } }, async (request, reply) => {
        const {
            eventId, number, lat, lng, positionName, radiusMeters = 25,
            question, questionType = "open", options = null, acceptedAnswers = null,
            officialAnswer, clue = null, maxPoints = 10
        } = request.body;

        try {
            const [result] = await fastify.mysql.execute(
                `UPDATE steps
                 SET event_id = ?, number = ?, position = ST_SRID(POINT(?, ?), 4326),
                     position_name = ?, radius_meters = ?, question = ?, question_type = ?,
                     options = ?, accepted_answers = ?, official_answer = ?, clue = ?, max_points = ?
                 WHERE id = ?`,
                [
                    eventId, number, lng, lat, positionName.trim(), radiusMeters,
                    question, questionType,
                    options ? JSON.stringify(options) : null,
                    acceptedAnswers ? JSON.stringify(acceptedAnswers) : null,
                    officialAnswer, clue, maxPoints, Number(request.params.id)
                ]
            );
            if (result.affectedRows === 0) return reply.code(404).send({ error: "Step not found" });
            return { updated: true };
        } catch (err) {
            if (err.code === "ER_DUP_ENTRY") {
                return reply.code(409).send({ error: "A step with this number already exists for this event" });
            }
            throw err;
        }
    });

    fastify.delete("/steps/:id", async (request, reply) => {
        const [result] = await fastify.mysql.execute("DELETE FROM steps WHERE id = ?", [Number(request.params.id)]);
        if (result.affectedRows === 0) return reply.code(404).send({ error: "Step not found" });
        return { deleted: true };
    });

    // Users & Role Management (Promoting SAM members to organizer — admin only)
    fastify.get("/users", async () => {
        const [rows] = await fastify.mysql.execute(`
            SELECT u.id, u.username, u.first_name AS firstName, u.last_name AS lastName,
                   u.role, t.name AS teamName
            FROM users u
            LEFT JOIN teams t ON t.id = u.team_id
            ORDER BY FIELD(u.role, 'admin', 'organizer', 'participant'), u.username ASC
        `);
        return rows;
    });

    fastify.patch("/users/:id/role", {
        schema: {
            body: {
                type: "object",
                required: ["role"],
                properties: {
                    role: { type: "string", enum: ["participant", "organizer"] }
                }
            }
        }
    }, async (request, reply) => {
        if (request.user.role !== "admin") {
            return reply.code(403).send({ error: "Only administrators can change user roles" });
        }

        const targetId = Number(request.params.id);
        if (targetId === request.user.id) {
            return reply.code(400).send({ error: "You cannot change your own role" });
        }

        const [result] = await fastify.mysql.execute(
            "UPDATE users SET role = ? WHERE id = ? AND role != 'admin'",
            [request.body.role, targetId]
        );
        if (result.affectedRows === 0) return reply.code(404).send({ error: "User not found or protected" });
        return { updated: true };
    });

    // CSV Export of team answers & scores
    fastify.get("/export", async (request, reply) => {
        const [rows] = await fastify.mysql.execute(`
            SELECT t.name AS teamName, t.establishment, t.join_code AS joinCode,
                   s.number AS stepNumber, s.position_name AS positionName,
                   tp.status, tp.used_clue AS usedClue, tp.points_earned AS pointsEarned,
                   tp.submitted_answer AS submittedAnswer
            FROM teams t
            LEFT JOIN team_progress tp ON tp.team_id = t.id AND tp.completed_at IS NOT NULL
            LEFT JOIN steps s ON s.id = tp.step_id
            ORDER BY t.name ASC, s.number ASC
        `);

        const csv = toCsv(
            ["Team", "Establishment", "Join Code", "Step #", "Location", "Status", "Used Clue", "Points", "Submitted Answer"],
            rows.map((r) => [
                r.teamName, r.establishment || "", r.joinCode,
                r.stepNumber ?? "", r.positionName ?? "", r.status ?? "not_started",
                r.usedClue ? "Yes" : "No", r.pointsEarned ?? 0, r.submittedAnswer ?? ""
            ])
        );

        reply
            .header("Content-Type", "text/csv; charset=utf-8")
            .header("Content-Disposition", 'attachment; filename="lets-visit-blois-results.csv"')
            .send(csv);
    });
}