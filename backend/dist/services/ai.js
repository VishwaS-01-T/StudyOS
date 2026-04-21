"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.geminiModel = void 0;
exports.getGeminiClient = getGeminiClient;
const genai_1 = require("@google/genai");
const geminiApiKey = process.env.GEMINI_API_KEY;
exports.geminiModel = "gemini-2.5-flash";
function getGeminiClient() {
    if (!geminiApiKey) {
        return null;
    }
    return new genai_1.GoogleGenAI({ apiKey: geminiApiKey });
}
