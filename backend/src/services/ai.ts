import { GoogleGenAI } from "@google/genai";

const geminiApiKey = process.env.GEMINI_API_KEY;

export const geminiModel = "gemini-2.5-flash";

export function getGeminiClient() {
  if (!geminiApiKey) {
    return null;
  }

  return new GoogleGenAI({ apiKey: geminiApiKey });
}
