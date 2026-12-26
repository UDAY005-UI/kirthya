import { auth } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Navbar from "../../components/layout/Navbar";

export const metadata: Metadata = {
  title: "Admin · Kirthya",
  robots: { index: false, follow: false },
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { userId, sessionClaims } = await auth();
  if (!userId) redirect("/sign-in");

  const role = (sessionClaims?.metadata as { role?: string } | undefined)?.role;
  if (role?.toLowerCase() !== "admin") redirect("/");

  return (
    <main>
      <Navbar theme="dark"/>
      {children}
    </main>
  );
}