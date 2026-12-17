import fp from "fastify-plugin";
import fastifyMysql from "@fastify/mysql";

export default fp(async function databasePlugin(fastify) {
    fastify.register(fastifyMysql, {
        promise: true,
        host: process.env.DB_HOST,
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        database: process.env.DB_DATABASE,
        connectionLimit: 100,
        queueLimit: 0,
        decimalNumbers: true,
        typeCast(field, next) {
            if (field.type === "TINY" && field.length === 1) {
                const val = field.string();
                return val === null ? null : val === "1";
            }
            return next();
        }
    });

    fastify.addHook("onReady", async () => {
        await fastify.mysql.execute(`
            CREATE TABLE IF NOT EXISTS events (
                id INT AUTO_INCREMENT PRIMARY KEY,
                created_at BIGINT UNSIGNED NOT NULL,
                name VARCHAR(255) NOT NULL,
                is_active BOOLEAN NOT NULL DEFAULT FALSE
            )
        `);

        await fastify.mysql.execute(`
            CREATE TABLE IF NOT EXISTS teams (
                id INT AUTO_INCREMENT PRIMARY KEY,
                created_at BIGINT UNSIGNED NOT NULL,
                event_id INT NOT NULL,
                name VARCHAR(255) NOT NULL,
                establishment VARCHAR(255) NULL,
                join_code VARCHAR(16) NOT NULL UNIQUE,
                start_step INT NOT NULL DEFAULT 1,
                direction ENUM('forward', 'reverse') NOT NULL DEFAULT 'forward',
                FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
            )
        `);

        await fastify.mysql.execute(`
            CREATE TABLE IF NOT EXISTS users (
                id INT AUTO_INCREMENT PRIMARY KEY,
                created_at BIGINT UNSIGNED NOT NULL,
                role ENUM('participant', 'organizer', 'admin') NOT NULL DEFAULT 'participant',
                team_id INT NULL,
                username VARCHAR(64) NOT NULL UNIQUE,
                password_hash VARCHAR(255) NOT NULL,
                first_name VARCHAR(255) NOT NULL,
                last_name VARCHAR(255) NOT NULL,
                FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE SET NULL
            )
        `);

        await fastify.mysql.execute(`
            CREATE TABLE IF NOT EXISTS steps (
                id INT AUTO_INCREMENT PRIMARY KEY,
                created_at BIGINT UNSIGNED NOT NULL,
                event_id INT NOT NULL,
                number INT NOT NULL,
                position POINT NOT NULL SRID 4326,
                position_name VARCHAR(255) NOT NULL,
                radius_meters INT NOT NULL DEFAULT 25,
                question TEXT NOT NULL,
                question_type ENUM('mcq', 'short_text', 'open') NOT NULL DEFAULT 'open',
                options JSON NULL,
                accepted_answers JSON NULL,
                official_answer TEXT NOT NULL,
                clue TEXT NULL,
                max_points INT NOT NULL DEFAULT 10,
                UNIQUE KEY uq_event_step (event_id, number),
                FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
            )
        `);

        await fastify.mysql.execute(`
            CREATE TABLE IF NOT EXISTS team_progress (
                id INT AUTO_INCREMENT PRIMARY KEY,
                team_id INT NOT NULL,
                step_id INT NOT NULL,
                submitted_answer TEXT NULL,
                status ENUM('in_progress', 'pending', 'correct', 'partial', 'incorrect') NOT NULL DEFAULT 'in_progress',
                used_clue BOOLEAN NOT NULL DEFAULT FALSE,
                points_earned INT NOT NULL DEFAULT 0,
                completed_at BIGINT UNSIGNED NULL,
                UNIQUE KEY uq_team_step (team_id, step_id),
                FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
                FOREIGN KEY (step_id) REFERENCES steps(id) ON DELETE CASCADE
            )
        `);

        await fastify.mysql.execute(`
            CREATE TABLE IF NOT EXISTS gps_alerts (
                id INT AUTO_INCREMENT PRIMARY KEY,
                team_id INT NOT NULL,
                user_id INT NOT NULL,
                distance_meters INT NOT NULL,
                elapsed_seconds INT NOT NULL,
                speed_kmh DECIMAL(6, 1) NOT NULL,
                created_at BIGINT UNSIGNED NOT NULL,
                resolved BOOLEAN NOT NULL DEFAULT FALSE,
                FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            )
        `);

        fastify.log.info("MySQL database initialized");
    });
});