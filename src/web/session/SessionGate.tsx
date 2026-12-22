import type { ReactNode } from "react";
import { ErrorState, LoadingState } from "../components/index.js";
import { useSessionEnded } from "../data/client.js";
import { failureCode } from "../data/request.js";
import { identityOf, useSession, type Session } from "../data/session.js";
import { CentredCard } from "./CentredCard.js";
import { openingMessage } from "./messages.js";
import { SessionEnded } from "./SessionEnded.js";
import { SignInPage } from "./SignInPage.js";

export function SessionGate({ children }: { children: (session: Session) => ReactNode }) {
  const { data, error, isFetching, refetch } = useSession();
  const ended = useSessionEnded();

  if (data) {
    return (
      <>
        <div key={identityOf(data)} hidden={ended}>
          {children(data)}
        </div>
        {ended ? <SessionEnded storeName={data.store.name} /> : null}
      </>
    );
  }
  if (error && failureCode(error) === "SESSION_ENDED") return <SignInPage />;
  return (
    <CentredCard>
      {error ? (
        <ErrorState
          title="We could not open your dashboard"
          description={openingMessage(navigator.onLine)}
          retrying={isFetching}
          onRetry={() => void refetch()}
        />
      ) : (
        <LoadingState label="Opening your dashboard" />
      )}
    </CentredCard>
  );
}
