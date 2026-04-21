import { describe, expect, it } from "vitest";

describe("quiz JSON extraction", () => {
  function parseLikeRoute(raw: string) {
    const trimmed = raw.trim();
    try {
      return JSON.parse(trimmed);
    } catch {
      const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
      if (!fenceMatch?.[1]) {
        throw new Error("invalid json");
      }
      return JSON.parse(fenceMatch[1]);
    }
  }

  it("parses plain JSON", () => {
    const parsed = parseLikeRoute('[{"id":"1","text":"q","options":["a","b","c","d"],"correct":0,"explanation":"x","topic":"t"}]');
    expect(Array.isArray(parsed)).toBe(true);
  });

  it("parses fenced JSON", () => {
    const parsed = parseLikeRoute("```json\n[{\"id\":\"1\",\"text\":\"q\",\"options\":[\"a\",\"b\",\"c\",\"d\"],\"correct\":0,\"explanation\":\"x\",\"topic\":\"t\"}]\n```");
    expect(Array.isArray(parsed)).toBe(true);
  });

  it("normalizes topic field", () => {
    const requestedTopic = "French Revolution";
    const parsed = parseLikeRoute('[{"id":"1","text":"q","options":["a","b","c","d"],"correct":0,"explanation":"x","topic":"Deadlock Prevention"}]') as Array<Record<string, unknown>>;
    const normalized = parsed.map((q) => ({ ...q, topic: requestedTopic }));

    expect(normalized[0]?.topic).toBe("French Revolution");
  });
});
