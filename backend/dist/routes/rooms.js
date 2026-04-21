"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.roomsRouter = void 0;
const express_1 = require("express");
const auth_1 = require("../middleware/auth");
const supabase_1 = require("../services/supabase");
exports.roomsRouter = (0, express_1.Router)();
exports.roomsRouter.use(auth_1.requireAuth);
exports.roomsRouter.get("/", async (req, res) => {
    if (!supabase_1.supabase) {
        return res.status(500).json({ error: "Supabase is not configured" });
    }
    const userId = req.userId;
    if (!userId) {
        return res.status(401).json({ error: "Unauthorized" });
    }
    const { data, error } = await supabase_1.supabase
        .from("room_members")
        .select("room_id, rooms(id, name, topic, created_at)")
        .eq("user_id", userId)
        .order("joined_at", { ascending: false });
    if (error) {
        return res.status(500).json({ error: error.message });
    }
    const rooms = (data ?? [])
        .map((entry) => {
        const roomValue = entry.rooms;
        const room = Array.isArray(roomValue) ? roomValue[0] : roomValue;
        return room;
    })
        .filter(Boolean);
    return res.status(200).json({ rooms });
});
exports.roomsRouter.post("/create", async (req, res) => {
    if (!supabase_1.supabase) {
        return res.status(500).json({ error: "Supabase is not configured" });
    }
    const userId = req.userId;
    if (!userId) {
        return res.status(401).json({ error: "Unauthorized" });
    }
    const body = req.body;
    const name = body.name?.trim();
    const topic = body.topic?.trim();
    if (!name || !topic) {
        return res.status(400).json({ error: "name and topic are required" });
    }
    const { data: room, error: roomError } = await supabase_1.supabase
        .from("rooms")
        .insert({
        name,
        topic,
        created_by: userId,
    })
        .select("id, name, topic, created_at")
        .single();
    if (roomError || !room) {
        return res.status(500).json({ error: roomError?.message ?? "Room creation failed" });
    }
    const { error: memberError } = await supabase_1.supabase.from("room_members").insert({
        room_id: room.id,
        user_id: userId,
    });
    if (memberError) {
        return res.status(500).json({ error: memberError.message });
    }
    return res.status(201).json({ room });
});
exports.roomsRouter.post("/join", async (req, res) => {
    if (!supabase_1.supabase) {
        return res.status(500).json({ error: "Supabase is not configured" });
    }
    const userId = req.userId;
    if (!userId) {
        return res.status(401).json({ error: "Unauthorized" });
    }
    const body = req.body;
    const roomId = body.roomId?.trim();
    if (!roomId) {
        return res.status(400).json({ error: "roomId is required" });
    }
    const { data: room, error: roomError } = await supabase_1.supabase
        .from("rooms")
        .select("id, name, topic, created_at")
        .eq("id", roomId)
        .maybeSingle();
    if (roomError) {
        return res.status(500).json({ error: roomError.message });
    }
    if (!room) {
        return res.status(404).json({ error: "Room not found" });
    }
    const { error: memberError } = await supabase_1.supabase.from("room_members").upsert({
        room_id: roomId,
        user_id: userId,
    }, { onConflict: "room_id,user_id" });
    if (memberError) {
        return res.status(500).json({ error: memberError.message });
    }
    return res.status(200).json({ room });
});
exports.roomsRouter.get("/:roomId/messages", async (req, res) => {
    if (!supabase_1.supabase) {
        return res.status(500).json({ error: "Supabase is not configured" });
    }
    const userId = req.userId;
    if (!userId) {
        return res.status(401).json({ error: "Unauthorized" });
    }
    const roomId = req.params.roomId;
    if (!roomId) {
        return res.status(400).json({ error: "roomId is required" });
    }
    const { data: membership, error: membershipError } = await supabase_1.supabase
        .from("room_members")
        .select("room_id")
        .eq("room_id", roomId)
        .eq("user_id", userId)
        .maybeSingle();
    if (membershipError || !membership) {
        return res.status(403).json({ error: "You are not a member of this room" });
    }
    const { data: messages, error } = await supabase_1.supabase
        .from("messages")
        .select("id, room_id, user_id, content, type, created_at")
        .eq("room_id", roomId)
        .order("created_at", { ascending: true })
        .limit(100);
    if (error) {
        return res.status(500).json({ error: error.message });
    }
    return res.status(200).json({ messages: messages ?? [] });
});
// Get most recent quiz for a room
exports.roomsRouter.get("/:roomId/quiz", async (req, res) => {
    if (!supabase_1.supabase) {
        return res.status(500).json({ error: "Supabase is not configured" });
    }
    const userId = req.userId;
    if (!userId) {
        return res.status(401).json({ error: "Unauthorized" });
    }
    const roomId = req.params.roomId;
    if (!roomId) {
        return res.status(400).json({ error: "roomId is required" });
    }
    // Verify user is a member of the room
    const { data: membership, error: membershipError } = await supabase_1.supabase
        .from("room_members")
        .select("room_id")
        .eq("room_id", roomId)
        .eq("user_id", userId)
        .maybeSingle();
    if (membershipError || !membership) {
        return res.status(403).json({ error: "You are not a member of this room" });
    }
    // Get the most recent quiz for this room
    const { data: quiz, error: quizError } = await supabase_1.supabase
        .from("quizzes")
        .select("id, room_id, created_by, questions, source_text, created_at")
        .eq("room_id", roomId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
    if (quizError) {
        return res.status(500).json({ error: quizError.message });
    }
    if (!quiz) {
        return res.status(404).json({ error: "No quiz found for this room" });
    }
    return res.status(200).json({ quiz });
});
// Create a challenge/duel
exports.roomsRouter.post("/:roomId/challenge", async (req, res) => {
    if (!supabase_1.supabase) {
        return res.status(500).json({ error: "Supabase is not configured" });
    }
    const userId = req.userId;
    if (!userId) {
        return res.status(401).json({ error: "Unauthorized" });
    }
    const roomId = req.params.roomId;
    const { opponentId } = req.body;
    if (!roomId) {
        return res.status(400).json({ error: "roomId is required" });
    }
    if (!opponentId) {
        return res.status(400).json({ error: "opponentId is required" });
    }
    // Verify user is a member of the room
    const { data: membership, error: membershipError } = await supabase_1.supabase
        .from("room_members")
        .select("room_id")
        .eq("room_id", roomId)
        .eq("user_id", userId)
        .maybeSingle();
    if (membershipError || !membership) {
        return res.status(403).json({ error: "You are not a member of this room" });
    }
    // Verify opponent is a member of the room
    const { data: opponentMembership, error: opponentMembershipError } = await supabase_1.supabase
        .from("room_members")
        .select("room_id")
        .eq("room_id", roomId)
        .eq("user_id", opponentId)
        .maybeSingle();
    if (opponentMembershipError || !opponentMembership) {
        return res.status(403).json({ error: "Opponent is not a member of this room" });
    }
    // Check if user is challenging themselves
    if (userId === opponentId) {
        return res.status(400).json({ error: "You cannot challenge yourself" });
    }
    // Get the most recent quiz for this room
    const { data: quiz, error: quizError } = await supabase_1.supabase
        .from("quizzes")
        .select("id, questions")
        .eq("room_id", roomId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
    if (quizError) {
        return res.status(500).json({ error: quizError.message });
    }
    if (!quiz) {
        return res.status(404).json({ error: "No quiz found for this room" });
    }
    // Create duel record
    const { data: duel, error: duelError } = await supabase_1.supabase
        .from("duels")
        .insert({
        room_id: roomId,
        challenger_id: userId,
        opponent_id: opponentId,
        quiz_id: quiz.id,
        status: 'pending'
    })
        .select("id, room_id, challenger_id, opponent_id, quiz_id, status, created_at")
        .single();
    if (duelError || !duel) {
        return res.status(500).json({ error: duelError?.message ?? "Failed to create challenge" });
    }
    return res.status(201).json({ duel });
});
// Respond to a challenge/duel
exports.roomsRouter.post("/:roomId/respond-challenge", async (req, res) => {
    if (!supabase_1.supabase) {
        return res.status(500).json({ error: "Supabase is not configured" });
    }
    const userId = req.userId;
    if (!userId) {
        return res.status(401).json({ error: "Unauthorized" });
    }
    const { duelId, accept } = req.body;
    if (!duelId) {
        return res.status(400).json({ error: "duelId is required" });
    }
    if (accept === undefined) {
        return res.status(400).json({ error: "accept is required" });
    }
    // Get the duel
    const { data: duel, error: duelError } = await supabase_1.supabase
        .from("duels")
        .select("id, room_id, challenger_id, opponent_id, status")
        .eq("id", duelId)
        .maybeSingle();
    if (duelError) {
        return res.status(500).json({ error: duelError.message });
    }
    if (!duel) {
        return res.status(404).json({ error: "Duel not found" });
    }
    // Verify user is the opponent
    if (duel.opponent_id !== userId) {
        return res.status(403).json({ error: "You are not authorized to respond to this challenge" });
    }
    // Check if duel is still pending
    if (duel.status !== 'pending') {
        return res.status(400).json({ error: "Duel is no longer pending" });
    }
    // Update duel status
    const { data: updatedDuel, error: updateError } = await supabase_1.supabase
        .from("duels")
        .update({
        status: accept ? 'active' : 'declined'
    })
        .eq("id", duelId)
        .select("id, room_id, challenger_id, opponent_id, status, updated_at")
        .single();
    if (updateError) {
        return res.status(500).json({ error: updateError.message });
    }
    return res.status(200).json({ duel: updatedDuel });
});
