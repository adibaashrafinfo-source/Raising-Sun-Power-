import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import {
  fetchPathaoStatus,
  savePathaoCredentials,
  setPathaoStore,
  testPathaoConnection,
} from "@/lib/queries/pathao"
import {
  type SendToCourierInput,
  fetchCourierOrders,
  fetchCourierSettings,
  refreshCourierStatus,
  saveCourierCredentials,
  sendOrderToCourier,
  syncAllCourierStatuses,
  testCourierConnection,
} from "@/lib/queries/courier"

export function useCourierSettings() {
  return useQuery({ queryKey: ["courier-settings"], queryFn: fetchCourierSettings })
}

/** Pathao runs from the hosting, so a missing service shows up as an error: treat that as "not set up". */
export function usePathaoStatus() {
  return useQuery({ queryKey: ["pathao-status"], queryFn: fetchPathaoStatus, retry: false, staleTime: 60_000 })
}

export function useSavePathaoCredentials() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: savePathaoCredentials,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["pathao-status"] }),
  })
}

export function useTestPathaoConnection() {
  return useMutation({ mutationFn: testPathaoConnection })
}

export function useSetPathaoStore() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: setPathaoStore,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["pathao-status"] }),
  })
}

export function useCourierOrders(status?: string) {
  return useQuery({
    queryKey: ["courier-orders", status ?? "all"],
    queryFn: () => fetchCourierOrders(status),
    placeholderData: (prev) => prev,
  })
}

export function useSaveCourierCredentials() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: saveCourierCredentials,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["courier-settings"] }),
  })
}

export function useTestCourierConnection() {
  return useMutation({ mutationFn: testCourierConnection })
}

/** Anything that changes an order's courier fields refreshes the order lists. */
function useCourierOrderMutation<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-orders"] })
      queryClient.invalidateQueries({ queryKey: ["courier-orders"] })
      queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] })
    },
  })
}

export function useSendOrderToCourier() {
  return useCourierOrderMutation((input: SendToCourierInput) => sendOrderToCourier(input))
}

export function useRefreshCourierStatus() {
  return useCourierOrderMutation((args: { orderId: string; provider?: string | null }) =>
    refreshCourierStatus(args.orderId, args.provider),
  )
}

export function useSyncAllCourierStatuses() {
  return useCourierOrderMutation(() => syncAllCourierStatuses())
}
