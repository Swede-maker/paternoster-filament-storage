import dgram from "node:dgram"
import os from "node:os"

/**
 * The IPv4 address other devices on the network can reach this server at.
 *
 * First choice: the address of the interface the default route leaves
 * through. A UDP socket "connected" to a public address reveals it without
 * sending anything. Without a route (a Pi running its own hotspot, no
 * internet) it falls back to the first private address of a real interface.
 */
export async function lanAddress(): Promise<string | null> {
  return (await routedAddress()) ?? interfaceAddress()
}

function routedAddress(): Promise<string | null> {
  return new Promise((resolve) => {
    const socket = dgram.createSocket("udp4")
    const done = (ip: string | null) => {
      try {
        socket.close()
      } catch {
        /* already closed */
      }
      resolve(ip)
    }
    socket.on("error", () => done(null))
    try {
      socket.connect(53, "1.1.1.1", () => {
        const ip = socket.address().address
        done(isUsable(ip) ? ip : null)
      })
    } catch {
      done(null)
    }
  })
}

// Virtual adapters (VPNs, Hyper-V/WSL, Docker, VirtualBox, VMware) are not
// where other devices on the LAN can reach the app.
const VIRTUAL = /^(vethernet|virtualbox|vmware|vmnet|docker|br-|veth|wsl|tailscale|zerotier|utun|tun|tap)/i

function interfaceAddress(): string | null {
  const candidates: string[] = []
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    if (VIRTUAL.test(name)) continue
    for (const a of addrs ?? []) {
      if (a.family === "IPv4" && !a.internal && isUsable(a.address)) candidates.push(a.address)
    }
  }
  return candidates.find(isPrivate) ?? candidates[0] ?? null
}

function isUsable(ip: string): boolean {
  return !!ip && ip !== "0.0.0.0" && !ip.startsWith("127.") && !ip.startsWith("169.254.")
}

function isPrivate(ip: string): boolean {
  return /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)
}
