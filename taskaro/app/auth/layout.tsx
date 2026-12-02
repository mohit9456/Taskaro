import React from "react";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Authentication | Taskaro",
  description: "Log in or sign up to your Taskaro account",
};

export default async function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  let session = null;
  try {
    session = await auth();
  } catch {
    session = null;
  }

    if (session?.user) {
      redirect("/dashboard");
    }

    return <>{children}</>;
  }

