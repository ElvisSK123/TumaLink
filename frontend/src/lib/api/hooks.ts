import { useQuery } from "@tanstack/react-query"
import type { ReferenceData } from "@/types/domain"
import { api } from "./client"

export const useReference = () =>
  useQuery({ queryKey: ["reference"], queryFn: () => api<ReferenceData>("/reference"), staleTime: 10 * 60_000 })
