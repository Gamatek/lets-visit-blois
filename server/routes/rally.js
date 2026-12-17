import { orderStepsForTeam, evaluateAnswer, parseJsonField, detectGpsSpoofing } from "../utils.js";

const lastUserPings = new Map(); // userId -> { lat, lng, timestamp }

async function getSessionTeam(fastify, jwtUser) {
    if (jwtUser.teamId) {
        const [rows] = await fastify.mysql.execute("SELECT * FROM teams WHERE id = ?", [jwtUser.teamId]);
        return rows[0] || null;
    }
    return null;
}

async function getOrderedRallyData(fastify, team) {
    const [steps] = await fastify.mysql.execute(
        `SELECT id, number, position_name, radius_meters,
                ST_Latitude(position) AS lat, ST_Longitude(position) AS lng
         FROM steps
         WHERE event_id = ?
         ORDER BY number ASC`,
        [team.event_id]
    );

    const [progress] = await fastify.mysql.execute(
        "SELECT step_id, status, used_clue, points_earned, completed_at FROM team_progress WHERE team_id = ?",
        [team.id]
    );

    const progressByStep = new Map(progress.map((p) => [p.step_id, p]));
    const reordered = orderStepsForTeam(steps, team.start_step, team.direction);

    const orderedSteps = reordered.map((step, idx) => {
        const prog = progressByStep.get(step.id);
        return {
            rank: idx + 1,
            id: step.id,
            number: step.number,
            positionName: step.position_name,
            lat: step.lat,
            lng: step.lng,
            radiusMeters: step.radius_meters,
            completed: Boolean(prog?.completed_at),
            status: prog?.status || "locked",
            usedClue: Boolean(prog?.used_clue),
            pointsEarned: prog?.points_earned || 0
        };
    });

    const currentStep = orderedSteps.find((s) => !s.completed) || null;
    const totalScore = orderedSteps.reduce((sum, s) => sum + s.pointsEarned, 0);
    const completedCount = orderedSteps.filter((s) => s.completed).length;

    return { orderedSteps, currentStep, totalScore, completedCount };
}

export default async function rallyRoutes(fastify) {
    fastify.addHook("onRequest", fastify.authenticate);

    fastify.get("/state", async (request, reply) => {
        const team = await getSessionTeam(fastify, request.user);
        if (!team) return reply.code(400).send({ error: "You must join a team first" });

        const { orderedSteps, currentStep, totalScore, completedCount } =
            await getOrderedRallyData(fastify, team);

        return {
            team: { id: team.id, name: team.name, direction: team.direction, startStep: team.start_step },
            totalScore,
            completedCount,
            totalSteps: orderedSteps.length,
            finished: currentStep === null && orderedSteps.length > 0,
            currentStep,
            steps: orderedSteps
        };
    });

    fastify.post("/location", {
        config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
        schema: {
            body: {
                type: "object",
                required: ["lat", "lng"],
                properties: {
                    lat: { type: "number", minimum: -90, maximum: 90 },
                    lng: { type: "number", minimum: -180, maximum: 180 }
                }
            }
        }
    }, async (request, reply) => {
        const team = await getSessionTeam(fastify, request.user);
        if (!team) return reply.code(400).send({ error: "You must join a team first" });

        const { lat, lng } = request.body;
        const now = Date.now();
        const pingKey = request.user.deviceId || `user-${request.user.id}`;
        const prevPing = lastUserPings.get(pingKey);
        const nextPing = { lat, lng, timestamp: now };
        lastUserPings.set(pingKey, nextPing);

        // Anti-spoofing check (impossible walking speed / GPS teleportation)
        const spoofCheck = detectGpsSpoofing(prevPing, nextPing);
        if (spoofCheck.suspicious) {
            await fastify.mysql.execute(
                `INSERT INTO gps_alerts (team_id, user_id, distance_meters, elapsed_seconds, speed_kmh, created_at)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [team.id, request.user.id || null, spoofCheck.distanceMeters, spoofCheck.elapsedSeconds, spoofCheck.speedKmh, now]
            );
            fastify.sse.notifyAdmins("cheat_alert", {
                teamId: team.id,
                teamName: team.name,
                distanceMeters: spoofCheck.distanceMeters,
                speedKmh: spoofCheck.speedKmh
            });
        }

        const { currentStep } = await getOrderedRallyData(fastify, team);
        if (!currentStep) return { finished: true, unlocked: false };

        const [rows] = await fastify.mysql.execute(
            `SELECT id, number, position_name, radius_meters, question, question_type, options,
                    (clue IS NOT NULL AND clue != '') AS has_clue, max_points,
                    ROUND(ST_Distance_Sphere(position, ST_SRID(POINT(?, ?), 4326))) AS distance_meters
             FROM steps WHERE id = ?`,
            [lng, lat, currentStep.id]
        );

        const step = rows[0];
        const unlocked = step.distance_meters <= step.radius_meters;

        if (!unlocked) {
            return {
                unlocked: false,
                stepId: step.id,
                distanceMeters: step.distance_meters,
                radiusMeters: step.radius_meters
            };
        }

        return {
            unlocked: true,
            distanceMeters: step.distance_meters,
            step: {
                id: step.id,
                number: step.number,
                positionName: step.position_name,
                question: step.question,
                questionType: step.question_type,
                options: parseJsonField(step.options),
                hasClue: Boolean(step.has_clue),
                maxPoints: step.max_points
            }
        };
    });

    fastify.post("/steps/:stepId/clue", async (request, reply) => {
        const team = await getSessionTeam(fastify, request.user);
        if (!team) return reply.code(400).send({ error: "You must join a team first" });

        const stepId = Number(request.params.stepId);
        const [rows] = await fastify.mysql.execute(
            "SELECT id, clue FROM steps WHERE id = ? AND event_id = ?",
            [stepId, team.event_id]
        );

        if (!rows[0]?.clue) {
            return reply.code(404).send({ error: "No clue available for this step" });
        }

        await fastify.mysql.execute(
            `INSERT INTO team_progress (team_id, step_id, used_clue, status)
             VALUES (?, ?, TRUE, 'in_progress')
             ON DUPLICATE KEY UPDATE used_clue = TRUE`,
            [team.id, stepId]
        );

        fastify.sse.notifyTeam(team.id, "clue_unlocked", { stepId, clue: rows[0].clue });

        return { clue: rows[0].clue };
    });

    fastify.post("/steps/:stepId/answer", {
        schema: {
            body: {
                type: "object",
                required: ["answer", "lat", "lng"],
                properties: {
                    answer: { type: "string", minLength: 1, maxLength: 2000 },
                    lat: { type: "number", minimum: -90, maximum: 90 },
                    lng: { type: "number", minimum: -180, maximum: 180 }
                }
            }
        }
    }, async (request, reply) => {
        const team = await getSessionTeam(fastify, request.user);
        if (!team) return reply.code(400).send({ error: "You must join a team first" });

        const stepId = Number(request.params.stepId);
        const { answer, lat, lng } = request.body;

        const [stepRows] = await fastify.mysql.execute(
            `SELECT *, ROUND(ST_Distance_Sphere(position, ST_SRID(POINT(?, ?), 4326))) AS distance_meters
             FROM steps WHERE id = ? AND event_id = ?`,
            [lng, lat, stepId, team.event_id]
        );

        const step = stepRows[0];
        if (!step) return reply.code(404).send({ error: "Step not found" });

        if (step.distance_meters > step.radius_meters + 15) {
            return reply.code(403).send({
                error: "You are too far from the checkpoint to submit an answer",
                distanceMeters: step.distance_meters
            });
        }

        const [existingRows] = await fastify.mysql.execute(
            "SELECT * FROM team_progress WHERE team_id = ? AND step_id = ?",
            [team.id, stepId]
        );
        const existing = existingRows[0];

        if (existing?.completed_at) {
            return reply.code(409).send({ error: "This step has already been completed by your team" });
        }

        const usedClue = Boolean(existing?.used_clue);
        const { status, pointsEarned } = evaluateAnswer(step, answer, usedClue);

        await fastify.mysql.execute(
            `INSERT INTO team_progress (team_id, step_id, submitted_answer, status, used_clue, points_earned, completed_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
                submitted_answer = VALUES(submitted_answer),
                status = VALUES(status),
                points_earned = VALUES(points_earned),
                completed_at = VALUES(completed_at)`,
            [team.id, stepId, answer.trim(), status, usedClue, pointsEarned, Date.now()]
        );

        fastify.sse.notifyTeam(team.id, "step_completed", { stepId, status, pointsEarned });
        fastify.sse.notifyAdmins("submission_created", { teamId: team.id, stepId, status, pointsEarned });

        return {
            status,
            pointsEarned,
            officialAnswer: step.official_answer
        };
    });
}