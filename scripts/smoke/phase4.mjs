import { execSync } from "node:child_process";
import { URLS, root, check, done } from "./lib.mjs";

const open = async (portal, step) => (await fetch(`${portal}/bff/a2ui/sales.quote`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ version: "1.0", action: { name: "quote.open", surfaceId: "quote-Q-1042", sourceComponentId: "smoke", timestamp: new Date().toISOString(), context: { quoteId: "Q-1042", step } } }) })).json();
const dm = (r) => r.messages.find((m) => m.updateDataModel).updateDataModel.value;

await fetch(`${URLS.seller}/bff/reset`, { method: "POST" });
const [p, s] = [dm(await open(URLS.partner, 1)), dm(await open(URLS.seller, 1))];
check("same quote ID in both portals", p.quote.id === "Q-1042" && s.quote.id === "Q-1042");
check("same quantities", JSON.stringify(p.optionRows.map((r) => r.capacityTb)) === JSON.stringify(s.optionRows.map((r) => r.capacityTb)) && JSON.stringify(p.form) === JSON.stringify(s.form), p.optionRows.map((r) => r.capacityTb).join(","));
check("same prices (partner price = seller net)", JSON.stringify(p.optionRows.map((r) => r.partnerTotal)) === JSON.stringify(s.optionRows.map((r) => r.netTotal)), s.optionRows.map((r) => r.netTotal).join(","));
check("margin and discount only in the seller payload", s.optionRows.every((r) => "marginPct" in r && "discountPct" in r) && p.optionRows.every((r) => !("marginPct" in r) && !("discountPct" in r)));
const [ps, ss] = [await (await fetch(`${URLS.partner}/bff/session`)).json(), await (await fetch(`${URLS.seller}/bff/session`)).json()];
check("personas come from each portal's own token", ps.persona === "partner" && ss.persona === "seller");
const grep = execSync(`grep -rniE "\\b(margin|discount)\\b|ratePerTb|LIST_RATE|NET_FACTOR|price\\(" portals --include=*.ts --include=*.tsx --exclude-dir=node_modules --exclude-dir=dist || true`, { cwd: root }).toString().trim();
check("no portal source contains pricing logic or the words margin/discount", grep === "", grep.split("\n")[0]);
const diff = execSync("diff -rq portals/partner-portal/src portals/seller-portal/src || true", { cwd: root }).toString().trim().split("\n").filter(Boolean);
check("partner and seller differ only in their config file (theme, copy, density)", diff.length === 1 && diff[0].includes("main.tsx"), diff.join("; "));
done();
