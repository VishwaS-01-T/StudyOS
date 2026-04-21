"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const supertest_1 = __importDefault(require("supertest"));
const index_1 = require("../index");
describe("health route", () => {
    it("returns OK payload", async () => {
        const response = await (0, supertest_1.default)(index_1.app).get("/health");
        expect(response.status).toBe(200);
        expect(response.body).toEqual({ ok: true, service: "studyos-backend" });
    });
});
