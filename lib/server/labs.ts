import "server-only"
import { getInstallBranch } from "./updater"

/** Whether features that are not released yet (Addons, Assembly Manual) are available. */
export async function labsEnabled(): Promise<boolean> {
  return (await getInstallBranch()) !== "main" || process.env.NODE_ENV === "development"
}
