import { randomUUID } from "node:crypto";
import { frameSchema, nextFramePosition, type Frame } from "@design-terse/schemas";
import { InvalidTokenError } from "@modelcontextprotocol/sdk/server/auth/errors.js";
import { requireBearerAuth } from "@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js";
import { getOAuthProtectedResourceMetadataUrl } from "@modelcontextprotocol/sdk/server/auth/router.js";
import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { Router } from "express";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { z } from "zod";
import { actors } from "../generated/index.js";
import { prisma } from "./db";
import { ensureTeam } from "./team";
import { workos } from "./workos";

/** Must match a Resource Indicator in the WorkOS dashboard; AuthKit issues tokens with this as their audience. */
const mcpUrl = new URL("http://localhost:3000/mcp");
const authkitDomain = process.env.WORKOS_AUTHKIT_DOMAIN;
if (!authkitDomain) throw new Error("Set WORKOS_AUTHKIT_DOMAIN in backend/.env.local to your AuthKit domain, e.g. https://example.authkit.app");
const jwks = createRemoteJWKSet(new URL("/oauth2/jwks", authkitDomain));

/** Accepts access tokens AuthKit issued to an MCP client for this server, on behalf of a user. */
async function verifyAccessToken(token: string): Promise<AuthInfo> {
  try {
    const { payload } = await jwtVerify(token, jwks, { issuer: authkitDomain, audience: mcpUrl.href });
    // AuthKit signs agent tokens with the same key, but they don't act for a user.
    if (payload.sub_profile === "ai_agent" || !payload.sub) throw new Error("Not a user token");
    return {
      token,
      clientId: String(payload.client_id ?? ""),
      scopes: typeof payload.scope === "string" ? payload.scope.split(" ") : [],
      expiresAt: payload.exp,
      extra: { userId: payload.sub, organizationId: typeof payload.org_id === "string" ? payload.org_id : undefined },
    };
  } catch {
    throw new InvalidTokenError("Invalid access token");
  }
}

/** Returns structured content, plus the same JSON as text for clients that don't read structured content. */
const result = (value: Record<string, unknown>): CallToolResult => ({
  structuredContent: value,
  content: [{ type: "text", text: JSON.stringify(value, null, 2) }],
});
const failure = (message: string): CallToolResult => ({ isError: true, content: [{ type: "text", text: message }] });

/** Only the team's canvases are reachable. */
function findCanvas(id: string, organizationId: string) {
  return prisma.canvas.findFirst({ where: { id, organizationId } });
}

function createServer(organizationId: string) {
  const server = new McpServer({ name: "design-terse", version: "1.0.0" });

  server.registerTool(
    "list_canvases",
    {
      description: "Lists the design canvases of the user's team, most recently updated first.",
      outputSchema: { canvases: z.object({ id: z.string(), name: z.string(), updatedAt: z.string().describe("ISO 8601 timestamp") }).array() },
      annotations: { readOnlyHint: true },
    },
    async () => {
      const canvases = await prisma.canvas.findMany({
        where: { organizationId },
        orderBy: { updatedAt: "desc" },
        select: { id: true, name: true, updatedAt: true },
      });
      return result({ canvases: canvases.map((c) => ({ ...c, updatedAt: c.updatedAt.toISOString() })) });
    },
  );

  server.registerTool(
    "get_canvas",
    {
      description: "Gets a canvas and its frames' ids, positions, and sizes. Use get_frame for a frame's HTML.",
      inputSchema: { canvasId: z.string() },
      outputSchema: { id: z.string(), name: z.string(), frames: frameSchema.omit({ html: true }).array() },
      annotations: { readOnlyHint: true },
    },
    async ({ canvasId }) => {
      const canvas = await findCanvas(canvasId, organizationId);
      if (!canvas) return failure("Canvas not found.");
      const { frames } = await actors.Canvas.get(canvas.id).getCanvas();
      return result({ id: canvas.id, name: canvas.name, frames: frames.map(({ html: _html, ...frame }) => frame) });
    },
  );

  server.registerTool(
    "get_frame",
    {
      description: "Gets a frame, including its HTML.",
      inputSchema: { canvasId: z.string(), frameId: z.string() },
      outputSchema: frameSchema,
      annotations: { readOnlyHint: true },
    },
    async ({ canvasId, frameId }) => {
      const canvas = await findCanvas(canvasId, organizationId);
      if (!canvas) return failure("Canvas not found.");
      const frame = await actors.Canvas.get(canvas.id).getFrame(frameId);
      return frame ? result(frame) : failure("Frame not found.");
    },
  );

  server.registerTool(
    "save_frame",
    {
      description: [
        "Creates a frame on a canvas, or replaces an existing frame's HTML. Anyone viewing the canvas sees the change live.",
        "A frame is a complete HTML document rendered in a sandboxed iframe at the frame's width and height.",
        "Scripts don't run, so build with HTML and CSS only. Inline the CSS in a <style> tag.",
        "Omit frameId to create a frame; it's placed to the right of the existing frames.",
      ].join(" "),
      inputSchema: {
        canvasId: z.string(),
        frameId: z.string().optional().describe("The frame to replace. Omit to create a new frame."),
        html: z.string().describe("A complete HTML document, e.g. <!doctype html><html>...</html>."),
        width: z.number().positive().optional().describe("Width in pixels. New frames default to 1440."),
        height: z.number().positive().optional().describe("Height in pixels. New frames default to 1024."),
      },
      outputSchema: { frameId: z.string(), x: z.number(), y: z.number(), width: z.number(), height: z.number() },
    },
    async ({ canvasId, frameId, html, width, height }) => {
      const canvas = await findCanvas(canvasId, organizationId);
      if (!canvas) return failure("Canvas not found.");
      const actor = actors.Canvas.get(canvas.id);
      const { frames } = await actor.getCanvas();
      const existing = frames.find((f) => f.id === frameId);
      if (frameId && !existing) return failure("Frame not found.");

      const size = { width: width ?? existing?.width ?? 1440, height: height ?? existing?.height ?? 1024 };
      const frame: Frame = existing
        ? { ...existing, ...size, html }
        : { id: randomUUID(), html, ...nextFramePosition(frames), ...size };
      await actor.saveFrame(frame);
      return result({ frameId: frame.id, x: frame.x, y: frame.y, width: frame.width, height: frame.height });
    },
  );

  server.registerTool(
    "delete_frame",
    {
      description: "Deletes a frame from a canvas. Anyone viewing the canvas sees it disappear.",
      inputSchema: { canvasId: z.string(), frameId: z.string() },
      outputSchema: { frameId: z.string() },
      annotations: { destructiveHint: true, idempotentHint: true },
    },
    async ({ canvasId, frameId }) => {
      const canvas = await findCanvas(canvasId, organizationId);
      if (!canvas) return failure("Canvas not found.");
      const actor = actors.Canvas.get(canvas.id);
      if (!(await actor.getFrame(frameId))) return failure("Frame not found.");
      await actor.deleteFrame(frameId);
      return result({ frameId });
    },
  );

  return server;
}

export const mcpRouter = Router();

// Tells MCP clients that AuthKit issues tokens for this server, so they can send the user there to sign in.
mcpRouter.get(["/.well-known/oauth-protected-resource", new URL(getOAuthProtectedResourceMetadataUrl(mcpUrl)).pathname], (_req, res) => {
  res.json({ resource: mcpUrl.href, authorization_servers: [authkitDomain], bearer_methods_supported: ["header"] });
});

const auth = requireBearerAuth({
  verifier: { verifyAccessToken },
  resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(mcpUrl),
});

// Stateless: every request gets its own server, so nothing is kept between calls.
mcpRouter.post(mcpUrl.pathname, auth, async (req, res) => {
  const { userId, organizationId } = req.auth!.extra as { userId: string; organizationId?: string };
  // Tokens from before the user was on a team don't name one.
  const server = createServer(organizationId ?? (await ensureTeam(await workos.userManagement.getUser(userId))));
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on("close", () => {
    transport.close();
    server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});

// Stateless servers have no event stream to open (GET) or session to end (DELETE).
mcpRouter.all(mcpUrl.pathname, (_req, res) => {
  res.sendStatus(405);
});
