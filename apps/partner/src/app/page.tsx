import { DemoCinema } from "@/components/DemoCinema";
import { readResult } from "@/lib/signed-result";

export default async function DemoCinemaPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { result } = await searchParams;
  return <DemoCinema initial={typeof result === "string" ? readResult(result) : null} />;
}
