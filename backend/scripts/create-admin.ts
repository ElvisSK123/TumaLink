/**
 * Creates (or promotes) the founder / platform administrator account.
 * Prompts in the terminal so no credentials are stored in code or shell history.
 *   npm run create-admin -w @tumalink/api
 */
import { createInterface } from "node:readline"
import { Writable } from "node:stream"
import { PrismaPg } from "@prisma/adapter-pg"
import { PrismaClient } from "../src/generated/prisma/client.ts"
import { hashPassword } from "../src/modules/auth/password.ts"

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set (backend/.env)")
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) })

let muted = false
const output = new Writable({
  write(chunk, _enc, cb) {
    if (!muted) process.stdout.write(chunk)
    cb()
  },
})
const rl = createInterface({ input: process.stdin, output, terminal: true })
const ask = (q: string, hidden = false) =>
  new Promise<string>((resolve) => {
    process.stdout.write(q)
    muted = hidden
    rl.question("", (answer) => {
      muted = false
      if (hidden) process.stdout.write("\n")
      resolve(answer.trim())
    })
  })

async function main() {
  const fullName = await ask("Full name: ")
  const email = (await ask("Email: ")).toLowerCase()
  const phone = await ask("Phone (+250…): ")
  if (fullName.length < 2 || !/^\S+@\S+\.\S+$/.test(email) || !/^\+[1-9]\d{7,14}$/.test(phone)) throw new Error("Invalid name, email or phone")

  const role = await prisma.role.findUnique({ where: { key: "PLATFORM_ADMIN" } })
  if (!role) throw new Error("Roles missing — run `npm run db:seed -w @tumalink/api` first")

  const existing = await prisma.user.findUnique({ where: { email } })
  let userId: string
  if (existing) {
    userId = existing.id
    console.log("Account exists — granting the platform administrator role.")
  } else {
    const password = await ask("Password (min 12 characters, hidden): ", true)
    const confirm = await ask("Repeat password: ", true)
    if (password.length < 12) throw new Error("Use at least 12 characters for the admin password")
    if (password !== confirm) throw new Error("Passwords don't match")
    const user = await prisma.user.create({ data: { fullName, email, phone, passwordHash: await hashPassword(password), countryCode: "RW" } })
    userId = user.id
  }
  const has = await prisma.userRole.findFirst({ where: { userId, roleId: role.id, companyId: null } })
  if (!has) await prisma.userRole.create({ data: { userId, roleId: role.id } })
  await prisma.auditLog.create({ data: { actorId: userId, action: "admin.bootstrap", entityType: "User", entityId: userId } })
  console.log(`Platform administrator ready: ${email}`)
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err)
    process.exitCode = 1
  })
  .finally(async () => {
    rl.close()
    await prisma.$disconnect()
  })
