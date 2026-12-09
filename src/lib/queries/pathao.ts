import { supabase } from "@/lib/supabase"

/**
 * Pathao Courier runs from /api/pathao.php on this site's hosting. The Client ID, Secret and
 * merchant login are stored there and never come back to the browser; every call to Pathao is
 * made from that file. The browser only sends its Supabase session so the server knows who asks.
 */
const ENDPOINT = "/api/pathao.php"

export type PathaoStatus = {
  configured: boolean
  active: boolean
  sandbox: boolean
  store_id: number | null
  store_name: string | null
  username: string | null
}

export type PathaoStore = { store_id: number; store_name: string; store_address: string }

async function pathaoCall<T>(action: string, body: Record<string, unknown> = {}): Promise<T> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new Error("Your session has expired. Sign in again.")

  let response: Response
  try {
    response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action, ...body }),
    })
  } catch {
    throw new Error("Couldn't reach the Pathao service on your hosting. Check your internet and try again.")
  }
  const json = await response.json().catch(() => null)
  if (!json || typeof json !== "object") {
    throw new Error(
      "The Pathao service (api/pathao.php) isn't on your hosting yet. Deploy the latest build, then try again.",
    )
  }
  if ("error" in json && json.error) throw new Error(String(json.error))
  return json as T
}

export const fetchPathaoStatus = () => pathaoCall<PathaoStatus>("status")

export const savePathaoCredentials = (params: {
  clientId: string
  clientSecret: string
  username: string
  password: string
  sandbox: boolean
  active: boolean
}) =>
  pathaoCall<PathaoStatus>("save", {
    client_id: params.clientId,
    client_secret: params.clientSecret,
    username: params.username,
    password: params.password,
    sandbox: params.sandbox,
    active: params.active,
  })

/** Proves the credentials work (typed ones if given, else the saved ones) and lists the merchant's stores. */
export const testPathaoConnection = (params: {
  clientId: string
  clientSecret: string
  username: string
  password: string
  sandbox: boolean
}) =>
  pathaoCall<{ ok: boolean; stores: PathaoStore[] }>("test", {
    client_id: params.clientId,
    client_secret: params.clientSecret,
    username: params.username,
    password: params.password,
    sandbox: params.sandbox,
  })

export const setPathaoStore = (store: { store_id: number; store_name: string }) =>
  pathaoCall<PathaoStatus>("set_store", store)

export const sendOrderToPathao = (input: {
  orderId: string
  recipientName?: string
  recipientPhone?: string
  recipientAddress?: string
  codAmount?: number
  weight?: number
}) =>
  pathaoCall<{
    consignment_id: string
    tracking_code: string | null
    courier_status: string
    sent_to_courier_at: string
    delivery_fee: number | null
  }>("send", {
    order_id: input.orderId,
    recipient_name: input.recipientName,
    recipient_phone: input.recipientPhone,
    recipient_address: input.recipientAddress,
    cod_amount: input.codAmount,
    weight: input.weight,
  })

export const refreshPathaoStatus = (orderId: string) =>
  pathaoCall<{ courier_status: string; courier_status_updated_at: string }>("refresh", { order_id: orderId })

export const syncPathaoStatuses = () =>
  pathaoCall<{ checked: number; updated: number; failed: number }>("sync_all")
