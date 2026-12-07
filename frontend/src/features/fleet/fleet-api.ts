import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api/client"
import type { Driver, Vehicle } from "@/types/domain"

export const fleetKeys = { vehicles: ["vehicles"] as const, drivers: ["drivers"] as const, dashboard: ["dashboard", "transport"] as const }

export const useVehicles = () => useQuery({ queryKey: fleetKeys.vehicles, queryFn: () => api<{ items: Vehicle[] }>("/vehicles") })
export const useCompanyDrivers = () => useQuery({ queryKey: fleetKeys.drivers, queryFn: () => api<{ items: Driver[] }>("/drivers") })

export type VehicleInput = {
  categoryId: string
  registrationNumber: string
  make: string
  model: string
  manufactureYear: number
  capacityKg: number
  insuranceProvider?: string | null
  insurancePolicyNumber?: string | null
  insuranceExpiresAt?: string | null
  transportAuthorization?: string | null
  authorizationExpiresAt?: string | null
}

function useFleetMutation<TVars, TData = unknown>(fn: (vars: TVars) => Promise<TData>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: fleetKeys.vehicles })
      void qc.invalidateQueries({ queryKey: fleetKeys.drivers })
      void qc.invalidateQueries({ queryKey: fleetKeys.dashboard })
    },
  })
}

export const useSaveVehicle = () =>
  useFleetMutation(({ id, input }: { id?: string; input: VehicleInput }) =>
    id ? api(`/vehicles/${id}`, { method: "PATCH", body: input }) : api("/vehicles", { method: "POST", body: input }),
  )
export const useSetAvailability = () =>
  useFleetMutation(({ id, availability }: { id: string; availability: "AVAILABLE" | "MAINTENANCE" | "INACTIVE" }) =>
    api(`/vehicles/${id}/availability`, { method: "PATCH", body: { availability } }),
  )
export const useAssignDriver = () =>
  useFleetMutation(({ id, driverId }: { id: string; driverId: string | null }) => api(`/vehicles/${id}/driver`, { method: "PUT", body: { driverId } }))
export interface SetupLink {
  url: string
  expiresAt: string
}
export interface NewDriverInput {
  fullName: string
  email: string
  phone: string
  licenceNumber: string
  licenceCategories: string[]
  licenceExpiresAt: string
}
export const useAddDriver = () => useFleetMutation((body: NewDriverInput) => api<{ driver: Driver; setupLink: SetupLink }>("/drivers", { method: "POST", body }))
export const useReissueSetupLink = () => useFleetMutation((driverId: string) => api<{ setupLink: SetupLink }>(`/drivers/${driverId}/setup-link`, { method: "POST" }))
export const useLinkDriver = () => useFleetMutation((email: string) => api("/drivers/link", { method: "POST", body: { email } }))
export const useUnlinkDriver = () => useFleetMutation((id: string) => api(`/drivers/${id}/link`, { method: "DELETE" }))
