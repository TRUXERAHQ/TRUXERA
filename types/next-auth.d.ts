import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: NonNullable<DefaultSession["user"]> & {
      id: string;
      status: "ACTIVE" | "SUSPENDED" | "BLOCKED" | "REMOVED";
    };
  }
}
