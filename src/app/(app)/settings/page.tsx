import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { SettingsForm } from "@/components/settings/settings-form";
import { LogoUploadForm } from "@/components/settings/logo-upload-form";
import type { OrganizationSettings } from "@/types/database";

export const metadata = { title: "Settings — DCA ERP" };

// Organization settings — Admin ONLY (CLAUDE.md §11). The page guard plus the
// server action both re-check the role; RLS on organization_settings also gates
// the write to is_admin().
export default async function SettingsPage() {
  await requireRole(["admin"]);

  const supabase = createClient();
  const { data, error } = await supabase
    .from("organization_settings")
    .select("*")
    .limit(1)
    .maybeSingle();

  const settings = (data as OrganizationSettings | null) ?? null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="text-muted-foreground">
          Organization name, currency, and contact details.
        </p>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>
            Couldn&apos;t load settings. Please refresh the page.
          </AlertDescription>
        </Alert>
      )}

      {settings && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Logo</CardTitle>
            <CardDescription>
              Shown in the sidebar and on generated documents.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <LogoUploadForm logoUrl={settings.org_logo_url} />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Organization</CardTitle>
          <CardDescription>
            These details appear across the app and on generated documents.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {settings ? (
            <SettingsForm settings={settings} />
          ) : (
            !error && (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No organization settings found.
              </p>
            )
          )}
        </CardContent>
      </Card>
    </div>
  );
}
