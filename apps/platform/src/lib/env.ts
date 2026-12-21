const mockFlag = process.env.NEXT_PUBLIC_API_MOCK;
const nodeEnv = process.env.NODE_ENV;

export function assertMockSafety(): void {
  if (mockFlag === "true" && nodeEnv === "production") {
    throw new Error("Mock mode is not allowed in production");
  }
}

export const isMockMode = mockFlag === "true" && nodeEnv !== "production";
