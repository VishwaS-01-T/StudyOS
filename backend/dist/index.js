"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.server = exports.app = void 0;
require("dotenv/config");
const cors_1 = __importDefault(require("cors"));
const express_1 = __importDefault(require("express"));
const http_1 = require("http");
const socket_io_1 = require("socket.io");
const health_1 = require("./routes/health");
const rooms_1 = require("./routes/rooms");
const quizzes_1 = require("./routes/quizzes");
const auth_1 = require("./socket/auth");
const handlers_1 = require("./socket/handlers");
const supabase_1 = require("./services/supabase");
const app = (0, express_1.default)();
exports.app = app;
const server = (0, http_1.createServer)(app);
exports.server = server;
const port = Number(process.env.PORT) || 4000;
const frontendUrl = process.env.FRONTEND_URL || "http://localhost:3000";
const io = new socket_io_1.Server(server, {
    cors: {
        origin: frontendUrl,
        credentials: true,
    },
});
app.use((0, cors_1.default)({
    origin: frontendUrl,
    credentials: true,
}));
app.use(express_1.default.json());
app.get("/", (_req, res) => {
    res.status(200).json({ message: "StudyOS backend is running" });
});
app.use("/health", health_1.healthRouter);
app.use("/api/rooms", rooms_1.roomsRouter);
app.use("/api/quizzes", quizzes_1.quizzesRouter);
io.use(async (socket, next) => {
    const token = socket.handshake.auth.token;
    const authUser = await (0, auth_1.validateSocketToken)(token);
    if (!authUser) {
        return next(new Error("Unauthorized socket connection"));
    }
    socket.data.userId = authUser.userId;
    return next();
});
io.on("connection", (socket) => {
    (0, handlers_1.registerSocketHandlers)(io, socket);
});
if (process.env.NODE_ENV !== "test") {
    server.listen(port, async () => {
        if (!supabase_1.supabase) {
            console.warn("Supabase is not configured yet. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in backend/.env");
        }
        else {
            const { error } = await supabase_1.supabase
                .from("users")
                .select("id", { count: "exact", head: true });
            if (error) {
                console.error("Supabase connection check failed:", error.message);
            }
            else {
                console.log("Supabase connection check passed.");
            }
        }
        console.log(`Backend listening on http://localhost:${port}`);
        console.log(`Socket.io listening on ws://localhost:${port}`);
    });
}
