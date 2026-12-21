import type { ClaimKey, CredentialType, PolicyDefinition, PolicyId } from "./types";
import { CLAIM_LABELS } from "./types";

export const ALL_POLICIES: PolicyDefinition[] = [
  {
    id: "student-discount",
    title: "Student discount eligibility",
    description: "Confirm a person is a currently enrolled student.",
    acceptsTypes: ["StudentEnrolment"],
    acceptsLabel: "Student enrolment",
    requiredClaims: ["currentStudent"],
    optionalClaims: ["institutionName"],
    forbiddenClaims: ["programme", "academicYear"],
    ttlSeconds: 300,
  },
  {
    id: "internship-eligibility",
    title: "Internship eligibility",
    description: "Check enrolment and programme for an internship application.",
    acceptsTypes: ["StudentEnrolment"],
    acceptsLabel: "Student enrolment",
    requiredClaims: ["currentStudent", "programme"],
    optionalClaims: ["institutionName", "academicYear"],
    forbiddenClaims: ["cgpa"],
    ttlSeconds: 300,
  },
  {
    id: "college-event",
    title: "College event entry",
    description: "Admit current students of a named institution to an event.",
    acceptsTypes: ["StudentEnrolment"],
    acceptsLabel: "Student enrolment",
    requiredClaims: ["currentStudent", "institutionName"],
    optionalClaims: [],
    forbiddenClaims: ["programme", "academicYear"],
    ttlSeconds: 300,
  },
  {
    id: "exam-pass-check",
    title: "Exam pass check",
    description: "Verify that a candidate passed a semester examination.",
    acceptsTypes: ["SemesterResult"],
    acceptsLabel: "Semester result",
    requiredClaims: ["examPassed", "semester"],
    optionalClaims: ["institutionName", "cgpa"],
    forbiddenClaims: ["academicYear"],
    ttlSeconds: 300,
  },
  {
    id: "age-over-18",
    title: "Age 18 or older",
    description: "Verify binary 18+ eligibility without receiving any birthdate.",
    acceptsTypes: ["StudentEnrolment", "Employment", "Membership"],
    acceptsLabel: "Student enrolment, Employment or Membership",
    requiredClaims: ["ageOver18"],
    optionalClaims: [],
    forbiddenClaims: ["institutionName", "employerName", "communityName", "programme", "roleTitle"],
    ttlSeconds: 300,
  },
  {
    id: "age-over-21",
    title: "Age 21 or older",
    description: "Verify binary 21+ eligibility without receiving any birthdate.",
    acceptsTypes: ["StudentEnrolment", "Employment", "Membership"],
    acceptsLabel: "Student enrolment, Employment or Membership",
    requiredClaims: ["ageOver21"],
    optionalClaims: [],
    forbiddenClaims: ["institutionName", "employerName", "communityName"],
    ttlSeconds: 300,
  },
  {
    id: "degree-check",
    title: "Degree verification",
    description: "Confirm a completed degree awarded by a registered college.",
    acceptsTypes: ["Degree"],
    acceptsLabel: "Degree",
    requiredClaims: ["degreeAwarded", "graduationYear"],
    optionalClaims: ["institutionName", "programme"],
    forbiddenClaims: ["cgpa"],
    ttlSeconds: 300,
  },
  {
    id: "employment-check",
    title: "Employment verification",
    description: "Confirm current employment status with a registered employer.",
    acceptsTypes: ["Employment"],
    acceptsLabel: "Employment",
    requiredClaims: ["activeEmployee", "employerName"],
    optionalClaims: ["roleTitle", "department"],
    forbiddenClaims: ["ageOver18", "ageOver21"],
    ttlSeconds: 300,
  },
  {
    id: "member-access",
    title: "Community member access",
    description: "Confirm active membership for club spaces, perks, or events.",
    acceptsTypes: ["Membership"],
    acceptsLabel: "Membership",
    requiredClaims: ["activeMember", "communityName"],
    optionalClaims: ["membershipTier"],
    forbiddenClaims: ["ageOver18", "ageOver21"],
    ttlSeconds: 300,
  },
];

export function getPolicyById(id: PolicyId | string): PolicyDefinition {
  return ALL_POLICIES.find((p) => p.id === id) ?? ALL_POLICIES[0]!;
}

export function isPolicyMatchForCredential(
  acceptsTypes: CredentialType[],
  requiredClaims: ClaimKey[],
  credType: CredentialType,
  claims: Record<string, unknown>,
): boolean {
  if (!acceptsTypes.includes(credType)) return false;
  return requiredClaims.every((key) => key in claims);
}

export function labelForClaim(key: string): string {
  return CLAIM_LABELS[key as ClaimKey] ?? key;
}
