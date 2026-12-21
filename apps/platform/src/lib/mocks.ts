import { ALL_POLIES_EXPORT, getPolicyById } from "./policies-bridge";
import { buildChecksList } from "./result-view";
import type {
  ApiKeyRecord,
  DirectOffer,
  IssuerRecord,
  OpenRequest,
  PolicyId,
  Receipt,
  StoredCredential,
  VerificationResult,
  VerifierAccount,
  VerifierRequestInfo,
} from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;
const MIN_MS = 60 * 1000;

function futureIso(ms: number): string {
  return new Date(Date.now() + ms).toISOString();
}

function pastIso(ms: number): string {
  return new Date(Date.now() - ms).toISOString();
}

export const MOCK_ISSUERS: IssuerRecord[] = [
  {
    id: "iss-college",
    name: "Demo College of Engineering",
    origin: "https://demo-college.example",
    kind: "COLLEGE",
    state: "ACTIVE",
    controller: "0x4f3a8B21c0dE77a1F9e2b3C4d5E6f7a8B9c09c21",
    kid: "dce-2026-01",
    txHash: "0x8e1d4a7c220fb92e3a10d50c1234567890abcdef1234567890abcdef1234b07a",
    registeredAt: "2026-09-12T09:10:00.000Z",
  },
  {
    id: "iss-employer",
    name: "Demo Corp Technologies",
    origin: "https://demo-corp.example",
    kind: "EMPLOYER",
    state: "ACTIVE",
    controller: "0x72c1a904EfB68a51D4e83a10f9B1c2d3E4f561aa",
    kid: "dct-2026-01",
    txHash: "0x3a9c0018df91b22014c0112233445566778899aabbccddeeff00112233447e44",
    registeredAt: "2026-10-03T11:30:00.000Z",
  },
  {
    id: "iss-community",
    name: "Demo Builders Club",
    origin: "https://demo-builders.example",
    kind: "COMMUNITY",
    state: "ACTIVE",
    controller: "0x91bC8a45Cd3012E7f8a90b1c2d3e4f5a6b7c8b12",
    kid: "dbc-2026-01",
    txHash: "0x55fa90c12b4e8f77193a887766554433221100ffeeddccbbaa9988776655c210",
    registeredAt: "2026-11-01T14:20:00.000Z",
  },
  {
    id: "iss-dis",
    name: "Demo Institute of Science",
    origin: "https://dis.example",
    kind: "COLLEGE",
    state: "SUSPENDED",
    controller: "0x12dA34Bc56Ef78901234567890abCDef12345678",
    kid: "dis-2025-01",
    txHash: "0x99ab12cd34ef5678901234567890abcdef1234567890abcdef1234567890aa12",
    registeredAt: "2025-01-18T08:00:00.000Z",
  },
];

export const MOCK_CREDENTIALS: StoredCredential[] = [
  {
    id: "cred-dce-enrolment",
    type: "StudentEnrolment",
    title: "Student enrolment",
    issuerName: "Demo College of Engineering",
    issuerOrigin: "demo-college.example",
    issuerKind: "COLLEGE",
    kid: "dce-2026-01",
    statusIndex: 1042,
    issuedAt: "2026-12-12T10:14:00.000Z",
    expiresAt: "2027-06-15T23:59:59.000Z",
    addedAt: "2026-12-12T10:14:00.000Z",
    source: "DIGITAL",
    holderRef: "DCE25-001",
    claims: {
      currentStudent: true,
      institutionName: "Demo College of Engineering",
      programme: "B.E. Computer Engineering",
      academicYear: "2025-26",
      ageOver18: true,
      ageOver21: false,
    },
    sdJwtDigest: "sha256:4d1f9b8c7e2a034f567890abcdef12345678",
  },
  {
    id: "cred-dce-degree",
    type: "Degree",
    title: "Degree",
    issuerName: "Demo College of Engineering",
    issuerOrigin: "demo-college.example",
    issuerKind: "COLLEGE",
    kid: "dce-2026-01",
    statusIndex: 1088,
    issuedAt: "2026-12-14T15:05:00.000Z",
    expiresAt: "2031-12-31T23:59:59.000Z",
    addedAt: "2026-12-14T15:06:00.000Z",
    source: "PAPER_CLAIMED",
    holderRef: "DCE21-044",
    claims: {
      degreeAwarded: "B.E. Computer Science",
      graduationYear: "2026",
      institutionName: "Demo College of Engineering",
      programme: "Computer Science",
    },
    sdJwtDigest: "sha256:88ac2e110b7d930244ff19aa20cc4488012e",
  },
  {
    id: "cred-dce-semester",
    type: "SemesterResult",
    title: "Semester result",
    issuerName: "Demo College of Engineering",
    issuerOrigin: "demo-college.example",
    issuerKind: "COLLEGE",
    kid: "dce-2026-01",
    statusIndex: 1056,
    issuedAt: "2026-12-14T09:00:00.000Z",
    expiresAt: "2027-12-31T23:59:59.000Z",
    addedAt: "2026-12-14T09:02:00.000Z",
    source: "DIRECT",
    holderRef: "DCE25-001",
    claims: {
      examPassed: true,
      semester: "Semester 5",
      institutionName: "Demo College of Engineering",
      cgpa: "8.92",
    },
    sdJwtDigest: "sha256:29bc87fa3401ee123a0987ff65432100aabb",
  },
  {
    id: "cred-dct-employment",
    type: "Employment",
    title: "Employment",
    issuerName: "Demo Corp Technologies",
    issuerOrigin: "demo-corp.example",
    issuerKind: "EMPLOYER",
    kid: "dct-2026-01",
    statusIndex: 204,
    issuedAt: "2026-11-20T08:30:00.000Z",
    expiresAt: "2027-11-20T23:59:59.000Z",
    addedAt: "2026-11-20T08:35:00.000Z",
    source: "DIRECT",
    holderRef: "EMP-1042",
    claims: {
      activeEmployee: true,
      employerName: "Demo Corp Technologies",
      roleTitle: "Software Engineer",
      department: "Platform Security",
      ageOver18: true,
      ageOver21: true,
    },
    sdJwtDigest: "sha256:91ab33f7d22c8e1040aa55bb77cc99dd11ee",
  },
  {
    id: "cred-dbc-membership",
    type: "Membership",
    title: "Membership",
    issuerName: "Demo Builders Club",
    issuerOrigin: "demo-builders.example",
    issuerKind: "COMMUNITY",
    kid: "dbc-2026-01",
    statusIndex: 519,
    issuedAt: "2026-12-01T12:00:00.000Z",
    expiresAt: "2027-12-01T23:59:59.000Z",
    addedAt: "2026-12-01T12:04:00.000Z",
    source: "DIGITAL",
    holderRef: "DBC-0089",
    claims: {
      activeMember: true,
      communityName: "Demo Builders Club",
      membershipTier: "Core Builder",
      ageOver18: true,
      ageOver21: true,
    },
    sdJwtDigest: "sha256:73fd9012bc3456a7890ef1234567890ab1cd",
  },
  {
    id: "cred-dis-expired",
    type: "StudentEnrolment",
    title: "Student enrolment",
    issuerName: "Demo Institute of Science",
    issuerOrigin: "dis.example",
    issuerKind: "COLLEGE",
    kid: "dis-2025-01",
    statusIndex: 318,
    issuedAt: "2024-08-02T10:00:00.000Z",
    expiresAt: "2025-06-30T23:59:59.000Z",
    addedAt: "2024-08-02T10:05:00.000Z",
    source: "DIGITAL",
    holderRef: "DIS22-119",
    claims: {
      currentStudent: true,
      institutionName: "Demo Institute of Science",
      programme: "B.Sc. Physics",
      academicYear: "2024-25",
    },
    sdJwtDigest: "sha256:11223344556677889900aabbccddeeff0011",
  },
];

export function getMockDirectOffers(): DirectOffer[] {
  return [
    {
      id: "offer-direct-degree",
      issuerName: "Demo College of Engineering",
      issuerOrigin: "demo-college.example",
      issuerKind: "COLLEGE",
      credentialType: "Degree",
      title: "Degree",
      provableClaims: ["degreeAwarded", "graduationYear", "institutionName", "programme"],
      createdAt: pastIso(2 * 60 * MIN_MS),
      expiresAt: futureIso(29 * DAY_MS),
      source: "DIRECT",
      directId: "dir-degree-2026",
      sampleClaims: {
        degreeAwarded: "B.E. Computer Engineering",
        graduationYear: "2026",
        institutionName: "Demo College of Engineering",
        programme: "Computer Engineering",
      },
    },
    {
      id: "offer-direct-club",
      issuerName: "Demo Builders Club",
      issuerOrigin: "demo-builders.example",
      issuerKind: "COMMUNITY",
      credentialType: "Membership",
      title: "Membership",
      provableClaims: ["activeMember", "communityName", "membershipTier", "ageOver18", "ageOver21"],
      createdAt: pastIso(45 * MIN_MS),
      expiresAt: futureIso(30 * DAY_MS),
      source: "DIRECT",
      directId: "dir-club-2026",
      sampleClaims: {
        activeMember: true,
        communityName: "Demo Builders Club",
        membershipTier: "Mentor",
        ageOver18: true,
        ageOver21: true,
      },
    },
  ];
}

export function getMockOpenRequests(): OpenRequest[] {
  return [
    {
      requestId: "req-demo-cinema-18",
      verifierName: "Demo Cinema",
      verifierDomain: "demo-cinema.example",
      purposeLabel: "Age 18 or older",
      policyId: "age-over-18",
      openedAt: pastIso(1 * MIN_MS),
      expiresAt: futureIso(4 * MIN_MS + 18_000),
    },
  ];
}

export const MOCK_RECEIPTS: Receipt[] = [
  {
    id: "rcpt-01",
    verifierName: "Acme Internships",
    verifierDomain: "acme-careers.example",
    purposeLabel: "Student discount eligibility",
    sharedClaims: ["Current student"],
    outcome: "VERIFIED",
    timestamp: "2026-12-21T14:12:00.000Z",
    credentialTitle: "Student enrolment",
  },
  {
    id: "rcpt-02",
    verifierName: "Demo Event Desk",
    verifierDomain: "events.demo-college.example",
    purposeLabel: "College event entry",
    sharedClaims: ["Current student", "Institution name"],
    outcome: "VERIFIED",
    timestamp: "2026-12-18T10:41:00.000Z",
    credentialTitle: "Student enrolment",
  },
  {
    id: "rcpt-03",
    verifierName: "Acme Internships",
    verifierDomain: "acme-careers.example",
    purposeLabel: "Internship eligibility",
    sharedClaims: [],
    outcome: "DECLINED",
    timestamp: "2026-12-09T16:05:00.000Z",
  },
  {
    id: "rcpt-04",
    verifierName: "Campus Books Co.",
    verifierDomain: "campusbooks.example",
    purposeLabel: "Student discount eligibility",
    sharedClaims: [],
    outcome: "EXPIRED",
    timestamp: "2026-12-02T09:30:00.000Z",
  },
];

export const MOCK_VERIFIERS: VerifierAccount[] = [
  {
    id: "ver-acme",
    name: "Acme Internships",
    domain: "acme-careers.example",
    email: "ops@acme-careers.example",
    state: "PENDING_APPROVAL",
    domainVerifiedAt: "2026-12-19T11:20:00.000Z",
    createdAt: "2026-12-18T09:00:00.000Z",
  },
  {
    id: "ver-events",
    name: "Demo Event Desk",
    domain: "events.demo-college.example",
    email: "events@demo-college.example",
    state: "PENDING_DOMAIN",
    domainVerifiedAt: null,
    createdAt: "2026-12-19T14:40:00.000Z",
  },
  {
    id: "ver-books",
    name: "Campus Books Co.",
    domain: "campusbooks.example",
    email: "verify@campusbooks.example",
    state: "ACTIVE",
    domainVerifiedAt: "2026-12-02T10:00:00.000Z",
    createdAt: "2026-12-01T10:00:00.000Z",
  },
  {
    id: "ver-puny",
    name: "Acme Careers",
    domain: "xn--acm-careers-9kb.example",
    email: "admin@xn--acm-careers-9kb.example",
    state: "SUSPENDED",
    domainVerifiedAt: "2026-11-28T08:15:00.000Z",
    createdAt: "2026-11-27T08:15:00.000Z",
  },
];

export const MOCK_API_KEYS: ApiKeyRecord[] = [
  {
    id: "key-cinema",
    name: "Demo Cinema web checkout",
    prefix: "pp_sk_live_4f91",
    allowedPolicies: ["age-over-18", "age-over-21"],
    createdAt: "2026-12-10T11:00:00.000Z",
    lastUsedAt: "2026-12-21T16:40:00.000Z",
    revoked: false,
  },
  {
    id: "key-discounts",
    name: "Campus checkout staging",
    prefix: "pp_sk_live_a82c",
    allowedPolicies: ["student-discount", "member-access"],
    createdAt: "2026-12-04T09:15:00.000Z",
    lastUsedAt: null,
    revoked: false,
  },
];

export function buildMockVerifierRequest(
  requestId: string,
  mockScenario?: string | null,
  policyIdOverride?: PolicyId,
): VerifierRequestInfo {
  const defaultPolicyId: PolicyId =
    policyIdOverride ??
    (requestId.includes("age") || requestId.includes("cinema") || mockScenario === "MULTI_MATCH" || mockScenario === "AGE_FALSE"
      ? "age-over-18"
      : requestId.includes("degree")
        ? "degree-check"
        : requestId.includes("emp")
          ? "employment-check"
          : requestId.includes("mem")
            ? "member-access"
            : "student-discount");

  const policy = getPolicyById(defaultPolicyId);

  let verifierName = requestId.includes("cinema") ? "Demo Cinema" : "Acme Internships";
  let verifierDomain = requestId.includes("cinema") ? "demo-cinema.example" : "acme-careers.example";
  let verifierVerified = true;
  let state: VerifierRequestInfo["state"] = "PENDING";
  let expiresAt = futureIso(4 * MIN_MS + 32_000);

  if (mockScenario === "UNVERIFIED_VERIFIER") {
    verifierVerified = false;
    verifierName = "Unknown Deals";
    verifierDomain = "deals-verify.example";
  } else if (mockScenario === "PUNYCODE_DOMAIN") {
    verifierDomain = "xn--acm-careers-9kb.example";
  } else if (mockScenario === "REQUEST_EXPIRED") {
    state = "EXPIRED";
    expiresAt = pastIso(2 * MIN_MS);
  } else if (mockScenario === "REQUEST_ALREADY_USED") {
    state = "ALREADY_USED";
  } else if (mockScenario === "REQUEST_BUSY") {
    state = "BUSY";
  } else if (mockScenario === "VERIFYING") {
    state = "VERIFYING";
  }

  return {
    requestId,
    verifierName,
    verifierDomain,
    verifierVerified,
    policyId: policy.id,
    purposeLabel: policy.title,
    requiredClaims: policy.requiredClaims,
    optionalClaims: policy.optionalClaims,
    forbiddenClaims: policy.forbiddenClaims,
    acceptsTypes: policy.acceptsTypes,
    expiresAt,
    state,
  };
}

export function buildMockOffer(
  mockScenario?: string | null,
  directId?: string | null,
): DirectOffer {
  if (directId) {
    const found = getMockDirectOffers().find((o) => o.directId === directId);
    if (found) return found;
  }

  return {
    id: "offer-dce-2026-01",
    issuerName:
      mockScenario === "ISSUER_UNKNOWN" ? "Unregistered College" : "Demo College of Engineering",
    issuerOrigin:
      mockScenario === "ISSUER_UNKNOWN" ? "unknown-issuer.example" : "demo-college.example",
    issuerKind: "COLLEGE",
    credentialType: "StudentEnrolment",
    title: "Student enrolment",
    provableClaims: ["currentStudent", "institutionName", "programme", "academicYear", "ageOver18"],
    createdAt: pastIso(5 * MIN_MS),
    expiresAt:
      mockScenario === "OFFER_EXPIRED" ? pastIso(10 * MIN_MS) : futureIso(7 * DAY_MS),
    source: directId ? "DIRECT" : "DIGITAL",
    directId: directId ?? undefined,
    sampleClaims: {
      currentStudent: true,
      institutionName: "Demo College of Engineering",
      programme: "B.E. Computer Engineering",
      academicYear: "2025-26",
      ageOver18: true,
    },
  };
}

export function buildMockVerificationResult(
  request: VerifierRequestInfo,
  mockScenario?: string | null,
  credentialTitle = "Student enrolment",
  issuerName = "Demo College of Engineering",
  issuerKind: "COLLEGE" | "EMPLOYER" | "COMMUNITY" = "COLLEGE",
  selectedClaims?: Array<{ key: string; label: string; value: string; required: boolean }>,
): VerificationResult {
  const defaultDisclosed =
    selectedClaims ??
    request.requiredClaims.map((key) => ({
      key,
      label: key === "ageOver18" ? "Over 18" : key === "currentStudent" ? "Current student" : key,
      value: key === "ageOver18" ? (mockScenario === "AGE_FALSE" ? "No (under 18)" : "Yes (18 or older)") : "Yes",
      required: true,
    }));

  if (mockScenario === "REJECTED_REVOKED") {
    return {
      requestId: request.requestId,
      outcome: "REJECTED",
      assurance: "Issued by the organisation from its own records",
      verifierName: request.verifierName,
      verifierDomain: request.verifierDomain,
      policyId: request.policyId,
      purposeLabel: request.purposeLabel,
      credentialTitle,
      issuerName,
      issuerKind,
      disclosedClaims: [],
      checks: buildChecksList(6, "Credential was revoked on Base Sepolia.", false),
      completedAt: new Date().toISOString(),
      txHash: "0x8e1d4a7c220fb92e3a10d50c1234567890abcdef1234567890abcdef1234b07a",
    };
  }

  if (mockScenario === "INCOMPLETE") {
    return {
      requestId: request.requestId,
      outcome: "INCOMPLETE",
      assurance: "Issued by the organisation from its own records",
      verifierName: request.verifierName,
      verifierDomain: request.verifierDomain,
      policyId: request.policyId,
      purposeLabel: request.purposeLabel,
      credentialTitle,
      issuerName,
      issuerKind,
      disclosedClaims: defaultDisclosed,
      checks: buildChecksList(7, "Required claim was omitted from the presentation.", false),
      completedAt: new Date().toISOString(),
    };
  }

  if (mockScenario === "EXPIRED_CREDENTIAL") {
    return {
      requestId: request.requestId,
      outcome: "EXPIRED",
      assurance: "Issued by the organisation from its own records",
      verifierName: request.verifierName,
      verifierDomain: request.verifierDomain,
      policyId: request.policyId,
      purposeLabel: request.purposeLabel,
      credentialTitle,
      issuerName,
      issuerKind,
      disclosedClaims: defaultDisclosed,
      checks: buildChecksList(5, "Credential expired before this check.", false),
      completedAt: new Date().toISOString(),
    };
  }

  if (mockScenario === "UNABLE_RETRY" || mockScenario === "UNABLE_NO_RETRY") {
    return {
      requestId: request.requestId,
      outcome: "UNABLE_TO_VERIFY",
      assurance: "Issued by the organisation from its own records",
      verifierName: request.verifierName,
      verifierDomain: request.verifierDomain,
      policyId: request.policyId,
      purposeLabel: request.purposeLabel,
      credentialTitle,
      issuerName,
      issuerKind,
      disclosedClaims: [],
      checks: buildChecksList(1, "The blockchain could not be reached. Nothing was changed. Try again.", false),
      completedAt: new Date().toISOString(),
    };
  }

  const ageOver18 =
    request.policyId === "age-over-18"
      ? mockScenario === "AGE_FALSE"
        ? false
        : true
      : undefined;

  return {
    requestId: request.requestId,
    outcome: "VERIFIED",
    assurance: "Issued by the organisation from its own records",
    verifierName: request.verifierName,
    verifierDomain: request.verifierDomain,
    policyId: request.policyId,
    purposeLabel: request.purposeLabel,
    credentialTitle,
    issuerName,
    issuerKind,
    disclosedClaims: defaultDisclosed,
    checks: buildChecksList(undefined, undefined, true),
    ageOver18,
    completedAt: new Date().toISOString(),
  };
}

export const MOCK_SCENARIO_LIST = [
  { key: "DEFAULT", label: "Happy path", route: "/wallet" },
  { key: "INBOX", label: "Inbox with offers & open requests", route: "/wallet/activity?mock=INBOX" },
  { key: "INBOX_EMPTY", label: "Empty inbox", route: "/wallet/activity?mock=INBOX_EMPTY" },
  { key: "MULTI_MATCH", label: "Multi-credential chooser (18+)", route: "/wallet/r/req-cinema-age-18?mock=MULTI_MATCH" },
  { key: "AGE_FALSE", label: "Under 18 (VERIFIED outcome)", route: "/wallet/r/req-cinema-age-18?mock=AGE_FALSE" },
  { key: "UNVERIFIED_VERIFIER", label: "Unverified organisation blocker", route: "/wallet/r/req-unknown-01?mock=UNVERIFIED_VERIFIER" },
  { key: "PUNYCODE_DOMAIN", label: "Punycode lookalike warning", route: "/wallet/r/req-puny-01?mock=PUNYCODE_DOMAIN" },
  { key: "POLICY_MISMATCH", label: "Policy mismatch blocker", route: "/wallet/r/req-degree-01?mock=POLICY_MISMATCH" },
  { key: "REQUEST_EXPIRED", label: "Request expired", route: "/wallet/r/req-exp-01?mock=REQUEST_EXPIRED" },
  { key: "REQUEST_ALREADY_USED", label: "Request already used", route: "/wallet/r/req-used-01?mock=REQUEST_ALREADY_USED" },
  { key: "REQUEST_BUSY", label: "Request busy / in flight", route: "/wallet/r/req-busy-01?mock=REQUEST_BUSY" },
  { key: "VERIFYING", label: "Verifying in progress", route: "/verify/requests/req-live-01?mock=VERIFYING" },
  { key: "REJECTED_REVOKED", label: "Rejected (revoked on Base Sepolia)", route: "/verify/requests/req-rev-01?mock=REJECTED_REVOKED" },
  { key: "INCOMPLETE", label: "Incomplete proof", route: "/verify/requests/req-inc-01?mock=INCOMPLETE" },
  { key: "EXPIRED_CREDENTIAL", label: "Expired credential result", route: "/verify/requests/req-expc-01?mock=EXPIRED_CREDENTIAL" },
  { key: "UNABLE_RETRY", label: "Unable to verify (retryable)", route: "/wallet/r/req-net-01?mock=UNABLE_RETRY" },
  { key: "UNABLE_NO_RETRY", label: "Unable to verify (final)", route: "/wallet/r/req-net-02?mock=UNABLE_NO_RETRY" },
  { key: "ALREADY_REDEEMED", label: "Offer already redeemed", route: "/wallet/offer?mock=ALREADY_REDEEMED#o=offer-1&c=demo" },
  { key: "OFFER_EXPIRED", label: "Offer expired", route: "/wallet/offer?mock=OFFER_EXPIRED#o=offer-2&c=demo" },
  { key: "LOCKED", label: "Offer locked (attempts exceeded)", route: "/wallet/offer?mock=LOCKED#o=offer-3&c=demo" },
  { key: "ISSUER_UNKNOWN", label: "Unknown issuer warning", route: "/wallet/offer?mock=ISSUER_UNKNOWN#o=offer-4&c=demo" },
  { key: "NO_QR_IN_IMAGE", label: "Scanner — no QR in photo", route: "/wallet/scan?mock=NO_QR_IN_IMAGE" },
  { key: "WALLET_NOT_LINKED", label: "Direct issuance — not linked", route: "/issuer" },
] as const;

export { ALL_POLIES_EXPORT };
