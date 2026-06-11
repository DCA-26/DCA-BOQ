"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { setupSchema } from "@/lib/validations/settings";
import { completeSetupAction } from "@/app/setup/actions";

// First-run setup wizard (CLAUDE.md §4). Two steps: organization, then the
// founding Admin's profile. On completion the acting user becomes Admin and is
// sent to the dashboard. The signed-in email is fixed (shown read-only).
export function SetupWizard({ email }: { email: string }) {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2>(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [orgName, setOrgName] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [companyName, setCompanyName] = useState("");

  function goToStep2(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (orgName.trim().length < 2) {
      setError("Organization name is required.");
      return;
    }
    setStep(2);
  }

  async function handleComplete(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const payload = {
      org_name: orgName,
      full_name: fullName,
      phone,
      company_name: companyName,
    };
    const parsed = setupSchema.safeParse(payload);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Please check your input.");
      return;
    }

    setSubmitting(true);
    const result = await completeSetupAction(payload);
    if (!result.ok) {
      setSubmitting(false);
      setError(result.error);
      return;
    }

    // Full reload so Server Components pick up the new profile/role.
    router.replace("/dashboard");
    router.refresh();
  }

  return (
    <Card>
      <CardHeader>
        <div className="mb-2 flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Building2 className="h-5 w-5" />
          </span>
          <div>
            <CardTitle className="text-lg">
              {step === 1 ? "Your organization" : "Your admin profile"}
            </CardTitle>
            <CardDescription>Step {step} of 2</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {error && (
          <Alert variant="destructive" className="mb-4">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {step === 1 ? (
          <form onSubmit={goToStep2} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="org_name">Organization name</Label>
              <Input
                id="org_name"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                placeholder="Design Consultant Architect"
                autoFocus
                required
              />
              <p className="text-xs text-muted-foreground">
                Currency defaults to Indian Rupee (₹). You can change it later in
                Settings.
              </p>
            </div>
            <Button type="submit" className="w-full">
              Continue
            </Button>
          </form>
        ) : (
          <form onSubmit={handleComplete} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="full_name">Your full name</Label>
              <Input
                id="full_name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Jane Architect"
                disabled={submitting}
                autoFocus
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="setup_email">Email</Label>
              <Input id="setup_email" value={email} disabled />
              <p className="text-xs text-muted-foreground">
                You&apos;ll be the organization&apos;s first administrator.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="phone">Phone (optional)</Label>
                <Input
                  id="phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  disabled={submitting}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="company_name">Company (optional)</Label>
                <Input
                  id="company_name"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  disabled={submitting}
                />
              </div>
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setError(null);
                  setStep(1);
                }}
                disabled={submitting}
              >
                Back
              </Button>
              <Button type="submit" className="flex-1" disabled={submitting}>
                {submitting ? "Setting up…" : "Complete setup"}
              </Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
