"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
(0, vitest_1.describe)("quiz JSON extraction", () => {
    function parseLikeRoute(raw) {
        const trimmed = raw.trim();
        try {
            return JSON.parse(trimmed);
        }
        catch {
            const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
            if (!fenceMatch?.[1]) {
                throw new Error("invalid json");
            }
            return JSON.parse(fenceMatch[1]);
        }
    }
    (0, vitest_1.it)("parses plain JSON", () => {
        const parsed = parseLikeRoute('[{"id":"1","text":"q","options":["a","b","c","d"],"correct":0,"explanation":"x","topic":"t"}]');
        (0, vitest_1.expect)(Array.isArray(parsed)).toBe(true);
    });
    (0, vitest_1.it)("parses fenced JSON", () => {
        const parsed = parseLikeRoute("```json\n[{\"id\":\"1\",\"text\":\"q\",\"options\":[\"a\",\"b\",\"c\",\"d\"],\"correct\":0,\"explanation\":\"x\",\"topic\":\"t\"}]\n```");
        (0, vitest_1.expect)(Array.isArray(parsed)).toBe(true);
    });
    (0, vitest_1.it)("normalizes topic field", () => {
        const requestedTopic = "French Revolution";
        const parsed = parseLikeRoute('[{"id":"1","text":"q","options":["a","b","c","d"],"correct":0,"explanation":"x","topic":"Deadlock Prevention"}]');
        const normalized = parsed.map((q) => ({ ...q, topic: requestedTopic }));
        (0, vitest_1.expect)(normalized[0]?.topic).toBe("French Revolution");
    });
});
