import type { User } from "@workos-inc/node";
import { prisma } from "./db";
import { workos } from "./workos";

const pending = new Map<string, Promise<string>>();

/**
 * Returns the id of the user's team (a WorkOS organization), creating one with them as admin if they aren't on any.
 * Canvases they made before they had a team move into it.
 */
export function ensureTeam(user: Pick<User, "id" | "email" | "firstName">): Promise<string> {
  // The browser sends several requests at once, so share one lookup per user rather than creating several teams.
  let team = pending.get(user.id);
  if (!team) {
    team = findOrCreateTeam(user).finally(() => pending.delete(user.id));
    pending.set(user.id, team);
  }
  return team;
}

async function findOrCreateTeam(user: Pick<User, "id" | "email" | "firstName">): Promise<string> {
  const { data } = await workos.userManagement.listOrganizationMemberships({ userId: user.id, statuses: ["active"] });
  let organizationId = data[0]?.organizationId;
  if (!organizationId) {
    const organization = await workos.organizations.createOrganization({ name: `${user.firstName || user.email}'s Team` });
    await workos.userManagement.createOrganizationMembership({ userId: user.id, organizationId: organization.id, roleSlug: "admin" });
    organizationId = organization.id;
  }
  await prisma.canvas.updateMany({
    where: { organizationId: null, members: { some: { userId: user.id } } },
    data: { organizationId },
  });
  return organizationId;
}
