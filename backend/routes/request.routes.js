import rateLimit from "express-rate-limit";
import { Router } from "express";
import { authenticateAdmin } from "../middleware/auth.middleware.js";
import {
    listRequests,
    getRequestDetails,
    changeRequestStatus,
    revealRequestAadhaar
} from "../controllers/request.controller.js";

const router = Router();

// Public request creation is disabled. Payment verification creates requests.
router.get("/", authenticateAdmin, listRequests);
router.post("/search", authenticateAdmin, listRequests);
router.get("/:id", authenticateAdmin, getRequestDetails);
router.post("/:id/reveal-aadhaar", authenticateAdmin, rateLimit({
    windowMs: 15 * 60 * 1000, limit: 15,
    keyGenerator: req => String(req.admin.id),
    standardHeaders: "draft-8", legacyHeaders: false,
    message: { success: false, message: "Too many identity checks. Please wait before trying again." }
}), revealRequestAadhaar);
router.patch("/:id/status", authenticateAdmin, changeRequestStatus);

export default router;
