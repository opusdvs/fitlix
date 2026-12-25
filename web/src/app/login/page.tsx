import { LoginForm } from "../../features/auth/login-form";
import { PublicPage } from "../public-page";

export const metadata = { title: "Вход в Fitlix" };

export default function Login() {
  return (
    <PublicPage variant="login">
      <LoginForm />
    </PublicPage>
  );
}
