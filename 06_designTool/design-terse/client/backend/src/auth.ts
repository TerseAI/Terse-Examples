import type { User } from "@workos-inc/node";
import type { CookieOptions, NextFunction, Request, Response } from "express";
import { Router } from "express";
import { ensureTeam } from "./team";
import { clientId, workos } from "./workos";

const cookiePassword = process.env.WORKOS_COOKIE_PASSWORD!;
const redirectUri = process.env.WORKOS_REDIRECT_URI!;

const SESSION_COOKIE = "wos-session";
const cookieOptions: CookieOptions = {
  path: "/",
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
};

function loadSession(req: Request) {
  return workos.userManagement.loadSealedSession({
    sessionData: req.cookies[SESSION_COOKIE],
    cookiePassword,
  });
}

export async function withAuth(req: Request, res: Response, next: NextFunction) {
  const session = loadSession(req);
  const result = await session.authenticate();

  if (result.authenticated) {
    if (!result.organizationId) return joinTeam(req, res, session, result.user);
    res.locals.user = result.user;
    res.locals.organizationId = result.organizationId;
    res.locals.permissions = result.permissions ?? [];
    return next();
  }

  if (result.reason === "no_session_cookie_provided") {
    return res.sendStatus(401);
  }

  try {
    const refreshed = await session.refresh();
    if (!refreshed.authenticated) {
      return res.sendStatus(401);
    }
    res.cookie(SESSION_COOKIE, refreshed.sealedSession, cookieOptions);
    return res.redirect(307, req.originalUrl);
  } catch {
    res.clearCookie(SESSION_COOKIE, cookieOptions);
    return res.sendStatus(401);
  }
}

/** Puts a session that isn't tied to a team onto the user's team, then retries the request with it. */
async function joinTeam(req: Request, res: Response, session: ReturnType<typeof loadSession>, user: User) {
  const organizationId = await ensureTeam(user);
  const refreshed = await session.refresh({ organizationId });
  if (!refreshed.authenticated || refreshed.organizationId !== organizationId) {
    return res.sendStatus(401);
  }
  res.cookie(SESSION_COOKIE, refreshed.sealedSession, cookieOptions);
  return res.redirect(307, req.originalUrl);
}

export const authRouter = Router();

/** A short-lived token for the WorkOS widgets. Includes member management only if the user's role allows it. */
authRouter.get("/widgets/token", withAuth, async (_req, res) => {
  const { token } = await workos.widgets.createToken({
    userId: res.locals.user.id,
    organizationId: res.locals.organizationId,
    scopes: res.locals.permissions.includes("widgets:users-table:manage") ? ["widgets:users-table:manage"] : [],
  });
  res.set("Cache-Control", "no-store").json({ token });
});

// Initiate login URI: must stay public at exactly /login.
authRouter.get("/login", (_req, res) => {
  const authorizationUrl = workos.userManagement.getAuthorizationUrl({
    provider: "authkit",
    redirectUri,
    clientId,
  });
  res.redirect(authorizationUrl);
});

authRouter.get(new URL(redirectUri).pathname, async (req, res) => {
  const code = req.query.code;
  if (typeof code !== "string") {
    res.status(400).send("No code provided");
    return;
  }

  try {
    const { sealedSession } = await workos.userManagement.authenticateWithCode({
      clientId,
      code,
      session: { sealSession: true, cookiePassword },
    });
    res.cookie(SESSION_COOKIE, sealedSession, cookieOptions);
    res.redirect("/");
  } catch (error) {
    console.error("WorkOS authentication failed", error);
    res.redirect("/login");
  }
});

authRouter.post("/logout", async (req, res) => {
  try {
    const url = await loadSession(req).getLogoutUrl();
    res.clearCookie(SESSION_COOKIE, cookieOptions);
    res.redirect(url);
  } catch {
    res.clearCookie(SESSION_COOKIE, cookieOptions);
    res.redirect("/login");
  }
});
