import "dotenv/config";
import cors from "cors";
import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import { healthRouter } from "./routes/health";
import { roomsRouter } from "./routes/rooms";
import { quizzesRouter } from "./routes/quizzes";
import { validateSocketToken } from "./socket/auth";
import { registerSocketHandlers } from "./socket/handlers";
import { supabase } from "./services/supabase";
import {
  ClientToServerEvents,
  ServerToClientEvents,
} from "./types/socket";

const app = express();
const server = createServer(app);
const port = Number(process.env.PORT) || 4000;
const frontendUrl = process.env.FRONTEND_URL || "http://localhost:3000";
const io = new Server<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  { userId: string }
>(server, {
  cors: {
    origin: frontendUrl,
    credentials: true,
  },
});

app.use(
  cors({
    origin: frontendUrl,
    credentials: true,
  }),
);
app.use(express.json());

app.get("/", (_req, res) => {
  res.status(200).json({ message: "StudyOS backend is running" });
});

app.use("/health", healthRouter);
app.use("/api/rooms", roomsRouter);
app.use("/api/quizzes", quizzesRouter);

io.use(async (socket, next) => {
  const token = socket.handshake.auth.token as string | undefined;
  const authUser = await validateSocketToken(token);

  if (!authUser) {
    return next(new Error("Unauthorized socket connection"));
  }

  socket.data.userId = authUser.userId;
  return next();
});

io.on("connection", (socket) => {
  registerSocketHandlers(io, socket);
});

export { app, server };

if (process.env.NODE_ENV !== "test") {
  server.listen(port, async () => {
    if (!supabase) {
      console.warn(
        "Supabase is not configured yet. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in backend/.env",
      );
    } else {
      const { error } = await supabase
        .from("users")
        .select("id", { count: "exact", head: true });

      if (error) {
        console.error("Supabase connection check failed:", error.message);
      } else {
        console.log("Supabase connection check passed.");
      }
    }

    console.log(`Backend listening on http://localhost:${port}`);
    console.log(`Socket.io listening on ws://localhost:${port}`);
  });
}
