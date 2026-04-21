import request from "supertest";
import { app } from "../index";

describe("health route", () => {
  it("returns OK payload", async () => {
    const response = await request(app).get("/health");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ok: true, service: "studyos-backend" });
  });
});
