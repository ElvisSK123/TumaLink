import { CompanyProfilePage } from "@/features/company/company-profile-page"

/** Registration details, verification status and contact details of the company. */
export function TransportCompanyProfilePage() {
  return <CompanyProfilePage types={["TRANSPORT_COMPANY"]} title="Company profile" />
}
