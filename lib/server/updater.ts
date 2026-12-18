import { execFile } from "node:child_process"
import { promisify } from "node:util"
import fs from "node:fs/promises"
import path from "node:path"
import { BUILD_ID } from "@/lib/build-id"

const exec = promisify(execFile)

/**
 * Self-update support for the Pi installation (Settings → Update).
 *
 * The web app runs unprivileged, so it never pulls or builds itself. It only
 * (a) asks git what the remote has, and (b) writes `update.request` into the
 * data directory. `pax-update.path` (installed by setup.sh) starts a root
 * service that pulls, rebuilds, restarts the app and logs to `update.log`.
 *
 * On a Windows PC (windows/install.ps1) the app also writes `update.request`
 * and then starts the "PAX Update" scheduled task, which runs
 * windows/update.ps1: same log and result files, same phases.
 */

export type UpdateCommit = { hash: string; subject: string; date: string }

export type UpdateStatus = {
  /** False when not running from the Pi or Windows installer (dev, Vercel, zip). */
  available: boolean
  /** Installed on a Windows PC (wording in the UI: "PC" instead of "Pi"). */
  windows?: boolean
  reason?: string
  /** Build the server is RUNNING; `current` is only what is checked out. */
  build: string
  current?: UpdateCommit
  /** Null until a check has been made. */
  remote?: UpdateCommit | null
  behind: number
  newCommits: UpdateCommit[]
  checkedAt?: string
  checkError?: string
  /** Phase of the updater service, derived from the files it writes. */
  phase: "idle" | "requested" | "running" | "done" | "failed"
  startedAt?: string
  finishedAt?: string
  log: string
}

const APP_DIR = process.cwd()
const IS_WINDOWS = process.platform === "win32"
/** Scheduled task installed by windows/install.ps1 (overridable for tests). */
const WINDOWS_TASK = process.env.PAX_UPDATE_TASK || "PAX Update"
const UPDATER_BIN = "/usr/local/sbin/pax-update"
/** Written by setup.sh; the fallback when the service env has no PAX_* vars. */
const INSTALL_STATE = "/etc/pax-install.conf"
const DEFAULT_DATA_DIR = "/var/lib/pax"

let DATA_DIR = ""
let BRANCH = "main"

/**
 * The service unit normally passes PAX_DATA_DIR / PAX_BRANCH. An app that was
 * updated some other way (git pull by hand, an older setup.sh) runs under the
 * old unit without them, so fall back to the installer's state file and then
 * to the standard data directory before deciding this is not a Pi.
 */
async function resolveInstall(): Promise<void> {
  if (DATA_DIR) return
  const env = process.env
  if (env.PAX_BRANCH) BRANCH = env.PAX_BRANCH
  if (env.PAX_DATA_DIR) {
    DATA_DIR = env.PAX_DATA_DIR
    return
  }
  if (env.PATERNOSTER_DB_PATH) {
    DATA_DIR = path.dirname(env.PATERNOSTER_DB_PATH)
    return
  }
  try {
    const state = await fs.readFile(INSTALL_STATE, "utf8")
    const get = (key: string) => state.match(new RegExp(`^${key}=(.*)$`, "m"))?.[1]?.trim()
    const branch = get("branch")
    if (branch && !env.PAX_BRANCH) BRANCH = branch
    const dataDir = get("data_dir")
    if (dataDir) {
      DATA_DIR = dataDir
      return
    }
    if (await exists(DEFAULT_DATA_DIR)) DATA_DIR = DEFAULT_DATA_DIR
  } catch {
    // No state file: not installed with setup.sh.
  }
}

const REQUEST_FILE = () => path.join(DATA_DIR, "update.request")
const LOG_FILE = () => path.join(DATA_DIR, "update.log")
const RESULT_FILE = () => path.join(DATA_DIR, "update.result")

async function git(args: string[], timeout = 15_000): Promise<string> {
  // On Windows the app runs as SYSTEM and the checkout belongs to
  // Administrators: without this git stops with "dubious ownership".
  const safe = IS_WINDOWS ? ["-c", "safe.directory=*"] : []
  const { stdout } = await exec("git", [...safe, "-C", APP_DIR, ...args], { timeout, encoding: "utf8" })
  return stdout.trim()
}

function parseCommit(line: string): UpdateCommit | undefined {
  const [hash, date, ...rest] = line.split("\x1f")
  if (!hash) return undefined
  return { hash, date, subject: rest.join("\x1f") }
}

const LOG_FORMAT = "--format=%h\x1f%cI\x1f%s"

async function exists(p: string): Promise<boolean> {
  try {
    await fs.access(p)
    return true
  } catch {
    return false
  }
}

/** Exit code 0 = the task exists (the text output is in the PC's language). */
async function windowsTaskExists(): Promise<boolean> {
  try {
    await exec("schtasks.exe", ["/Query", "/TN", WINDOWS_TASK], { timeout: 10_000, windowsHide: true })
    return true
  } catch {
    return false
  }
}

async function installedOnPi(): Promise<string | undefined> {
  if (IS_WINDOWS) {
    await resolveInstall()
    if (!DATA_DIR) {
      return "This copy of the app was not installed by the Windows installer, so it can't update itself. Run Install-PAX.cmd to install it."
    }
    if (!(await windowsTaskExists())) {
      return "Updating from here needs the PAX updater, which this PC doesn't have yet. Run Start menu > PAX > Update PAX once; it adds the updater and from then on updates start from here."
    }
    if (!(await exists(path.join(APP_DIR, ".git")))) return "The app directory is not a git checkout."
    return undefined
  }
  await resolveInstall()
  if (!DATA_DIR) {
    return "This copy of the app was not installed by the Pi installer (no /etc/pax-install.conf and no PAX_DATA_DIR). Updating from here only works on a Raspberry Pi set up with the one-line installer."
  }
  if (!(await exists(UPDATER_BIN))) {
    return "The updater service is not installed on this Pi yet. Run the one-line installer over SSH once more; it adds the updater and from then on updates start from here."
  }
  if (!(await exists(path.join(APP_DIR, ".git")))) return "The app directory is not a git checkout."
  return undefined
}

/** Remote check result, cached briefly so a page refresh doesn't hammer GitHub. */
let lastCheck: { at: number; remote: UpdateCommit | null; behind: number; newCommits: UpdateCommit[]; error?: string } | undefined
const CHECK_TTL_MS = 5 * 60_000

async function checkRemote(force: boolean) {
  if (!force && lastCheck && Date.now() - lastCheck.at < CHECK_TTL_MS) return lastCheck
  try {
    // Explicit refspec: a single-branch (--depth 1 -b main) clone would not
    // update origin/<branch> for any other branch.
    await git(["fetch", "-q", "origin", `+refs/heads/${BRANCH}:refs/remotes/origin/${BRANCH}`], 30_000)
    const remoteLine = await git(["log", "-1", LOG_FORMAT, `origin/${BRANCH}`])
    const behind = Number(await git(["rev-list", "--count", `HEAD..origin/${BRANCH}`])) || 0
    const newLines = behind > 0 ? await git(["log", "-n", "20", LOG_FORMAT, `HEAD..origin/${BRANCH}`]) : ""
    lastCheck = {
      at: Date.now(),
      remote: parseCommit(remoteLine) ?? null,
      behind,
      newCommits: newLines.split("\n").map(parseCommit).filter((c): c is UpdateCommit => !!c),
    }
  } catch (err) {
    lastCheck = {
      at: Date.now(),
      remote: lastCheck?.remote ?? null,
      behind: lastCheck?.behind ?? 0,
      newCommits: lastCheck?.newCommits ?? [],
      error: err instanceof Error ? err.message.split("\n")[0] : "Could not reach GitHub",
    }
  }
  return lastCheck
}

const AUTO_CHECK_INTERVAL_MS = 6 * 60 * 60_000
const AUTO_CHECK_FIRST_DELAY_MS = 60_000

/**
 * Fetch from GitHub every 6 hours while the server runs, so the Settings tab can
 * flag a new version without anyone pressing "Check for updates". The first
 * check waits a minute so it doesn't compete with startup on a Pi.
 */
/** The git branch this install follows ("main" unless set otherwise). Server-side only. */
export async function getInstallBranch(): Promise<string> {
  await resolveInstall()
  return BRANCH
}

export function startUpdateChecker(): void {
  const g = globalThis as { __paxUpdateChecker?: boolean }
  if (g.__paxUpdateChecker) return
  g.__paxUpdateChecker = true

  const run = async () => {
    try {
      if (await installedOnPi()) return
      const { phase } = await readProgress()
      if (phase === "requested" || phase === "running") return
      await checkRemote(true)
    } catch {
      /* checkRemote records its own errors; a failed tick just waits for the next one */
    }
  }

  setTimeout(() => {
    void run()
    setInterval(() => void run(), AUTO_CHECK_INTERVAL_MS).unref?.()
  }, AUTO_CHECK_FIRST_DELAY_MS).unref?.()
}

async function readTail(file: string, maxBytes = 12_000): Promise<string> {
  try {
    const buf = await fs.readFile(file)
    return buf.subarray(Math.max(0, buf.length - maxBytes)).toString("utf8")
  } catch {
    return ""
  }
}

async function readProgress(): Promise<Pick<UpdateStatus, "phase" | "startedAt" | "finishedAt" | "log">> {
  if (!DATA_DIR) return { phase: "idle", log: "" }
  const [requested, log, result] = await Promise.all([
    exists(REQUEST_FILE()),
    readTail(LOG_FILE()),
    readTail(RESULT_FILE(), 200),
  ])
  const startedAt = /Update started (\S+)/.exec(log)?.[1]
  if (result.startsWith("ok")) return { phase: "done", startedAt, finishedAt: result.split(" ")[1]?.trim(), log }
  if (result.startsWith("failed")) return { phase: "failed", startedAt, finishedAt: result.split(" ")[2]?.trim(), log }
  if (requested) return { phase: "requested", log }
  if (startedAt) {
    // A run cut short by a crash or power loss never writes update.result, so
    // without this check the panel would show "Updating" forever.
    if (await updaterStillRunning()) return { phase: "running", startedAt, log }
    // The updater may have finished between reading the files above and
    // asking whether it still runs (that check takes a moment on Windows).
    const [lateLog, late] = await Promise.all([readTail(LOG_FILE()), readTail(RESULT_FILE(), 200)])
    if (late.startsWith("ok")) return { phase: "done", startedAt, finishedAt: late.split(" ")[1]?.trim(), log: lateLog }
    if (late.startsWith("failed")) return { phase: "failed", startedAt, finishedAt: late.split(" ")[2]?.trim(), log: lateLog }
    return {
      phase: "failed",
      startedAt,
      log: log + "\n==> This update was interrupted (the Pi or PC restarted, or the updater stopped). Start it again with Check for updates.\n",
    }
  }
  return { phase: "idle", log }
}

const STALE_LOG_MS = 30 * 60_000

async function windowsTaskRunning(): Promise<boolean | undefined> {
  try {
    const { stdout } = await exec(
      "powershell.exe",
      ["-NoProfile", "-Command", `(Get-ScheduledTask -TaskName '${WINDOWS_TASK}' -ErrorAction Stop).State`],
      { timeout: 15_000, encoding: "utf8", windowsHide: true },
    )
    return stdout.trim() === "Running"
  } catch {
    return undefined
  }
}

async function updaterStillRunning(): Promise<boolean> {
  if (IS_WINDOWS) {
    const running = await windowsTaskRunning()
    if (running !== undefined) return running
    try {
      const { mtimeMs } = await fs.stat(LOG_FILE())
      return Date.now() - mtimeMs < STALE_LOG_MS
    } catch {
      return false
    }
  }
  try {
    const { stdout } = await exec("systemctl", ["is-active", "pax-update.service"], { timeout: 5_000, encoding: "utf8" })
    return /^(active|activating|reloading)/.test(stdout.trim())
  } catch (err) {
    // is-active exits non-zero for inactive/failed units and still prints the state.
    const out = (err as { stdout?: string }).stdout?.trim()
    if (out) return /^(active|activating|reloading)/.test(out)
    // No systemctl answer: fall back to whether the log is still being written.
    try {
      const { mtimeMs } = await fs.stat(LOG_FILE())
      return Date.now() - mtimeMs < STALE_LOG_MS
    } catch {
      return false
    }
  }
}

export async function getUpdateStatus(opts: { check?: boolean; force?: boolean } = {}): Promise<UpdateStatus> {
  const reason = await installedOnPi()
  const progress = await readProgress()
  if (reason) {
    return { available: false, windows: IS_WINDOWS, reason, build: BUILD_ID, behind: 0, newCommits: [], ...progress }
  }

  let current: UpdateCommit | undefined
  try {
    current = parseCommit(await git(["log", "-1", LOG_FORMAT, "HEAD"]))
  } catch {
    /* detached or empty repo — leave undefined */
  }

  const check = opts.check ? await checkRemote(!!opts.force) : lastCheck
  return {
    available: true,
    windows: IS_WINDOWS,
    build: BUILD_ID,
    current,
    remote: check?.remote ?? null,
    behind: check?.behind ?? 0,
    newCommits: check?.newCommits ?? [],
    checkedAt: check ? new Date(check.at).toISOString() : undefined,
    checkError: check?.error,
    ...progress,
  }
}

/** Ask the root updater to run. Returns false if one is already in flight. */
export async function requestUpdate(): Promise<{ ok: true } | { ok: false; error: string; status?: number }> {
  const reason = await installedOnPi()
  if (reason) return { ok: false, error: reason, status: 409 }
  const progress = await readProgress()
  if (progress.phase === "requested" || progress.phase === "running") {
    return { ok: false, error: "An update is already running", status: 409 }
  }
  try {
    // Clear the previous outcome so the UI shows this run from the start.
    await fs.rm(RESULT_FILE(), { force: true })
    await fs.writeFile(REQUEST_FILE(), new Date().toISOString() + "\n")
    lastCheck = undefined
    if (IS_WINDOWS) {
      // No file watcher on Windows: start the updater task directly. It runs
      // on its own, so it survives the installer stopping this app.
      try {
        await exec("schtasks.exe", ["/Run", "/TN", WINDOWS_TASK], { timeout: 15_000, windowsHide: true })
      } catch (err) {
        await fs.rm(REQUEST_FILE(), { force: true })
        const msg = err instanceof Error ? err.message.split("\n")[0] : ""
        return { ok: false, error: `Could not start the PAX updater task. ${msg}`.trim() }
      }
    }
    return { ok: true }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Could not write the update request" }
  }
}
