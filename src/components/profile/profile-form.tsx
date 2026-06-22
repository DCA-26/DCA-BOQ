"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ROLE_LABELS } from "@/lib/roles";
import { type TradeDomain } from "@/lib/validations/vendor";
import { DomainChips } from "@/components/vendors/domain-chips";
import { updateOwnProfileAction } from "@/app/(app)/users/actions";
import type { Profile } from "@/types/database";

// Self-service profile editor (every role). Lets a signed-in user change their
// own name and essential contact details — but not the things only an Admin
// controls (email, role, active state), which are shown read-only for context.
// Contractors can also keep their trade domains up to date.
export function ProfileForm({ profile }: { profile: Profile }) {
  const router = useRouter();
  const isContractor = profile.role === "contractor";

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const [fullName, setFullName] = useState(profile.full_name);
  const [company, setCompany] = useState(profile.company_name ?? "");
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [domains, setDomains] = useState<Set<string>>(
    new Set(profile.specializations ?? []),
  );

  function toggleDomain(d: TradeDomain) {
    setDomains((prev) => {
      const next = new Set(prev);
      if (next.has(d)) next.delete(d);
      else next.add(d);
      return next;
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    setSubmitting(true);

    const result = await updateOwnProfileAction({
      full_name: fullName,
      company_name: company,
      phone,
      specializations: isContractor ? [...domains] : [],
    });

    setSubmitting(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }
    setSaved(true);
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {saved && (
        <Alert>
          <AlertDescription>Your profile has been updated.</AlertDescription>
        </Alert>
      )}

      <div className="space-y-2">
        <Label htmlFor="full_name">Full name</Label>
        <Input
          id="full_name"
          value={fullName}
          onChange={(e) => {
            setFullName(e.target.value);
            setSaved(false);
          }}
          disabled={submitting}
          required
        />
      </div>

      {/* Email + role are managed by an Admin — read-only here for context. */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" value={profile.email} disabled readOnly />
          <p className="text-xs text-muted-foreground">
            Your sign-in email can&apos;t be changed here.
          </p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="role">Role</Label>
          <Input id="role" value={ROLE_LABELS[profile.role]} disabled readOnly />
          <p className="text-xs text-muted-foreground">
            Roles are set by an administrator.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="company">Company (optional)</Label>
          <Input
            id="company"
            value={company}
            onChange={(e) => {
              setCompany(e.target.value);
              setSaved(false);
            }}
            disabled={submitting}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="phone">Phone (optional)</Label>
          <Input
            id="phone"
            value={phone}
            onChange={(e) => {
              setPhone(e.target.value);
              setSaved(false);
            }}
            disabled={submitting}
          />
        </div>
      </div>

      {isContractor && (
        <div className="space-y-2">
          <Label>Specialization / domain</Label>
          <DomainChips
            value={domains}
            onToggle={toggleDomain}
            disabled={submitting}
          />
          <p className="text-xs text-muted-foreground">
            Trade domains you work in — used when architects invite vendors to a
            tender.
          </p>
        </div>
      )}

      <div className="flex justify-end">
        <Button type="submit" disabled={submitting}>
          {submitting ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}
