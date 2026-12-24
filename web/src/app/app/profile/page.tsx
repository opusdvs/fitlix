import { SessionPage } from "../../../features/auth/session-sync";
import { requireSession } from "../../../features/auth/session";
import { ProfileForm } from "../../../features/profile/profile-form";
import { FeedbackLink } from "../../feedback-link";
import { profile } from "../sections";

export const metadata = { title: `${profile.title} — Fitlix` };

export default async function Profile() {
  const { sessionKey, name, email, csrfToken } = await requireSession();
  return (
    <SessionPage sessionKey={sessionKey}>
      <ProfileForm name={name} email={email} csrfToken={csrfToken} />
      <FeedbackLink />
    </SessionPage>
  );
}
