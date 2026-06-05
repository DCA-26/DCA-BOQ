import { redirect } from "next/navigation";

// Root. Middleware already redirects "/" (authenticated -> /dashboard,
// otherwise -> /login). This is a belt-and-suspenders fallback.
export default function Home() {
  redirect("/dashboard");
}
