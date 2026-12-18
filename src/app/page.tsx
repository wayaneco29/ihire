import { createPageMetadata } from "@/lib/metadata";
import { LoginForm } from "./(auth)/login/components/LoginForm";

export const metadata = createPageMetadata(
  "Sign in",
  "Sign in to the Division of Southern Leyte Recruitment Portal to access your applicant or staff workspace.",
  { publicPage: true, path: "/" },
);

export default function Home() {
  return <LoginForm />;
}
