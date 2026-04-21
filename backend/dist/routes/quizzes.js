"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.quizzesRouter = void 0;
const express_1 = require("express");
const auth_1 = require("../middleware/auth");
const supabase_1 = require("../services/supabase");
const ai_1 = require("../services/ai");
exports.quizzesRouter = (0, express_1.Router)();
exports.quizzesRouter.use(auth_1.requireAuth);
function extractModelText(result) {
    const value = result;
    if (typeof value?.text === "string") {
        return value.text;
    }
    if (typeof value?.text === "function") {
        return value.text();
    }
    if (typeof value?.response?.text === "function") {
        return value.response.text();
    }
    return null;
}
function parseQuestionsFromModelOutput(raw) {
    const trimmed = raw.trim();
    try {
        return JSON.parse(trimmed);
    }
    catch {
        // Handle common fenced JSON format from LLMs.
        const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
        if (!fenceMatch?.[1]) {
            throw new Error("Model output is not valid JSON");
        }
        return JSON.parse(fenceMatch[1]);
    }
}
// Get the most recent quiz for a room
exports.quizzesRouter.get("/room/:roomId", async (req, res) => {
    if (!supabase_1.supabase) {
        return res.status(500).json({ error: "Supabase is not configured" });
    }
    const userId = req.userId;
    if (!userId) {
        return res.status(401).json({ error: "Unauthorized" });
    }
    const { roomId } = req.params;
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
exports.quizzesRouter.post("/generate", async (req, res) => {
    if (!supabase_1.supabase) {
        return res.status(500).json({ error: "Supabase is not configured" });
    }
    const userId = req.userId;
    if (!userId) {
        return res.status(401).json({ error: "Unauthorized" });
    }
    const body = req.body;
    const { roomId, text, topic } = body;
    if (!roomId || !text || !topic) {
        return res.status(400).json({ error: "roomId, text, and topic are required" });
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
    // Generate quiz using Gemini
    const geminiClient = (0, ai_1.getGeminiClient)();
    if (!geminiClient) {
        return res.status(500).json({ error: "AI service is not configured" });
    }
    try {
        const prompt = `You are a quiz generator for students.
Given study notes or lecture content, generate exactly 10 multiple choice questions.
Return ONLY a valid JSON array. No markdown, no explanation, no wrapping text.
Each object must have: id (uuid v4), text (question string), options (array of exactly 4 strings), correct (integer 0-3 for the correct option index), explanation (1-2 sentence explanation of the correct answer), topic (short topic label).
Make questions challenging but fair for the given topic.
The quiz must be strictly about this topic: "${topic}".
Do not include unrelated concepts. If notes contain unrelated content, ignore it.

Generate 10 MCQ questions about "${topic}" from the following notes:

${text}`;
        const result = await geminiClient.models.generateContent({
            model: ai_1.geminiModel,
            contents: prompt,
        });
        const responseText = extractModelText(result);
        if (!responseText) {
            throw new Error("Empty response from AI service");
        }
        // Try to parse the JSON response
        let questions;
        try {
            questions = parseQuestionsFromModelOutput(responseText);
        }
        catch {
            // If parsing fails, try once more with a more explicit prompt
            const retryPrompt = `Return ONLY a valid JSON array of exactly 10 quiz questions about "${topic}". Each question must have: id (uuid v4), text, options (exactly 4 strings), correct (0-3), explanation, topic. No other text. Ignore unrelated notes.

${text}`;
            const retryResult = await geminiClient.models.generateContent({
                model: ai_1.geminiModel,
                contents: retryPrompt,
            });
            const retryResponseText = extractModelText(retryResult);
            if (!retryResponseText) {
                throw new Error("Empty response from AI service on retry");
            }
            try {
                questions = parseQuestionsFromModelOutput(retryResponseText);
            }
            catch {
                return res.status(500).json({ error: "Quiz generation failed: model returned invalid JSON" });
            }
        }
        // Validate questions structure
        if (!Array.isArray(questions) || questions.length !== 10) {
            return res.status(500).json({ error: "Invalid quiz format" });
        }
        // Validate each question
        for (const q of questions) {
            if (!q.id ||
                !q.text ||
                !Array.isArray(q.options) ||
                q.options.length !== 4 ||
                typeof q.correct !== "number" ||
                q.correct < 0 ||
                q.correct > 3 ||
                !q.explanation ||
                !q.topic) {
                return res.status(500).json({ error: "Invalid question format" });
            }
        }
        // Force a consistent requested topic label so UI reflects user intent.
        const normalizedQuestions = questions.map((q) => ({
            ...q,
            topic,
        }));
        // Store quiz in database
        const { data: quiz, error: quizError } = await supabase_1.supabase
            .from("quizzes")
            .insert({
            room_id: roomId,
            created_by: userId,
            questions: normalizedQuestions,
            source_text: text,
        })
            .select("id, room_id, created_by, questions, source_text, created_at")
            .single();
        if (quizError || !quiz) {
            return res.status(500).json({ error: quizError?.message ?? "Failed to save quiz" });
        }
        return res.status(201).json({ quiz });
    }
    catch (error) {
        console.error("Quiz generation error:", error);
        return res.status(500).json({
            error: error instanceof Error
                ? `Quiz generation failed: ${error.message}`
                : "Quiz generation failed",
        });
    }
});
