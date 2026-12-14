/**
 * Identifies the build this code came from. Set once per `next build` in
 * next.config.mjs and inlined into both the server and the browser bundle, so
 * a browser tab can tell when the server has been updated underneath it.
 *
 * A tab still running an older build must not save: its code may not know the
 * newest data (an AMS model added since, a printer created on another device)
 * and its save would quietly undo them. The server refuses such saves and the
 * tab reloads into the new build.
 */
export const BUILD_ID: string = process.env.PAX_BUILD_ID || "dev"

/** Request header carrying the browser's build id on every save. */
export const BUILD_HEADER = "x-pax-build"
