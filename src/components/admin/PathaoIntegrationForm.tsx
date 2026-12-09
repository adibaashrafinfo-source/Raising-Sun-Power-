import { useState } from "react"
import { CheckCircle2, KeyRound, Loader2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import {
  usePathaoStatus,
  useSavePathaoCredentials,
  useSetPathaoStore,
  useTestPathaoConnection,
} from "@/hooks/use-courier"
import type { PathaoStore } from "@/lib/queries/pathao"
import { getErrorMessage } from "@/lib/utils"

/**
 * Pathao Courier keys. Like the Steadfast ones they are write-only: once saved they live on the
 * server and the boxes stay empty — a blank box means "keep what is saved".
 */
export function PathaoIntegrationForm() {
  const { data: status, isLoading, error } = usePathaoStatus()
  const save = useSavePathaoCredentials()
  const test = useTestPathaoConnection()
  const setStore = useSetPathaoStore()

  const [clientId, setClientId] = useState("")
  const [clientSecret, setClientSecret] = useState("")
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [sandbox, setSandbox] = useState<boolean | null>(null)
  const [stores, setStores] = useState<PathaoStore[]>([])

  if (isLoading) return <Skeleton className="h-48 w-full rounded-2xl" />

  const configured = status?.configured ?? false
  const isSandbox = sandbox ?? status?.sandbox ?? false
  const isActive = status?.active ?? true
  const typed = { clientId, clientSecret, username, password, sandbox: isSandbox }

  const handleSave = async (nextActive = isActive) => {
    try {
      await save.mutateAsync({ ...typed, active: nextActive })
      setClientId("")
      setClientSecret("")
      setUsername("")
      setPassword("")
      toast.success("Pathao settings saved")
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't save the Pathao settings"))
    }
  }

  const handleTest = async () => {
    if (!configured && !(clientId && clientSecret && username && password)) {
      toast.error("Enter the Client ID, Client Secret, username and password first.")
      return
    }
    try {
      const result = await test.mutateAsync(typed)
      setStores(result.stores)
      toast.success(
        result.stores.length
          ? `Connected to Pathao — ${result.stores.length} store${result.stores.length === 1 ? "" : "s"} found`
          : "Connected, but this Pathao account has no store yet. Create one in the Pathao merchant panel.",
      )
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't reach Pathao with these details"))
    }
  }

  const handleStore = async (storeId: string) => {
    const store = stores.find((s) => String(s.store_id) === storeId)
    if (!store) return
    try {
      await setStore.mutateAsync({ store_id: store.store_id, store_name: store.store_name })
      toast.success(`Store set: ${store.store_name}`)
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't save the store"))
    }
  }

  return (
    <div className="flex flex-col gap-3.5">
      {error && (
        <p className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-500">
          {getErrorMessage(error, "The Pathao service isn't available.")}
        </p>
      )}

      <p className="text-xs text-muted">
        Get these from your Pathao merchant account (Developer API): <b>Client ID</b> and <b>Client Secret</b>, plus
        the email and password you log in to the merchant panel with.
      </p>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div>
          <Label className="mb-1.5 block">Client ID (API key)</Label>
          <Input
            type="password"
            autoComplete="off"
            placeholder={configured ? "•••••••• (saved)" : "Paste your Client ID"}
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
          />
        </div>
        <div>
          <Label className="mb-1.5 block">Client Secret</Label>
          <Input
            type="password"
            autoComplete="off"
            placeholder={configured ? "•••••••• (saved)" : "Paste your Client Secret"}
            value={clientSecret}
            onChange={(e) => setClientSecret(e.target.value)}
          />
        </div>
        <div>
          <Label className="mb-1.5 block">Merchant email (username)</Label>
          <Input
            autoComplete="off"
            placeholder={configured ? (status?.username ?? "saved") : "name@example.com"}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </div>
        <div>
          <Label className="mb-1.5 block">Merchant password</Label>
          <Input
            type="password"
            autoComplete="new-password"
            placeholder={configured ? "•••••••• (saved)" : "Your Pathao password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
      </div>

      <label className="flex items-center gap-2 text-sm font-semibold text-text">
        <input
          type="checkbox"
          checked={isSandbox}
          onChange={(e) => setSandbox(e.target.checked)}
          className="size-4 accent-[var(--blue)]"
        />
        Sandbox (test mode — no real parcels are booked)
      </label>

      {configured && (
        <p className="flex items-center gap-1.5 text-xs font-semibold text-green-600">
          <CheckCircle2 className="size-3.5" />
          Saved. Leave the boxes empty to keep them, or type new ones to replace them.
        </p>
      )}

      <div className="flex flex-wrap gap-2.5">
        <Button type="button" variant="outline" onClick={handleTest} disabled={test.isPending}>
          {test.isPending ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
          {test.isPending ? "Testing…" : "Test Connection"}
        </Button>
        <Button type="button" onClick={() => handleSave()} disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save Pathao Keys"}
        </Button>
      </div>

      {configured && (
        <div>
          <Label className="mb-1.5 block">Pickup store</Label>
          <select
            value={status?.store_id ? String(status.store_id) : ""}
            onChange={(e) => void handleStore(e.target.value)}
            disabled={stores.length === 0 && !status?.store_id}
            className="h-11 w-full rounded-[var(--radius-sm)] border border-border bg-surface-2 px-3.5 text-base text-text outline-none sm:text-sm"
          >
            {!status?.store_id && <option value="">Press “Test Connection” to load your stores…</option>}
            {status?.store_id && !stores.some((s) => s.store_id === status.store_id) && (
              <option value={String(status.store_id)}>{status.store_name || `Store ${status.store_id}`}</option>
            )}
            {stores.map((s) => (
              <option key={s.store_id} value={String(s.store_id)}>
                {s.store_name}
                {s.store_address ? ` — ${s.store_address}` : ""}
              </option>
            ))}
          </select>
          <p className="mt-1.5 text-xs text-muted">
            Pathao picks parcels up from this store. {status?.store_id ? "" : "Orders can't be sent until you choose one."}
          </p>
        </div>
      )}

      {configured && (
        <label className="flex items-center gap-2 text-sm font-semibold text-text">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => handleSave(e.target.checked)}
            className="size-4 accent-[var(--blue)]"
          />
          Integration is switched on
        </label>
      )}
    </div>
  )
}
