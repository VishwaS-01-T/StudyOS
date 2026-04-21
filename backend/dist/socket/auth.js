"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.validateSocketToken = validateSocketToken;
exports.validateSessionToken = validateSessionToken;
const jwt_1 = require("next-auth/jwt");
function getNextAuthSecret() {
    const secret = process.env.NEXTAUTH_SECRET;
    if (!secret) {
        throw new Error("Missing NEXTAUTH_SECRET in backend environment");
    }
    return secret;
}
async function validateSocketToken(token) {
    const authUser = await validateSessionToken(token);
    return authUser;
}
async function validateSessionToken(token) {
    const rawToken = token;
    if (!rawToken) {
        return null;
    }
    const nextAuthSecret = getNextAuthSecret();
    // Try both dev/prod cookie salts that Auth.js uses for JWT sessions.
    const decoded = (await (0, jwt_1.decode)({
        token: rawToken,
        secret: nextAuthSecret,
        salt: "authjs.session-token",
    })) ??
        (await (0, jwt_1.decode)({
            token: rawToken,
            secret: nextAuthSecret,
            salt: "__Secure-authjs.session-token",
        }));
    if (!decoded) {
        return null;
    }
    const dbId = typeof decoded.dbId === "string" ? decoded.dbId : null;
    const subject = typeof decoded.sub === "string" ? decoded.sub : null;
    const userId = dbId ?? subject;
    return userId ? { userId } : null;
}
