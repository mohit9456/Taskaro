import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import {
  findOrCreateGoogleUser,
  validateCredentials,
} from "@/server/services/auth.service";
import { connectToDatabase } from "@/server/db/mongodb";
import User from "@/server/models/User";

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt" },

  providers: [
    Credentials({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "text" },
        password: { label: "Password", type: "password" },
      },

      async authorize(credentials: any) {
        if (!credentials?.email || !credentials?.password) return null;

        const user = await validateCredentials(
          credentials.email as string,
          credentials.password as string
        );

        if (!user) {
          return null;
        } else {
          return {
            id: user._id.toString(),
            name: user.name,
            email: user.email,
            role: user.role,
          };
        }
      },
    }),

    Google({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    }),
  ],

  callbacks: {
    async signIn({ user, account }: any) {
      if (account?.provider === "google") {
        try {
          const dbUser = await findOrCreateGoogleUser(user);
          user.id = dbUser._id.toString();
          user.role = dbUser.role;
        } catch (err: any) {
          if (err?.message === "OAuthAccountNotLinked") {
            return "/auth/login?error=OAuthAccountNotLinked";
          }
          console.error("Google signIn error:", err?.message || err);
          return false;
        }
      }
      return true;
    },

    async jwt({ token, user }: any) {
      // First login only
      if (user) {
        token.id = user.id;
        token.name = user.name;
        token.email = user.email;
        token.role = user.role;
      }

      return token;
    },

    async session({ session, token }: any) {
      const userId = token?.id || token?.sub;
      if (userId) {
        session.user.id = userId;
        session.user.role = token.role || "user";
      }

      try {
        await connectToDatabase();

        if (userId) {
          const dbUser = await (User as any).findById(userId).select(
            "name role profileImage about createdAt isPro plan subscriptionExpiresAt"
          ).lean();

          if (dbUser) {
            session.user.id = userId;
            session.user.name = dbUser.name;
            session.user.role = dbUser.role;
            session.user.profileImage = dbUser.profileImage;
            session.user.about = dbUser.about;
            session.user.createdAt = dbUser.createdAt;
            (session.user as any).isPro = Boolean(dbUser.isPro);
            (session.user as any).plan = dbUser.plan || "free";
            (session.user as any).subscriptionExpiresAt = dbUser.subscriptionExpiresAt || null;
          }
        }
      } catch (err: any) {
        console.error("Session DB enrichment skipped:", err?.message || err);
      }

      return session;
    },
  },

  pages: {
    signIn: "/auth/login",
  },

  secret: process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET,
  trustHost: true,
});
