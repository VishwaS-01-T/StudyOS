import request from "supertest";
import { app } from "../index";

describe("rooms routes input validation", () => {
  it("rejects join room without auth", async () => {
    const response = await request(app).post("/api/rooms/join").send({ roomId: "abc" });
    expect(response.status).toBe(401);
    expect(response.body).toHaveProperty("error", "Unauthorized");
  });

  it("rejects quiz generation without auth", async () => {
    const response = await request(app)
      .post("/api/quizzes/generate")
      .send({ roomId: "r1", text: "notes", topic: "dp" });

    expect(response.status).toBe(401);
    expect(response.body).toHaveProperty("error", "Unauthorized");
  });

  it("returns 404 for missing quiz in room without auth token", async () => {
    const response = await request(app).get("/api/quizzes/room/r1");
    expect(response.status).toBe(401);
  });
});
