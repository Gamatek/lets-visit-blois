import "dotenv/config";
import Fastify, { LogController } from "fastify";
import fastifyCors from "@fastify/cors";

import authPlugin from "./plugins/auth.js";
import databasePlugin from "./plugins/database.js";
import ssePlugin from "./plugins/sse.js";

import adminRoutes from "./routes/admin.js";
import authRoutes from "./routes/auth.js";
import rallyRoutes from "./routes/rally.js";
import sseRoutes from "./routes/sse.js";
import teamsRoutes from "./routes/teams.js";


const fastify = Fastify({
    logger: {
        level: process.env.LOG_LEVEL || "info",
        transport: {
            target: "pino-pretty",
            options: {
                translateTime: "SYS:yyyy-mm-dd HH:MM:ss.l",
                ignore: "pid,hostname"
            }
        }
    },
    logController: new LogController({
        disableRequestLogging: !["trace", "debug"].includes(process.env.LOG_LEVEL),
    }),
    trustProxy: true
});

fastify.register(fastifyCors, {
    origin: process.env.CORS_ORIGIN || true,
    credentials: true
});

fastify.register(authPlugin);
fastify.register(databasePlugin);
fastify.register(ssePlugin);

fastify.register(adminRoutes, { prefix: "/api/admin" });
fastify.register(authRoutes, { prefix: "/api/auth" });
fastify.register(rallyRoutes, { prefix: "/api/rally" });
fastify.register(sseRoutes, { prefix: "/api/sse" });
fastify.register(teamsRoutes, { prefix: "/api/teams" });

fastify.listen({
    host: process.env.HOST || "0.0.0.0",
    port: Number(process.env.PORT) || 3000
}).catch((err) => {
    fastify.log.error(err);
    process.exit(1);
});