import Link from "next/link";
import { redirect } from "next/navigation";
import { Clock } from "lucide-react";
import { getAuthUser, getProfile } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata = { title: "Access pending — DCA ERP" };
export const dynamic = "force-dynamic";

// Shown to an authenticated user with no profile when the org IS already
// configured (CLAUDE.md §4). They've signed in, but an Admin hasn't added their
// account yet. If they already have a profile, send them home.
export default async function AccessPendingPage() {
  const user = await getAuthUser();
  if (!user) redirect("/login");

  const profile = await getProfile();
  if (profile) redirect("/dashboard");

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 px-4 py-12">
      <div className="w-full max-w-md">
        <Card>
          <CardHeader>
            <div className="mb-2 flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
                <Clock className="h-5 w-5" />
              </span>
              <div>
                <CardTitle className="text-lg">Access pending</CardTitle>
                <CardDescription>Your account isn&apos;t active yet</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              You&apos;re signed in as{" "}
              <span className="font-medium text-foreground">{user.email}</span>,
              but an administrator hasn&apos;t added your account to this
              organization yet. Please contact your administrator — you&apos;ll
              be able to sign in once they create your profile.
            </p>
            <Button asChild variant="outline" className="w-full">
              <Link href="/auth/signout">Sign out</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
