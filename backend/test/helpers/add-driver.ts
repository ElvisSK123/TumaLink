import request from "supertest"
import type { Express } from "express"

/**
 * Drivers don't sign up themselves: the company adds them, then the driver opens the set-password link.
 * Returns the driver's session like a registration would.
 */
export async function addDriver(app: Express, companyToken: string, input: { fullName: string; email: string; phone: string; licenceNumber: string }) {
  const added = await request(app)
    .post("/api/v1/drivers")
    .set("Authorization", `Bearer ${companyToken}`)
    .send({ ...input, licenceCategories: ["C"], licenceExpiresAt: new Date(Date.now() + 800 * 86_400_000).toISOString() })
  if (added.status !== 201) throw new Error(`Adding driver failed: ${added.status} ${JSON.stringify(added.body)}`)
  const token = new URL(added.body.setupLink.url).hash.replace("#token=", "")
  const session = await request(app).post("/api/v1/auth/password-setup").send({ token, password: "strongpass123" })
  if (session.status !== 200) throw new Error(`Setting the driver's password failed: ${session.status} ${JSON.stringify(session.body)}`)
  return { accessToken: session.body.accessToken as string, user: session.body.user as { id: string; driver: { id: string } }, driverId: added.body.driver.id as string }
}
