/**
 * Reference data only — no customers, companies, bookings or money.
 * Safe to run repeatedly (every write is an upsert).
 */
import { PrismaPg } from "@prisma/adapter-pg"
import { PrismaClient, type Division, type MaterialUnit } from "../backend/src/generated/prisma/client.ts"
import { PERMISSIONS, ROLES } from "../backend/src/modules/rbac/rbac.constants.ts"

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set (backend/.env)")
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) })

const currencies = [
  { code: "RWF", name: "Rwandan franc", minorUnits: 0 },
  { code: "UGX", name: "Ugandan shilling", minorUnits: 0 },
  { code: "KES", name: "Kenyan shilling", minorUnits: 2 },
  { code: "TZS", name: "Tanzanian shilling", minorUnits: 2 },
  { code: "BIF", name: "Burundian franc", minorUnits: 0 },
  { code: "CDF", name: "Congolese franc", minorUnits: 2 },
  { code: "USD", name: "US dollar", minorUnits: 2 },
]

// Rwanda is the launch market; the others are configured for expansion but inactive.
const countries = [
  { code: "RW", name: "Rwanda", currencyCode: "RWF", timeZone: "Africa/Kigali", phonePrefix: "+250", defaultLocale: "en", isActive: true },
  { code: "UG", name: "Uganda", currencyCode: "UGX", timeZone: "Africa/Kampala", phonePrefix: "+256", defaultLocale: "en", isActive: false },
  { code: "KE", name: "Kenya", currencyCode: "KES", timeZone: "Africa/Nairobi", phonePrefix: "+254", defaultLocale: "en", isActive: false },
  { code: "TZ", name: "Tanzania", currencyCode: "TZS", timeZone: "Africa/Dar_es_Salaam", phonePrefix: "+255", defaultLocale: "sw", isActive: false },
  { code: "BI", name: "Burundi", currencyCode: "BIF", timeZone: "Africa/Bujumbura", phonePrefix: "+257", defaultLocale: "fr", isActive: false },
  { code: "CD", name: "DR Congo", currencyCode: "CDF", timeZone: "Africa/Kinshasa", phonePrefix: "+243", defaultLocale: "fr", isActive: false },
]

const vehicleCategories: { key: string; name: string; description: string; minCapacityKg: number; maxCapacityKg: number; divisions: Division[] }[] = [
  { key: "SEMI_TRAILER", name: "Semi-trailer truck", description: "Tractor with trailer for long-haul and cross-border freight", minCapacityKg: 20_000, maxCapacityKg: 40_000, divisions: ["FREIGHT"] },
  { key: "HEAVY_CARGO", name: "Heavy-duty cargo truck", description: "Rigid truck for bulk commercial cargo", minCapacityKg: 8_000, maxCapacityKg: 25_000, divisions: ["FREIGHT"] },
  { key: "TIPPER", name: "Tipper / dump truck", description: "Sand, gravel, soil and other loose materials", minCapacityKg: 5_000, maxCapacityKg: 35_000, divisions: ["MATERIALS"] },
  { key: "FLATBED", name: "Flatbed truck", description: "Steel, machinery and heavy equipment", minCapacityKg: 5_000, maxCapacityKg: 30_000, divisions: ["FREIGHT", "MATERIALS"] },
  { key: "LOWBED", name: "Low-bed trailer", description: "Excavators and other heavy equipment", minCapacityKg: 20_000, maxCapacityKg: 60_000, divisions: ["MATERIALS"] },
  { key: "BOX_TRUCK", name: "Box truck", description: "Enclosed goods, furniture and house moves", minCapacityKg: 1_500, maxCapacityKg: 10_000, divisions: ["FREIGHT", "MOVING"] },
  { key: "PICKUP", name: "Pickup truck", description: "Small loads and single items", minCapacityKg: 500, maxCapacityKg: 1_500, divisions: ["MOVING"] },
  { key: "CARGO_VAN", name: "Cargo van", description: "Appliances, small moves and parcels", minCapacityKg: 600, maxCapacityKg: 2_500, divisions: ["MOVING", "FREIGHT"] },
]

const services: { key: string; division: Division; name: string; description: string }[] = [
  { key: "FREIGHT_FTL", division: "FREIGHT", name: "Full truckload", description: "A whole truck for your cargo" },
  { key: "FREIGHT_PTL", division: "FREIGHT", name: "Partial truckload", description: "Share space on a truck already heading your way" },
  { key: "FREIGHT_CROSS_BORDER", division: "FREIGHT", name: "Cross-border freight", description: "Uganda, Kenya, Tanzania, Burundi and DR Congo" },
  { key: "MATERIALS_DELIVERY", division: "MATERIALS", name: "Construction material delivery", description: "Sand, gravel, stones, murram and soil to site" },
  { key: "MATERIALS_DUMP_TRUCK", division: "MATERIALS", name: "Dump truck hire", description: "Tipper trucks by the trip or by the day" },
  { key: "MATERIALS_SOIL_REMOVAL", division: "MATERIALS", name: "Soil removal", description: "Clear excavated soil from your site" },
  { key: "MATERIALS_EXCAVATION", division: "MATERIALS", name: "Excavation", description: "Excavation with haulage" },
  { key: "MATERIALS_HEAVY_EQUIPMENT", division: "MATERIALS", name: "Heavy equipment transport", description: "Move excavators, rollers and machinery" },
  { key: "MATERIALS_PROJECT_HIRE", division: "MATERIALS", name: "Project truck hire", description: "Dedicated trucks for the length of a project" },
  { key: "MOVING_HOUSE", division: "MOVING", name: "House moving", description: "Full household relocation" },
  { key: "MOVING_OFFICE", division: "MOVING", name: "Office relocation", description: "Desks, files and equipment" },
  { key: "MOVING_FURNITURE", division: "MOVING", name: "Furniture transport", description: "Sofas, beds, wardrobes and tables" },
  { key: "MOVING_APPLIANCES", division: "MOVING", name: "Appliances", description: "Fridges, washing machines and cookers" },
  { key: "MOVING_GYM", division: "MOVING", name: "Gym equipment", description: "Treadmills, racks and machines" },
  { key: "MOVING_BULKY", division: "MOVING", name: "Other bulky items", description: "Anything large that needs a vehicle" },
]

const materials: { key: string; name: string; defaultUnit: MaterialUnit }[] = [
  { key: "SAND", name: "Sand", defaultUnit: "CUBIC_METRE" },
  { key: "GRAVEL", name: "Gravel / Concasse", defaultUnit: "CUBIC_METRE" },
  { key: "STONES", name: "Stones", defaultUnit: "CUBIC_METRE" },
  { key: "MURRAM", name: "Murram", defaultUnit: "CUBIC_METRE" },
  { key: "FILL_SOIL", name: "Fill soil", defaultUnit: "CUBIC_METRE" },
]

// Starting commission rates — business defaults to confirm before launch, editable later.
const commissionRules: { division: Division; ratePercent: string }[] = [
  { division: "FREIGHT", ratePercent: "8.00" },
  { division: "MATERIALS", ratePercent: "6.00" },
  { division: "MOVING", ratePercent: "12.00" },
]

async function main() {
  for (const c of currencies) await prisma.currency.upsert({ where: { code: c.code }, update: c, create: c })
  for (const c of countries) await prisma.country.upsert({ where: { code: c.code }, update: c, create: c })
  for (const [i, v] of vehicleCategories.entries()) {
    await prisma.vehicleCategory.upsert({ where: { key: v.key }, update: { ...v, sortOrder: i }, create: { ...v, sortOrder: i } })
  }
  for (const s of services) await prisma.service.upsert({ where: { key: s.key }, update: s, create: s })
  for (const m of materials) await prisma.material.upsert({ where: { key: m.key }, update: m, create: m })

  for (const [key, description] of Object.entries(PERMISSIONS)) {
    await prisma.permission.upsert({ where: { key }, update: { description }, create: { key, description } })
  }
  for (const [key, role] of Object.entries(ROLES)) {
    const saved = await prisma.role.upsert({ where: { key }, update: { name: role.name }, create: { key, name: role.name } })
    const perms = await prisma.permission.findMany({ where: { key: { in: role.permissions } }, select: { id: true } })
    // Make the role's permissions exactly match the code definition.
    await prisma.rolePermission.deleteMany({ where: { roleId: saved.id, permissionId: { notIn: perms.map((p) => p.id) } } })
    await prisma.rolePermission.createMany({ data: perms.map((p) => ({ roleId: saved.id, permissionId: p.id })), skipDuplicates: true })
  }

  for (const rule of commissionRules) {
    const exists = await prisma.commissionRule.findFirst({ where: { division: rule.division, countryCode: "RW", effectiveTo: null } })
    if (!exists) {
      await prisma.commissionRule.create({ data: { ...rule, countryCode: "RW", note: "Launch default — confirm before going live" } })
    }
  }
  console.log("Reference data seeded: currencies, countries, vehicle categories, services, materials, roles, permissions, commission rules.")
}

main()
  .catch((err) => {
    console.error(err)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
