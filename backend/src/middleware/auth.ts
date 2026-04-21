import { NextFunction, Request, Response } from "express";
import { validateSessionToken } from "../socket/auth";

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const authHeader = req.header("authorization");
  const token = authHeader?.startsWith("Bearer ")
    ? authHeader.slice("Bearer ".length).trim()
    : undefined;

  const authUser = await validateSessionToken(token);
  if (!authUser) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  req.userId = authUser.userId;
  return next();
}
