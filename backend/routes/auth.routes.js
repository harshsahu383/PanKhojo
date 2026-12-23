
import { Router } from "express";
import rateLimit from "express-rate-limit";

import { requireAdminClient } from "../middleware/auth.middleware.js";
import { adminLogin, adminLogout } from "../controllers/auth.controller.js";

const router = Router();

const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    skipSuccessfulRequests: true,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
        success: false,
        message: "Too many login attempts. Please try again later."
    }
});

router.use(requireAdminClient);
router.post("/login", loginLimiter, adminLogin);
router.post("/logout", adminLogout);

export default router;
