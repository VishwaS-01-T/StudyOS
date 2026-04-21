import { Server, Socket } from "socket.io";
import {
  ClientToServerEvents,
  MessageRow,
  Question,
  ServerToClientEvents,
} from "../types/socket";
import { supabase } from "../services/supabase";
import * as duelManager from "./duelManager";

type TypedSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  { userId: string }
>;

const roomOnlineUsers = new Map<string, Set<string>>();
const userIdToSocketId = new Map<string, string>();

function emitToUser(
  io: Server<ClientToServerEvents, ServerToClientEvents>,
  userId: string,
  event: keyof ServerToClientEvents,
  data: unknown,
) {
  const socketId = userIdToSocketId.get(userId);
  if (!socketId) {
    return;
  }
  io.to(socketId).emit(event, data as never);
}

export function registerSocketHandlers(
  io: Server<ClientToServerEvents, ServerToClientEvents>,
  socket: TypedSocket,
) {
  userIdToSocketId.set(socket.data.userId, socket.id);

  socket.on("join_room", (roomId) => {
    socket.join(roomId);

    const online = roomOnlineUsers.get(roomId) ?? new Set<string>();
    online.add(socket.data.userId);
    roomOnlineUsers.set(roomId, online);

    io.to(roomId).emit("room_presence", {
      roomId,
      onlineUserIds: Array.from(online),
    });
  });

  socket.on("send_message", async ({ roomId, content }) => {
    if (!supabase) {
      socket.emit("error", "Supabase is not configured");
      return;
    }

    const trimmed = content.trim();
    if (!roomId || !trimmed) {
      socket.emit("error", "roomId and content are required");
      return;
    }

    const { data: membership, error: membershipError } = await supabase
      .from("room_members")
      .select("room_id")
      .eq("room_id", roomId)
      .eq("user_id", socket.data.userId)
      .maybeSingle();

    if (membershipError || !membership) {
      socket.emit("error", "You are not a member of this room");
      return;
    }

    const { data: insertedMessage, error: insertError } = await supabase
      .from("messages")
      .insert({
        room_id: roomId,
        user_id: socket.data.userId,
        content: trimmed,
        type: "text",
      })
      .select("id, room_id, user_id, content, type, created_at")
      .single<MessageRow>();

    if (insertError || !insertedMessage) {
      socket.emit("error", insertError?.message ?? "Message send failed");
      return;
    }

    io.to(roomId).emit("new_message", insertedMessage);
  });

  socket.on("send_challenge", async ({ roomId, opponentId }) => {
    if (!supabase) {
      socket.emit("error", "Supabase is not configured");
      return;
    }

    if (!roomId || !opponentId) {
      socket.emit("error", "roomId and opponentId are required");
      return;
    }

    if (socket.data.userId === opponentId) {
      socket.emit("error", "You cannot challenge yourself");
      return;
    }

    const { data: membership, error: membershipError } = await supabase
      .from("room_members")
      .select("room_id")
      .eq("room_id", roomId)
      .eq("user_id", socket.data.userId)
      .maybeSingle();

    if (membershipError || !membership) {
      socket.emit("error", "You are not a member of this room");
      return;
    }

    const { data: opponentMembership, error: opponentMembershipError } = await supabase
      .from("room_members")
      .select("room_id")
      .eq("room_id", roomId)
      .eq("user_id", opponentId)
      .maybeSingle();

    if (opponentMembershipError || !opponentMembership) {
      socket.emit("error", "Opponent is not a member of this room");
      return;
    }

    for (const [, duelState] of duelManager.activeDuels.entries()) {
      if (
        duelState.roomId === roomId &&
        (duelState.status === "active" || duelState.status === "pending")
      ) {
        socket.emit("error", "There is already an active duel in this room");
        return;
      }
    }

    const { data: quiz, error: quizError } = await supabase
      .from("quizzes")
      .select("id, questions")
      .eq("room_id", roomId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (quizError) {
      socket.emit("error", quizError.message);
      return;
    }

    if (!quiz) {
      socket.emit("error", "No quiz found for this room");
      return;
    }

    const { data: duel, error: duelError } = await supabase
      .from("duels")
      .insert({
        room_id: roomId,
        challenger_id: socket.data.userId,
        opponent_id: opponentId,
        quiz_id: quiz.id,
        status: "pending",
      })
      .select("id, room_id, challenger_id, opponent_id, quiz_id, status, created_at")
      .single();

    if (duelError || !duel) {
      socket.emit("error", duelError?.message ?? "Failed to create challenge");
      return;
    }

    const { data: challengerData, error: challengerError } = await supabase
      .from("users")
      .select("username")
      .eq("id", socket.data.userId)
      .single();

    if (challengerError || !challengerData) {
      socket.emit("error", "Failed to get challenger info");
      return;
    }

    emitToUser(io, opponentId, "challenge_received", {
      duelId: duel.id,
      challengerId: socket.data.userId,
      challengerName: challengerData.username,
    });

    socket.emit("challenge_sent", {
      duelId: duel.id,
      roomId,
      opponentId,
    });
  });

  socket.on("respond_challenge", async ({ duelId, accept }) => {
    if (!supabase) {
      socket.emit("error", "Supabase is not configured");
      return;
    }

    if (!duelId || accept === undefined) {
      socket.emit("error", "duelId and accept are required");
      return;
    }

    const { data: duel, error: duelError } = await supabase
      .from("duels")
      .select("id, room_id, challenger_id, opponent_id, quiz_id, status")
      .eq("id", duelId)
      .maybeSingle();

    if (duelError || !duel) {
      socket.emit("error", duelError?.message ?? "Duel not found");
      return;
    }

    if (duel.opponent_id !== socket.data.userId) {
      socket.emit("error", "You are not authorized to respond to this challenge");
      return;
    }

    if (duel.status !== "pending") {
      socket.emit("error", "Duel is no longer pending");
      return;
    }

    const { error: updateError } = await supabase
      .from("duels")
      .update({ status: accept ? "active" : "declined" })
      .eq("id", duelId);

    if (updateError) {
      socket.emit("error", updateError.message);
      return;
    }

    if (!accept) {
      emitToUser(io, duel.challenger_id, "duel_ended", {
        duelId: duel.id,
        winnerId: duel.opponent_id,
        finalScores: { challenger: 0, opponent: 0 },
      });
      emitToUser(io, duel.opponent_id, "duel_ended", {
        duelId: duel.id,
        winnerId: duel.opponent_id,
        finalScores: { challenger: 0, opponent: 0 },
      });
      return;
    }

    const { data: quizData, error: quizDataError } = await supabase
      .from("quizzes")
      .select("questions")
      .eq("id", duel.quiz_id)
      .single<{ questions: Question[] }>();

    if (quizDataError || !quizData) {
      socket.emit("error", quizDataError?.message ?? "Quiz not found for duel");
      return;
    }

    const duelState: duelManager.DuelState = {
      duelId: duel.id,
      roomId: duel.room_id,
      challengerId: duel.challenger_id,
      opponentId: duel.opponent_id,
      questions: quizData.questions.slice(0, 5),
      currentIndex: 0,
      scores: {
        [duel.challenger_id]: 0,
        [duel.opponent_id]: 0,
      },
      buzzLocked: false,
      buzzerId: null,
      answerTimer: null,
      status: "active",
    };

    const emitFn = (targetUserId: string, event: string, data: unknown) =>
      emitToUser(io, targetUserId, event as keyof ServerToClientEvents, data);

    duelManager.startDuel(io, duelState, emitFn);
  });

  socket.on("player_buzz", async ({ duelId, userId }) => {
    if (!duelId || !userId) {
      socket.emit("error", "duelId and userId are required");
      return;
    }

    const emitFn = (targetUserId: string, event: string, data: unknown) =>
      emitToUser(io, targetUserId, event as keyof ServerToClientEvents, data);

    await duelManager.handleBuzz(
      io,
      duelId,
      userId,
      async (id: string) => {
        if (!supabase) {
          return "Unknown";
        }
        const { data, error } = await supabase
          .from("users")
          .select("username")
          .eq("id", id)
          .single();
        if (error || !data) {
          return "Unknown";
        }
        return data.username;
      },
      emitFn,
    );
  });

  socket.on("submit_answer", ({ duelId, userId, answerIndex }) => {
    if (!duelId || !userId || answerIndex === undefined) {
      socket.emit("error", "duelId, userId, and answerIndex are required");
      return;
    }

    const emitFn = (targetUserId: string, event: string, data: unknown) =>
      emitToUser(io, targetUserId, event as keyof ServerToClientEvents, data);

    duelManager.handleAnswer(io, duelId, userId, answerIndex, emitFn);
  });

  socket.on("leave_room", (roomId) => {
    socket.leave(roomId);

    const online = roomOnlineUsers.get(roomId);
    if (!online) {
      return;
    }

    online.delete(socket.data.userId);
    if (online.size === 0) {
      roomOnlineUsers.delete(roomId);
    }

    io.to(roomId).emit("room_presence", {
      roomId,
      onlineUserIds: Array.from(online),
    });
  });

  socket.on("disconnect", async () => {
    userIdToSocketId.delete(socket.data.userId);

    for (const [roomId, online] of roomOnlineUsers.entries()) {
      if (!online.has(socket.data.userId)) {
        continue;
      }

      online.delete(socket.data.userId);
      if (online.size === 0) {
        roomOnlineUsers.delete(roomId);
      }

      io.to(roomId).emit("room_presence", {
        roomId,
        onlineUserIds: Array.from(online),
      });
    }

    if (!supabase) {
      return;
    }

    for (const [duelId, duelState] of duelManager.activeDuels.entries()) {
      if (
        duelState.challengerId !== socket.data.userId &&
        duelState.opponentId !== socket.data.userId
      ) {
        continue;
      }

      const winnerId =
        duelState.challengerId === socket.data.userId
          ? duelState.opponentId
          : duelState.challengerId;

      await supabase
        .from("duels")
        .update({
          status: "completed",
          winner_id: winnerId,
          score_challenger: duelState.scores[duelState.challengerId],
          score_opponent: duelState.scores[duelState.opponentId],
        })
        .eq("id", duelId);

      emitToUser(io, winnerId, "duel_ended", {
        duelId,
        winnerId,
        finalScores: {
          challenger: duelState.scores[duelState.challengerId],
          opponent: duelState.scores[duelState.opponentId],
        },
      });

      const loserId =
        duelState.challengerId === socket.data.userId
          ? duelState.challengerId
          : duelState.opponentId;

      emitToUser(io, loserId, "duel_ended", {
        duelId,
        winnerId,
        finalScores: {
          challenger: duelState.scores[duelState.challengerId],
          opponent: duelState.scores[duelState.opponentId],
        },
      });

      duelManager.activeDuels.delete(duelId);
    }
  });
}
