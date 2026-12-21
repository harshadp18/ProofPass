import { z } from "zod";

export const IssuerKindSchema = z.enum(["COLLEGE", "EMPLOYER", "COMMUNITY"]);
export type IssuerKind = z.infer<typeof IssuerKindSchema>;

export interface IssuerKindConfig {
  kind: IssuerKind;
  displayName: string;
  origin: string;
  email: string;
  memberSingular: string;
  memberPlural: string;
  idLabel: string;
  inactiveLabel: string;
  departmentLabel: string;
  credentialTypes: Array<{
    type: string;
    label: string;
    description: string;
  }>;
  members: Array<{
    id: string;
    displayName: string;
    refId: string;
    meta: string;
    active: boolean;
    walletLinked: boolean;
  }>;
}

export const ISSUER_CONFIGS: Record<IssuerKind, IssuerKindConfig> = {
  COLLEGE: {
    kind: "COLLEGE",
    displayName: "Demo College of Engineering",
    origin: "demo-college.example",
    email: "registrar@demo-college.example",
    memberSingular: "Student",
    memberPlural: "Students",
    idLabel: "Roll number",
    inactiveLabel: "Not enrolled",
    departmentLabel: "Programme",
    credentialTypes: [
      {
        type: "StudentEnrolment",
        label: "Student enrolment",
        description: "Proves current enrolment and optional 18+ status; holder chooses what to share.",
      },
      {
        type: "Degree",
        label: "Degree",
        description: "Confirms a completed degree awarded by Demo College of Engineering.",
      },
      {
        type: "SemesterResult",
        label: "Semester result",
        description: "Confirms semester exam completion and optional CGPA.",
      },
    ],
    members: [
      { id: "m-001", displayName: "Demo Student 001", refId: "DCE25-001", meta: "B.E. Computer Engineering · 2025-26", active: true, walletLinked: true },
      { id: "m-012", displayName: "Demo Student 012", refId: "DCE25-012", meta: "B.E. Computer Engineering · 2025-26", active: true, walletLinked: false },
      { id: "m-014", displayName: "Demo Student 014", refId: "DCE24-014", meta: "B.E. Computer Engineering · 2024-25", active: false, walletLinked: false },
    ],
  },
  EMPLOYER: {
    kind: "EMPLOYER",
    displayName: "Demo Corp Technologies",
    origin: "demo-corp.example",
    email: "people@demo-corp.example",
    memberSingular: "Employee",
    memberPlural: "Employees",
    idLabel: "Employee ID",
    inactiveLabel: "Inactive",
    departmentLabel: "Department",
    credentialTypes: [
      {
        type: "Employment",
        label: "Employment",
        description: "Proves active employment, role/department (optional), and 18+ / 21+ eligibility.",
      },
    ],
    members: [
      { id: "e-1042", displayName: "Aarav Mehta", refId: "EMP-1042", meta: "Platform Security · Full-time", active: true, walletLinked: true },
      { id: "e-1088", displayName: "Priya Nair", refId: "EMP-1088", meta: "Product Design · Full-time", active: true, walletLinked: false },
      { id: "e-0911", displayName: "Rohan Das", refId: "EMP-0911", meta: "Alumni · Departed 2025", active: false, walletLinked: false },
    ],
  },
  COMMUNITY: {
    kind: "COMMUNITY",
    displayName: "Demo Builders Club",
    origin: "demo-builders.example",
    email: "stewards@demo-builders.example",
    memberSingular: "Member",
    memberPlural: "Members",
    idLabel: "Membership number",
    inactiveLabel: "Inactive",
    departmentLabel: "Tier",
    credentialTypes: [
      {
        type: "Membership",
        label: "Membership",
        description: "Proves active community membership, tier (optional), and 18+ / 21+ eligibility.",
      },
    ],
    members: [
      { id: "c-0089", displayName: "Maya Verma", refId: "DBC-0089", meta: "Core Builder · Active", active: true, walletLinked: true },
      { id: "c-0104", displayName: "Kabir Sen", refId: "DBC-0104", meta: "Contributor · Active", active: true, walletLinked: false },
      { id: "c-0031", displayName: "Neha Rao", refId: "DBC-0031", meta: "Paused membership", active: false, walletLinked: false },
    ],
  },
};

export type IssuerCredentialState =
  | "ISSUED"
  | "OFFERED"
  | "SUSPENDED"
  | "REVOKED"
  | "OFFER_EXPIRED"
  | "LOCKED";

export interface IssuerCredentialRecord {
  id: string;
  kind: IssuerKind;
  holderName: string;
  refId: string;
  detailMeta: string;
  typeLabel: string;
  state: IssuerCredentialState;
  channel: "Digital" | "Direct" | "Paper";
  issuedAt: string | null;
  expiresAt: string | null;
  statusIndex: number;
  offerStatus: string;
  anchorTx?: string;
}

export const INITIAL_ISSUER_RECORDS: IssuerCredentialRecord[] = [
  { id: "DCE25-001", kind: "COLLEGE", holderName: "Demo Student 001", refId: "DCE25-001", detailMeta: "B.E. Computer Engineering · 2025-26", typeLabel: "Student enrolment", state: "ISSUED", channel: "Digital", issuedAt: "12 Dec 2026 · 10:14", expiresAt: "15 Jun 2027", statusIndex: 1042, offerStatus: "Redeemed · 12 Dec 2026 · 10:14" },
  { id: "DCE25-002", kind: "COLLEGE", holderName: "Demo Student 002", refId: "DCE25-002", detailMeta: "B.E. Computer Engineering · 2025-26", typeLabel: "Student enrolment", state: "OFFERED", channel: "Direct", issuedAt: null, expiresAt: null, statusIndex: 1043, offerStatus: "Waiting to be claimed" },
  { id: "DCE25-003", kind: "COLLEGE", holderName: "Demo Student 003", refId: "DCE25-003", detailMeta: "B.E. Electronics · 2025-26", typeLabel: "Degree", state: "ISSUED", channel: "Paper", issuedAt: "10 Dec 2026 · 15:20", expiresAt: "15 Jun 2031", statusIndex: 1044, offerStatus: "Claimed from printed copy" },
  { id: "DCE25-004", kind: "COLLEGE", holderName: "Demo Student 004", refId: "DCE25-004", detailMeta: "B.E. Mechanical · 2025-26", typeLabel: "Student enrolment", state: "SUSPENDED", channel: "Digital", issuedAt: "04 Dec 2026 · 09:00", expiresAt: "15 Jun 2027", statusIndex: 1045, offerStatus: "Redeemed · 04 Dec 2026", anchorTx: "0x8e1d4a7c220fb92e3a10d50c1234567890abcdef1234567890abcdef1234b07a" },
  { id: "DCE25-005", kind: "COLLEGE", holderName: "Demo Student 005", refId: "DCE25-005", detailMeta: "B.E. Civil · 2025-26", typeLabel: "Student enrolment", state: "REVOKED", channel: "Digital", issuedAt: "01 Dec 2026 · 11:30", expiresAt: "15 Jun 2027", statusIndex: 1046, offerStatus: "Redeemed · 01 Dec 2026", anchorTx: "0x3a9c0018df91b22014c0112233445566778899aabbccddeeff00112233447e44" },
  { id: "DCE25-006", kind: "COLLEGE", holderName: "Demo Student 006", refId: "DCE25-006", detailMeta: "B.E. Computer Engineering · 2025-26", typeLabel: "Student enrolment", state: "OFFER_EXPIRED", channel: "Digital", issuedAt: null, expiresAt: null, statusIndex: 1047, offerStatus: "Invite expired after 7 days" },
  { id: "DCE25-007", kind: "COLLEGE", holderName: "Demo Student 007", refId: "DCE25-007", detailMeta: "B.E. Computer Engineering · 2025-26", typeLabel: "Student enrolment", state: "LOCKED", channel: "Digital", issuedAt: null, expiresAt: null, statusIndex: 1048, offerStatus: "Locked after failed attempts" },
  { id: "EMP-1042", kind: "EMPLOYER", holderName: "Aarav Mehta", refId: "EMP-1042", detailMeta: "Platform Security · Software Engineer", typeLabel: "Employment", state: "ISSUED", channel: "Direct", issuedAt: "20 Nov 2026 · 08:30", expiresAt: "20 Nov 2027", statusIndex: 204, offerStatus: "Added to wallet · 20 Nov 2026" },
  { id: "EMP-1088", kind: "EMPLOYER", holderName: "Priya Nair", refId: "EMP-1088", detailMeta: "Product Design · Senior Designer", typeLabel: "Employment", state: "OFFERED", channel: "Digital", issuedAt: null, expiresAt: null, statusIndex: 205, offerStatus: "7-day invite link sent" },
  { id: "DBC-0089", kind: "COMMUNITY", holderName: "Maya Verma", refId: "DBC-0089", detailMeta: "Core Builder", typeLabel: "Membership", state: "ISSUED", channel: "Digital", issuedAt: "01 Dec 2026 · 12:00", expiresAt: "01 Dec 2027", statusIndex: 519, offerStatus: "Redeemed · 01 Dec 2026" },
  { id: "DBC-0104", kind: "COMMUNITY", holderName: "Kabir Sen", refId: "DBC-0104", detailMeta: "Contributor", typeLabel: "Membership", state: "OFFERED", channel: "Digital", issuedAt: null, expiresAt: null, statusIndex: 520, offerStatus: "7-day invite link sent" },
];

export function resolveIssuerKind(searchParam?: string | null): IssuerKind {
  const fromParam = IssuerKindSchema.safeParse(searchParam?.toUpperCase());
  if (fromParam.success) return fromParam.data;
  const fromEnv = IssuerKindSchema.safeParse(
    process.env.NEXT_PUBLIC_ISSUER_KIND?.toUpperCase(),
  );
  if (fromEnv.success) return fromEnv.data;
  return "COLLEGE";
}

export function getPlatformUrl(): string {
  return process.env.NEXT_PUBLIC_PLATFORM_URL ?? "http://localhost:3000";
}
