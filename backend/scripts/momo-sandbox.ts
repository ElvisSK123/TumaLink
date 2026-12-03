/**
 * MTN MoMo SANDBOX setup. Needs only MTN_MOMO_SUBSCRIPTION_KEY (the Collections "Primary key" from
 * momodeveloper.mtn.com → Profile → Subscriptions). Creates a sandbox API user and API key and writes
 * them into backend/.env. Refuses to run against anything but the sandbox.
 *   npm run momo:sandbox -w @tumalink/api
 */
import { randomUUID } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"

const base = process.env.MTN_MOMO_BASE_URL || "https://sandbox.momodeveloper.mtn.com"
const key = process.env.MTN_MOMO_SUBSCRIPTION_KEY
if ((process.env.MTN_MOMO_ENVIRONMENT || "sandbox") !== "sandbox" || !base.includes("sandbox")) {
  console.error("This script only provisions the MTN sandbox. Production credentials come from MTN Rwanda.")
  process.exit(1)
}
if (!key) {
  console.error("Set MTN_MOMO_SUBSCRIPTION_KEY in backend/.env first (Collections Primary key from momodeveloper.mtn.com).")
  process.exit(1)
}

async function main() {
  const userId = randomUUID()
  const created = await fetch(`${base}/v1_0/apiuser`, {
    method: "POST",
    headers: { "X-Reference-Id": userId, "Ocp-Apim-Subscription-Key": key!, "Content-Type": "application/json" },
    body: JSON.stringify({ providerCallbackHost: "localhost" }),
  })
  if (created.status !== 201) throw new Error(`Creating the sandbox API user failed (${created.status}): ${await created.text()}`)
  const keyRes = await fetch(`${base}/v1_0/apiuser/${userId}/apikey`, { method: "POST", headers: { "Ocp-Apim-Subscription-Key": key! } })
  if (keyRes.status !== 201) throw new Error(`Creating the sandbox API key failed (${keyRes.status}): ${await keyRes.text()}`)
  const { apiKey } = (await keyRes.json()) as { apiKey: string }

  let env = readFileSync(".env", "utf8")
  const set = (name: string, value: string) => {
    env = new RegExp(`^${name}=.*$`, "m").test(env) ? env.replace(new RegExp(`^${name}=.*$`, "m"), `${name}=${value}`) : `${env.trimEnd()}\n${name}=${value}\n`
  }
  set("MTN_MOMO_API_USER", userId)
  set("MTN_MOMO_API_KEY", apiKey)
  set("MTN_MOMO_ENVIRONMENT", "sandbox")
  set("MTN_MOMO_CURRENCY", "EUR")
  writeFileSync(".env", env)
  console.log("MTN MoMo sandbox API user and key saved to backend/.env. Restart the API to use them.")
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exitCode = 1
})
