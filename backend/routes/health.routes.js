import { Router } from "express";
import pool from "../config/db.js";

const router = Router();
router.get("/", async (_req, res) => {
    try {
        await pool.query("SELECT 1");
        res.json({ success: true });
    } catch {
        res.status(503).json({ success: false });
    }
});
export default router;
