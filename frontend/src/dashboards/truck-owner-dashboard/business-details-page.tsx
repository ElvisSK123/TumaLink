import { CompanyProfilePage } from "@/features/company/company-profile-page"

/** The owner-operator business: verification status and contact details. */
export function TruckOwnerBusinessPage() {
  return <CompanyProfilePage types={["OWNER_OPERATOR"]} title="Business details" />
}
