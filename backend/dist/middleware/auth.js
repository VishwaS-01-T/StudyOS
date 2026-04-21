"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.requireAuth = requireAuth;
const auth_1 = require("../socket/auth");
async function requireAuth(req, res, next) {
    const authHeader = req.header("authorization");
    const token = authHeader?.startsWith("Bearer ")
        ? authHeader.slice("Bearer ".length).trim()
        : undefined;
    const authUser = await (0, auth_1.validateSessionToken)(token);
    if (!authUser) {
        return res.status(401).json({ error: "Unauthorized" });
    }
    req.userId = authUser.userId;
    return next();
}
