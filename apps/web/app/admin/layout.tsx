import { auth } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import AdminNavbar from "../../components/admin/AdminNavbar";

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
    <main className="mx-auto w-full max-w-7xl px-4 pb-8 pt-36 font-[family-name:var(--yaldevi-font)] font-light text-black sm:px-6 lg:px-8">
      <AdminNavbar />
      {children}
    </main>
  );
}