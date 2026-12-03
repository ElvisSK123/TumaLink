# Dashboards

One folder per role experience. Each folder has its own `routes.tsx` (URL, menu, access rule), its page files and a README.

| Folder | Who | URL |
|---|---|---|
| [`customer-dashboard/`](customer-dashboard) | Customers | `/customer` |
| [`transport-company-dashboard/`](transport-company-dashboard) | Transport companies | `/company` |
| [`truck-owner-dashboard/`](truck-owner-dashboard) | Truck owners | `/owner` |
| [`driver-app/`](driver-app) | Drivers | `/driver` |
| [`material-supplier-dashboard/`](material-supplier-dashboard) | Construction material suppliers | `/supplier` |
| [`admin-founder-dashboard/`](admin-founder-dashboard) | Founder and administrators | `/admin` |

After sign-in, people go straight to their own dashboard. Someone with two roles (e.g. a truck owner who also drives) can switch from the account menu.
