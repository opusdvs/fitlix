import { redirect } from "next/navigation";
import { LoginForm } from "../../features/auth/login-form";
import { readSession } from "../../features/auth/session";
import { SessionError } from "../../features/auth/session-error";
import { PublicPage } from "../public-page";

export const metadata = { title: "Вход в Fitlix" };

export default async function Login() {
  const session = await readSession();
  if (session === "unavailable") return <SessionError />;
  if (session) redirect("/app");

  return (
    <PublicPage variant="login">
      <LoginForm />
    </PublicPage>
  );
}
