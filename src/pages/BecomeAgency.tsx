import { AgencyRequest } from "../components/AgencyRequest";

/**
 * Dedicated agency-onboarding page, reached from the landing
 * "Pour les agences" section. It deliberately lives outside the
 * client space: a client dashboard is for reservations and the
 * profile, not for joining the platform as an agency.
 */
export function BecomeAgency() {
  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-12 sm:px-8">
      <AgencyRequest />
    </div>
  );
}
