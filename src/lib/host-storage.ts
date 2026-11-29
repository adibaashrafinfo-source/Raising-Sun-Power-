import { supabase } from "@/lib/supabase"

/**
 * Files (datasheets, photos) are stored on this site's own hosting through
 * /api/upload.php instead of Supabase storage, so the free Supabase storage
 * allowance is not used up. The endpoint checks the caller's Supabase session.
 *
 * `uploadToHost` returns null when the endpoint is not there at all (local
 * development, or the PHP file not deployed yet) so callers can fall back to
 * Supabase; any real refusal (wrong type, too big, not an admin) throws.
 */
const ENDPOINT = "/api/upload.php"

export class HostUploadError extends Error {}

async function accessToken(): Promise<string> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new HostUploadError("Your session has expired. Sign in again.")
  return token
}

async function callHost(form: FormData): Promise<{ status: number; json: Record<string, unknown> | null }> {
  const token = await accessToken()
  let response: Response
  try {
    response = await fetch(ENDPOINT, { method: "POST", body: form, headers: { Authorization: `Bearer ${token}` } })
  } catch {
    return { status: 0, json: null }
  }
  const json = await response.json().catch(() => null)
  return { status: response.status, json: json && typeof json === "object" ? (json as Record<string, unknown>) : null }
}

export async function uploadToHost(file: File, kind: "datasheet" | "image"): Promise<string | null> {
  const form = new FormData()
  form.append("kind", kind)
  form.append("file", file, file.name)
  const { status, json } = await callHost(form)
  if (json && typeof json.url === "string") return json.url
  // No JSON back = the endpoint does not exist here (404 page, SPA fallback, network error).
  if (!json) return null
  throw new HostUploadError(String(json.error ?? `Upload failed (${status}).`))
}

/** True for a file this module stored on the hosting. */
export function isHostedFile(url: string | null | undefined): boolean {
  if (!url) return false
  try {
    return new URL(url, window.location.origin).pathname.startsWith("/uploads/")
  } catch {
    return false
  }
}

/** Best effort: a failure must never block saving the product. */
export async function deleteFromHost(url: string): Promise<void> {
  const form = new FormData()
  form.append("action", "delete")
  form.append("url", url)
  await callHost(form)
}
