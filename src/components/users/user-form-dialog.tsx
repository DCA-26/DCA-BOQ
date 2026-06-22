"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Dialog, DialogHeader, DialogFooter } from "@/components/ui/dialog";
import { ROLES, ROLE_LABELS, type Role } from "@/lib/roles";
import { type TradeDomain } from "@/lib/validations/vendor";
import { DomainChips } from "@/components/vendors/domain-chips";
import { createUserAction, updateUserAction } from "@/app/(app)/users/actions";
import type { Profile } from "@/types/database";

type Props =
  | { mode: "create"; user?: undefined; isSelf?: undefined }
  | { mode: "edit"; user: Profile; isSelf: boolean };

// Single form used for both creating and editing a user. The password field
// only appears in create mode (resets are a separate concern).
export function UserFormDialog(props: Props) {
  const router = useRouter();
  const editing = props.mode === "edit";
  const user = props.user;

  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [fullName, setFullName] = useState(user?.full_name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [role, setRole] = useState<Role>(user?.role ?? "jr_architect");
  const [password, setPassword] = useState("");
  const [company, setCompany] = useState(user?.company_name ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [domains, setDomains] = useState<Set<string>>(
    new Set(user?.specializations ?? []),
  );

  function toggleDomain(d: TradeDomain) {
    setDomains((prev) => {
      const next = new Set(prev);
      if (next.has(d)) next.delete(d);
      else next.add(d);
      return next;
    });
  }

  function reset() {
    setError(null);
    if (!editing) {
      setFullName("");
      setEmail("");
      setRole("jr_architect");
      setPassword("");
      setCompany("");
      setPhone("");
      setDomains(new Set());
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const specializations = role === "contractor" ? [...domains] : [];
    const result = editing
      ? await updateUserAction({
          id: user!.id,
          full_name: fullName,
          role,
          company_name: company,
          phone,
          specializations,
        })
      : await createUserAction({
          full_name: fullName,
          email,
          role,
          password,
          company_name: company,
          phone,
          specializations,
        });

    setSubmitting(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    setOpen(false);
    reset();
    router.refresh();
  }

  return (
    <>
      {editing ? (
        <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
          Edit
        </Button>
      ) : (
        <Button onClick={() => setOpen(true)}>Add user</Button>
      )}

      <Dialog open={open} onOpenChange={setOpen} className="max-w-lg">
        <DialogHeader
          title={editing ? "Edit user" : "Add user"}
          description={
            editing
              ? "Update this user's details and role."
              : "Create a new account. This is the only place accounts are created."
          }
        />

        {error && (
          <Alert variant="destructive" className="mb-4">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="full_name">Full name</Label>
            <Input
              id="full_name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              disabled={submitting}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              // Email is the auth identity — immutable after creation here.
              disabled={editing || submitting}
              required
            />
            {editing && (
              <p className="text-xs text-muted-foreground">
                Email can&apos;t be changed after the account is created.
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="role">Role</Label>
            <Select
              id="role"
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
              disabled={submitting || (editing && props.isSelf)}
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </Select>
            {editing && props.isSelf && (
              <p className="text-xs text-muted-foreground">
                You can&apos;t change your own role.
              </p>
            )}
          </div>

          {!editing && (
            <div className="space-y-2">
              <Label htmlFor="password">Initial password</Label>
              <Input
                id="password"
                type="text"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
                autoComplete="new-password"
                disabled={submitting}
                required
              />
              <p className="text-xs text-muted-foreground">
                Share this with the user securely; they can change it after
                signing in.
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="company">Company (optional)</Label>
              <Input
                id="company"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                disabled={submitting}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="phone">Phone (optional)</Label>
              <Input
                id="phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                disabled={submitting}
              />
            </div>
          </div>

          {role === "contractor" && (
            <div className="space-y-2">
              <Label>Specialization / domain</Label>
              <DomainChips
                value={domains}
                onToggle={toggleDomain}
                disabled={submitting}
              />
              <p className="text-xs text-muted-foreground">
                Trade domains this contractor works in — used to filter vendors
                when inviting them to a tender.
              </p>
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setOpen(false);
                reset();
              }}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting
                ? "Saving…"
                : editing
                  ? "Save changes"
                  : "Create user"}
            </Button>
          </DialogFooter>
        </form>
      </Dialog>
    </>
  );
}
