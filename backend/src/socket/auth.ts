import { decode } from "next-auth/jwt";

export type SocketAuthUser = {
  userId: string;
};

function getNextAuthSecret() {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) {
    throw new Error("Missing NEXTAUTH_SECRET in backend environment");
  }

  return secret;
}

export async function validateSocketToken(
  token: string | undefined,
): Promise<SocketAuthUser | null> {
  const authUser = await validateSessionToken(token);
  return authUser;
}

export async function validateSessionToken(
  token: string | undefined,
): Promise<SocketAuthUser | null> {
  const rawToken = token;
  if (!rawToken) {
    return null;
  }
  const nextAuthSecret = getNextAuthSecret();

  // Try both dev/prod cookie salts that Auth.js uses for JWT sessions.
  const decoded =
    (await decode({
      token: rawToken,
      secret: nextAuthSecret,
      salt: "authjs.session-token",
    })) ??
    (await decode({
      token: rawToken,
      secret: nextAuthSecret,
      salt: "__Secure-authjs.session-token",
    }));

  if (!decoded) {
    return null;
  }

  const dbId = typeof decoded.dbId === "string" ? decoded.dbId : null;
  const subject = typeof decoded.sub === "string" ? decoded.sub : null;
  const userId = dbId ?? subject;

  return userId ? { userId } : null;
}
