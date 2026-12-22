import type { CredentialState, OfferChannel, OfferState } from "@proofpass/core/api/issuer";
import { VCT, VCT_DISPLAY_NAMES, type IssuerKind, type VctId } from "@proofpass/core/vct";

/** Words that differ between issuer kinds. Data comes from the API. */
export interface IssuerKindConfig {
  memberSingular: string;
  idLabel: string;
  inactiveLabel: string;
  departmentLabel: string;
  /** Claims that can fill the `departmentLabel` row. */
  departmentClaims: readonly string[];
  credentialTypes: Array<{ type: VctId; label: string; description: string }>;
}

const type = (vct: VctId, description: string) => ({
  type: vct,
  label: VCT_DISPLAY_NAMES[vct],
  description,
});

export const ISSUER_CONFIGS: Record<IssuerKind, IssuerKindConfig> = {
  COLLEGE: {
    memberSingular: "Student",
    idLabel: "Roll number",
    inactiveLabel: "Not enrolled",
    departmentLabel: "Programme",
    departmentClaims: ["programme", "degreeName"],
    credentialTypes: [
      type(
        VCT.STUDENT_ENROLMENT,
        "Proves current enrolment and optional 18+ status; holder chooses what to share.",
      ),
      type(VCT.DEGREE, "Confirms a completed degree awarded by the college."),
      type(VCT.SEMESTER_RESULT, "Confirms semester exam completion and optional CGPA."),
    ],
  },
  EMPLOYER: {
    memberSingular: "Employee",
    idLabel: "Employee ID",
    inactiveLabel: "Inactive",
    departmentLabel: "Department",
    departmentClaims: ["department"],
    credentialTypes: [
      type(
        VCT.EMPLOYMENT,
        "Proves active employment, role/department (optional), and 18+ / 21+ eligibility.",
      ),
    ],
  },
  COMMUNITY: {
    memberSingular: "Member",
    idLabel: "Membership number",
    inactiveLabel: "Inactive",
    departmentLabel: "Tier",
    departmentClaims: ["membershipTier"],
    credentialTypes: [
      type(
        VCT.MEMBERSHIP,
        "Proves active community membership, tier (optional), and 18+ / 21+ eligibility.",
      ),
    ],
  },
  BRIDGE: {
    memberSingular: "Member",
    idLabel: "Reference",
    inactiveLabel: "Inactive",
    departmentLabel: "Document",
    departmentClaims: [],
    credentialTypes: [],
  },
};

export const CHANNEL_LABELS: Record<OfferChannel, string> = {
  DIGITAL: "Digital",
  DIRECT: "Direct",
  PAPER: "Paper",
};

export const OFFER_LABELS: Record<OfferState, string> = {
  OPEN: "Waiting to be claimed",
  REDEEMED: "Redeemed",
  EXPIRED: "Invite expired",
  LOCKED: "Locked after failed attempts",
  CANCELLED: "Cancelled",
};

export const stateLabel = (state: CredentialState): string => state.replaceAll("_", " ");

/** The second line under a member: "B.E. Computer Engineering · 2025-26". */
export const memberMeta = (attributes: Record<string, unknown>): string =>
  Object.values(attributes)
    .filter((v) => typeof v === "string")
    .join(" · ");

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(iso));
}

export function formatDateTime(iso: string): string {
  const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
  return `${formatDate(iso)} · ${time.format(new Date(iso))}`;
}

/** Only the tier 2 paper page uses this. */
export function getPlatformUrl(): string {
  return process.env.NEXT_PUBLIC_PLATFORM_URL ?? "http://localhost:3000";
}
