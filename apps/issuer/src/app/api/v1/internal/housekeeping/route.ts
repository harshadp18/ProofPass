import { cronRoute, methodNotAllowed } from "@/server/cron";
import { housekeeping } from "@/server/housekeeping";

export const GET = cronRoute(housekeeping);
export const POST = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;
