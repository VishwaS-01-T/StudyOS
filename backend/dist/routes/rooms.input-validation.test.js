"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const supertest_1 = __importDefault(require("supertest"));
const index_1 = require("../index");
describe("rooms routes input validation", () => {
    it("rejects join room without auth", async () => {
        const response = await (0, supertest_1.default)(index_1.app).post("/api/rooms/join").send({ roomId: "abc" });
        expect(response.status).toBe(401);
        expect(response.body).toHaveProperty("error", "Unauthorized");
    });
    it("rejects quiz generation without auth", async () => {
        const response = await (0, supertest_1.default)(index_1.app)
            .post("/api/quizzes/generate")
            .send({ roomId: "r1", text: "notes", topic: "dp" });
        expect(response.status).toBe(401);
        expect(response.body).toHaveProperty("error", "Unauthorized");
    });
    it("returns 404 for missing quiz in room without auth token", async () => {
        const response = await (0, supertest_1.default)(index_1.app).get("/api/quizzes/room/r1");
        expect(response.status).toBe(401);
    });
});
