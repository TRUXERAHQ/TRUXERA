import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { getUserStatusForAuth, persistAuthenticatedUser } from "@/src/prisma/auth-data";
import { isAdminUserStatus, type AdminUserStatus } from "@/src/admin/policy";

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [Google],
  pages: {
    signIn: "/login",
  },
  session: {
    strategy: "jwt",
    maxAge: 8 * 60 * 60,
  },
  callbacks: {
    signIn({ account, profile, user }) {
      return (
        account?.provider === "google" &&
        profile?.email_verified === true &&
        typeof user.email === "string"
      );
    },
    async jwt({ token, user, account }) {
      if (user?.email) {
        const persistentUser = await persistAuthenticatedUser(
          user.email,
          user.name ?? user.email,
          account,
        );
        token.sub = persistentUser.id;
        token.email = persistentUser.email;
        token.name = persistentUser.name;
      }

      return token;
    },
    async session({ session, token }) {
      if (session.user && token.sub) {
        session.user.id = token.sub;
        // Re-check account status on every session resolution so staff
        // suspension/blocking/removal takes effect without waiting for the
        // 8h JWT to expire. Unknown/undetermined status fails open to
        // ACTIVE — the restriction states themselves are enforced by proxy.
        try {
          const status = await getUserStatusForAuth(token.sub);
          session.user.status = isAdminUserStatus(status)
            ? (status as AdminUserStatus)
            : "ACTIVE";
        } catch {
          session.user.status = "ACTIVE";
        }
      }

      return session;
    },
  },
});
