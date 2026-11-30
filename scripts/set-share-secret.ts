// Generate the proposal capability-link secret and store it as PROPOSAL_SHARE_SECRET on every Worker that signs or
// verifies the links (sales.proposal signs, proposal-portal verifies). Piped straight into `wrangler secret put`,
// never printed or written to disk. Running it again rotates the secret: existing links stop working.
//
//   npx tsx scripts/set-share-secret.ts services/proposal-service/wrangler.jsonc portals/proposal-portal/wrangler.jsonc
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { randomBytes } from "node:crypto";

const configs = process.argv.slice(2);
if (configs.length < 2 || configs.some((c: string) => !existsSync(c))) { console.error("Usage: npx tsx scripts/set-share-secret.ts <signer wrangler config> <verifier wrangler config>"); process.exit(1); }
const secret = randomBytes(32).toString("base64url");
for (const c of configs) execFileSync("npx", ["wrangler", "secret", "put", "PROPOSAL_SHARE_SECRET", "--config", c], { input: secret, stdio: ["pipe", "ignore", "inherit"] });
console.log(`PROPOSAL_SHARE_SECRET set on ${configs.length} Workers (value not shown). Links signed with an older secret no longer open.`);
