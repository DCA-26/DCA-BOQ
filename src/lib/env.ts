// Centralised env access with clear failures (never leak which key is missing
// to the client beyond the variable name).

function required(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(
      `Missing environment variable: ${name}. Copy .env.local.example to .env.local and fill it in.`,
    );
  }
  return value;
}

export const SUPABASE_URL = () =>
  required("NEXT_PUBLIC_SUPABASE_URL", process.env.NEXT_PUBLIC_SUPABASE_URL);

export const SUPABASE_ANON_KEY = () =>
  required("NEXT_PUBLIC_SUPABASE_ANON_KEY", process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

// Server-only. Do not import from client components.
export const SUPABASE_SERVICE_ROLE_KEY = () =>
  required("SUPABASE_SERVICE_ROLE_KEY", process.env.SUPABASE_SERVICE_ROLE_KEY);

export const SITE_URL = () =>
  process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

// Transactional email (Resend). Both optional. When RESEND_API_KEY is present in
// the Next.js server env, sendEmail() dispatches directly via the Resend HTTP API
// (no Edge Function deploy needed). When absent, it falls back to the send-email
// Edge Function relay. Server-only — never import from client components.
export const RESEND_API_KEY = (): string | undefined => process.env.RESEND_API_KEY;

export const EMAIL_FROM = (): string =>
  process.env.EMAIL_FROM ??
  "Design Consultant Architect (DCA) <noreply@dcaarchitects.com>";
