// Builds the assembly manuals as a web page of their own, without the 3D view:
//   node scripts/manual-site/build.mjs [out-folder]     (default: .manual-site)
// It needs the app's packages installed; esbuild is fetched by npx.
import { execFileSync } from "node:child_process"
import { existsSync } from "node:fs"
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import tailwind from "@tailwindcss/postcss"
import postcss from "postcss"

const ESBUILD = "esbuild@0.28.2"
const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, "../..")
const out = path.resolve(root, process.argv[2] ?? ".manual-site")

// Empties the folder rather than removing it, so a server showing it can keep running.
for (const name of await readdir(out).catch(() => [])) await rm(path.join(out, name), { recursive: true, force: true })
await mkdir(path.join(out, "fonts"), { recursive: true })

// The script: React and the manuals in one file. The @/ paths come from tsconfig.json.
// npx itself, run by this Node, so the arguments reach esbuild as they are on every system.
const bin = path.dirname(process.execPath)
const npx = [path.join(bin, "node_modules/npm/bin/npx-cli.js"), path.join(bin, "../lib/node_modules/npm/bin/npx-cli.js")].find(existsSync)
if (!npx) throw new Error("npx was not found next to Node")
execFileSync(
  process.execPath,
  [npx, "--yes", ESBUILD, path.join(here, "main.tsx"), "--bundle", "--minify", "--format=esm", "--target=es2020",
    "--jsx=automatic", '--define:process.env.NODE_ENV="production"', `--outfile=${path.join(out, "app.js")}`, "--log-level=warning"],
  { cwd: root, stdio: "inherit" },
)

// The styles: Tailwind over the app's components and this page.
const cssFile = path.join(here, "site.css")
const css = await postcss([tailwind({ base: root, optimize: true })]).process(await readFile(cssFile, "utf8"), { from: cssFile })
await writeFile(path.join(out, "app.css"), css.css)

const fonts = path.join(root, "node_modules/geist/dist/fonts")
await cp(path.join(fonts, "geist-sans/Geist-Variable.woff2"), path.join(out, "fonts/Geist-Variable.woff2"))
await cp(path.join(fonts, "geist-mono/GeistMono-Variable.woff2"), path.join(out, "fonts/GeistMono-Variable.woff2"))
await cp(path.join(root, "public/manual"), path.join(out, "manual"), { recursive: true })
await cp(path.join(root, "public/icon.svg"), path.join(out, "icon.svg"))
// The STL files for the bill of materials' download.
await cp(path.join(root, "3D-print-files/STL"), path.join(out, "stl"), { recursive: true })

await writeFile(
  path.join(out, "index.html"),
  `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>PAX Assembly Manuals</title>
<meta name="description" content="Step-by-step guides for building a PAX filament carousel, and its bill of materials.">
<link rel="icon" href="icon.svg" type="image/svg+xml">
<style>
@font-face { font-family: Geist; src: url(fonts/Geist-Variable.woff2) format("woff2"); font-weight: 100 900; font-display: swap; }
@font-face { font-family: "Geist Mono"; src: url(fonts/GeistMono-Variable.woff2) format("woff2"); font-weight: 100 900; font-display: swap; }
:root { --font-geist-sans: Geist; --font-geist-mono: "Geist Mono"; }
</style>
<script>
// Light or dark like the device.
document.documentElement.classList.toggle("dark", matchMedia("(prefers-color-scheme: dark)").matches)
</script>
<link rel="stylesheet" href="app.css">
</head>
<body class="bg-background text-foreground font-sans antialiased">
<div id="root"></div>
<script type="module" src="app.js"></script>
</body>
</html>
`,
)
console.log(`Built ${path.relative(root, out) || "."}`)
