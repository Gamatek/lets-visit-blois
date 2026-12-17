import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { buildApp } from "../app.js";

process.env.JWT_SECRET = "test-secret-key-for-ci";

describe("API security & route guards (REQ 3.3 / 4.2)", () => {
    let app;

    before(async () => {
        app = buildApp({ skipDb: true, logger: false });
        await app.ready();
    });

    after(async () => {
        await app.close();
    });

    it("returns health status and Helmet security headers", async () => {
        const res = await app.inject({ method: "GET", url: "/api/health" });
        assert.equal(res.statusCode, 200);
        assert.equal(res.json().status, "ok");
        assert.ok(res.headers["x-content-type-options"]);
    });

    it("rejects unauthenticated access to /api/rally/state with 401", async () => {
        const res = await app.inject({ method: "GET", url: "/api/rally/state" });
        assert.equal(res.statusCode, 401);
    });

    it("forbids participant tokens on /api/admin/dashboard with 403", async () => {
        const token = app.jwt.sign({ id: 42, username: "student", role: "participant" });
        const res = await app.inject({
            method: "GET",
            url: "/api/admin/dashboard",
            headers: { Authorization: `Bearer ${token}` }
        });
        assert.equal(res.statusCode, 403);
    });

    it("validates GPS coordinate bounds with 400", async () => {
        const token = app.jwt.sign({ id: 42, username: "student", role: "participant" });
        const res = await app.inject({
            method: "POST",
            url: "/api/rally/location",
            headers: { Authorization: `Bearer ${token}` },
            payload: { lat: 999, lng: 1.33 }
        });
        assert.equal(res.statusCode, 400);
    });
});