import { Router } from "express";
import pool from "../config/db.js";
import { checkSessionSchema } from "../config/session-schema.js";

const router = Router();
router.get("/", async (_req, res) => {
    try {
        await checkSessionSchema(pool);
        res.json({ success: true, sessionsReady: true });
    } catch {
        res.status(503).json({ success: false });
    }
});
export default router;
