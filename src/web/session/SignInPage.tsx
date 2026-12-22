import { SignInForm } from "./SignInForm.js";
import { CentredCard } from "./CentredCard.js";

export function SignInPage() {
  return (
    <CentredCard>
      <div className="flex flex-col items-center gap-gutter-xs text-center">
        <span className="text-label-md text-muted">PersAI</span>
        <h1 className="text-headline-lg text-on-surface">Log in to your dashboard</h1>
      </div>
      <SignInForm />
    </CentredCard>
  );
}
