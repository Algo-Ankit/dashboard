import { useState, type SyntheticEvent } from "react";
import { Button, Field } from "../components/index.js";
import { failureCode } from "../data/request.js";
import { signIn } from "../data/session.js";
import { signInMessage } from "./messages.js";

function textOf(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

export function SignInForm() {
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    setPending(true);
    setProblem(null);
    try {
      await signIn({ email: textOf(form, "email"), password: textOf(form, "password") });
    } catch (error) {
      setProblem(signInMessage(failureCode(error), navigator.onLine));
    }
    setPending(false);
  };

  return (
    <form
      method="post"
      className="flex w-full flex-col gap-gutter-md text-left"
      onSubmit={(event) => void submit(event)}
    >
      <Field label="Email" name="email" type="email" autoComplete="username" required />
      <Field
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        required
      />
      {problem ? (
        <p role="alert" className="text-label-md text-danger">
          {problem}
        </p>
      ) : null}
      <Button type="submit" variant="primary" pending={pending} pendingLabel="Logging in">
        Log in
      </Button>
    </form>
  );
}
