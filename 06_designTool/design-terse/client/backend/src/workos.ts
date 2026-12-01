import { WorkOS } from "@workos-inc/node";

export const clientId = process.env.WORKOS_CLIENT_ID!;
export const workos = new WorkOS(process.env.WORKOS_API_KEY, { clientId });
