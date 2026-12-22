/** An issuer on localhost, made only with core functions. Its answers can be broken on purpose. */
import { createServer, type Server } from "node:http";
import {
  emptyStatusList,
  generateP256,
  issueSdJwtVc,
  setStatus,
  thumbprint,
  type ClaimValue,
  type Evidence,
  type IssuerKind,
  type JWK,
  type VctId,
} from "@proofpass/core";
import { buildStatusListToken } from "@proofpass/core/status/token";
import { privateKeyToAccount } from "viem/accounts";
import { registerIssuer } from "@/server/issuers";
import { hardhatKey } from "./test-env";

export interface TestKey {
  kid: string;
  privateJwk: JWK;
  publicJwk: JWK;
}

export async function newKey(): Promise<TestKey> {
  const pair = await generateP256();
  return { ...pair, kid: await thumbprint(pair.publicJwk) };
}

export class FakeIssuer {
  readonly origin: string;
  /** Keys listed in the metadata; the first one signs. */
  keys: TestKey[] = [];
  /** `true`: that endpoint answers 503. */
  metadataDown = false;
  statusDown = false;
  hits = 0;
  private readonly bytes = emptyStatusList();
  private nextIdx = 0;
  private server?: Server;

  constructor(
    private readonly port: number,
    readonly kind: IssuerKind,
  ) {
    this.origin = `http://localhost:${port}`;
  }

  get statusUri(): string {
    return `${this.origin}/status/1`;
  }

  async start(): Promise<this> {
    this.keys = [await newKey()];
    this.server = createServer((req, res) => {
      this.hits++;
      void this.answer(req.url ?? "").then(({ status, type, body }) =>
        res.writeHead(status, { "content-type": type }).end(body),
      );
    });
    await new Promise<void>((r) => this.server!.listen(this.port, r));
    return this;
  }

  stop(): void {
    this.server?.closeAllConnections();
    this.server?.close();
  }

  private async answer(url: string) {
    const signer = this.keys[0]!;
    if (url === "/.well-known/jwt-vc-issuer" && !this.metadataDown) {
      const keys = this.keys.map((k) => ({ ...k.publicJwk, kid: k.kid, use: "sig", alg: "ES256" }));
      const body = JSON.stringify({ issuer: this.origin, jwks: { keys } });
      return { status: 200, type: "application/json", body };
    }
    if (url === "/status/1" && !this.statusDown) {
      const { token } = await buildStatusListToken({
        uri: this.statusUri,
        bytes: this.bytes,
        issuerPrivateJwk: signer.privateJwk,
        kid: signer.kid,
        now: Math.floor(Date.now() / 1000),
      });
      return { status: 200, type: "application/statuslist+jwt", body: token };
    }
    return { status: 503, type: "text/plain", body: "down" };
  }

  register(name: string) {
    return registerIssuer(null, {
      name,
      origin: this.origin,
      kind: this.kind,
      controllerAddress: privateKeyToAccount(hardhatKey(1)).address,
      initialKid: this.keys[0]!.kid,
    });
  }

  setStatus(idx: number, value: 0 | 1 | 2): void {
    setStatus(this.bytes, idx, value);
  }

  async issue(
    vct: VctId,
    claims: Record<string, ClaimValue>,
    key: TestKey = this.keys[0]!,
    evidence?: Evidence,
    now = Math.floor(Date.now() / 1000),
  ) {
    const holder = (await generateP256()).privateJwk;
    const idx = this.nextIdx++;
    const credential = await issueSdJwtVc({
      issuer: this.origin,
      vct,
      claims,
      holderPublicJwk: { kty: holder.kty, crv: holder.crv, x: holder.x, y: holder.y },
      statusIdx: idx,
      statusUri: this.statusUri,
      issuerPrivateJwk: key.privateJwk,
      issuerKid: key.kid,
      now,
      evidence,
    });
    return { credential, holder, idx };
  }
}

export type Issued = Awaited<ReturnType<FakeIssuer["issue"]>>;

export const ENROLMENT_CLAIMS = {
  currentStudent: true,
  institutionName: "Test College",
  programme: "B.E. Computer Engineering",
  academicYear: "2025-26",
  ageOver18: true,
  ageOver21: false,
};
export const AADHAAR_CLAIMS = {
  ageOver18: true,
  ageOver21: true,
  name: "Test Holder",
  gender: "F",
  state: "Test State",
};
export const DEGREE_CLAIMS = {
  degreeAwarded: true,
  degreeName: "B.E.",
  institutionName: "Test College",
  graduationYear: 2024,
};
