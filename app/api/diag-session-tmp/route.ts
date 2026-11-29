import { connection } from "next/server";
import { encode } from "next-auth/jwt";
import { connectDatabase, db } from "@/src/prisma/db";

export async function GET() {
  await connection();
  await connectDatabase();

  const users = await db.orm.public.User.all();
  const memberships = await db.orm.public.Membership.all();
  const userIdsWithOrg = new Set(memberships.map((m) => m.userId));

  const withOrg = users.find((u) => userIdsWithOrg.has(u.id));
  const noOrg = users.find((u) => !userIdsWithOrg.has(u.id));

  const authSecret = process.env.AUTH_SECRET;
  if (!authSecret) return Response.json({ error: "no secret" }, { status: 500 });

  async function mint(user: { id: string; email: string; name: string }) {
    return encode({
      token: { sub: user.id, email: user.email, name: user.name },
      secret: authSecret!,
      salt: "__Secure-authjs.session-token",
      maxAge: 8 * 60 * 60,
    });
  }

  return Response.json({
    withOrg: withOrg ? await mint(withOrg) : null,
    noOrg: noOrg ? await mint(noOrg) : null,
    withOrgEmail: withOrg?.email ?? null,
    noOrgEmail: noOrg?.email ?? null,
  });
}
