import "dotenv/config";
import Fastify, { LogController } from "fastify";
import fastifyCors from "@fastify/cors";
import fastifyHelmet from "@fastify/helmet";
import fastifyRateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import fs from "node:fs";
import path from "node:path";

import authPlugin from "./plugins/auth.js";
import databasePlugin from "./plugins/database.js";
import ssePlugin from "./plugins/sse.js";

import adminRoutes from "./routes/admin.js";
import authRoutes from "./routes/auth.js";
import rallyRoutes from "./routes/rally.js";
import sseRoutes from "./routes/sse.js";
import teamsRoutes from "./routes/teams.js";

const __dirname = import.meta.dirname;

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

fastify.register(fastifyHelmet, {
    crossOriginOpenerPolicy: { policy: "same-origin" },
    referrerPolicy: { policy: "strict-origin-when-cross-origin" },
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            imgSrc: ["'self'", "data:", "https://tile.openstreetmap.org", "https://*.tile.openstreetmap.org"],
            connectSrc: ["'self'", "https://router.project-osrm.org"],
            styleSrc: ["'self'", "'unsafe-inline'"]
        }
    }
});

fastify.register(fastifyRateLimit, {
    global: true,
    max: 120,
    timeWindow: "1 minute"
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

const clientDist = path.resolve(__dirname, "../client/dist");
if (fs.existsSync(clientDist)) {
    fastify.register(fastifyStatic, {
        root: clientDist,
        prefix: "/"
    });

    fastify.setNotFoundHandler((req, res) => {
        if (req.url === "/") {
            return res.sendFile("index.html");
        };
    });
}

fastify.listen({
    host: process.env.HOST || "0.0.0.0",
    port: Number(process.env.PORT) || 3000
}).catch((err) => {
    fastify.log.error(err);
    process.exit(1);
});