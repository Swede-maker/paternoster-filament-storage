import "server-only"
import { readFileSync } from "node:fs"

/** The command that installs ffmpeg on the computer PAX runs on. */
export function ffmpegInstallCommand(): string {
  if (process.platform === "win32") return "winget install --id Gyan.FFmpeg -e"
  let ids: string[] = []
  try {
    ids = [...readFileSync("/etc/os-release", "utf8").matchAll(/^ID(?:_LIKE)?="?([^"\n]*)"?$/gm)].flatMap((m) => m[1].split(" "))
  } catch {
    // No os-release: fall through to the Debian command.
  }
  const is = (...names: string[]) => ids.some((id) => names.some((n) => id === n || id.startsWith(`${n}-`)))
  if (is("arch", "archarm", "manjaro")) return "sudo pacman -S ffmpeg"
  if (is("fedora")) return "sudo dnf install -y ffmpeg-free"
  if (is("suse", "opensuse")) return "sudo zypper install -y ffmpeg"
  return "sudo apt install -y ffmpeg"
}
