import { URLS, check, done } from "./lib.mjs";

const post = async (path, body) => { const r = await fetch(`${URLS.seller}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
const comps = (r) => r.messages.flatMap((m) => m.updateComponents?.components ?? m.createSurface?.components ?? []);

const chat = await post("/bff/a2ui/sales.agent", { text: "Size 350 TB for VMware, 3 years" });
const chatTable = comps(chat.body).find((c) => c.id === "options");
const reply = comps(chat.body).find((c) => c.id === "reply");
const actions = comps(chat.body).map((c) => c.action?.event?.name).filter(Boolean);
check("chat reply has text, an option table and Create quote / Compare terms", chat.status === 200 && !!reply && !!chatTable && actions.includes("agent.createQuote") && actions.includes("agent.compareTerms"));

const flow = await post("/bff/a2ui/sales.quote", { version: "1.0", action: { name: "quote.open", surfaceId: "quote-Q-1042", sourceComponentId: "smoke", timestamp: new Date().toISOString(), context: { quoteId: "Q-1042", step: 1 } } });
const flowTable = comps(flow.body).find((c) => c.component === "OptionTable");
check("chat and quote flow use the same catalog component", chatTable.component === flowTable.component && chatTable["@catalogId"] === flowTable["@catalogId"], `${chatTable.component} @ ${chatTable["@catalogId"].replace(/^https?:\/\/[^/]+/, "")}`);

const sid = chat.body.messages.find((m) => m.createSurface).createSurface.surfaceId;
const created = await post("/bff/a2ui/sales.agent", { version: "1.0", action: { name: "agent.createQuote", surfaceId: sid, sourceComponentId: "createQuote", timestamp: new Date().toISOString(), context: { capacityTb: "350", termMonths: "36", workload: "vmware" } } });
const outcome = created.body.outcomes?.[0];
check("Create quote creates a real quote and reports quote.created", created.status === 200 && outcome?.type === "quote.created" && /^Q-\d+$/.test(outcome.quoteId), outcome?.quoteId);
check("the quote service saw the seller app as the caller", outcome?.caller?.sub === "app:portal.seller" && outcome?.caller?.persona === "seller", outcome?.caller?.sub);
const open = comps(created.body).find((c) => c.id === "openQuote");
check("Open quote is wired to portal.openQuote { quoteId, step: 2 }", open?.action?.event?.name === "portal.openQuote" && open.action.event.context.step === 2 && open.action.event.context.quoteId === outcome.quoteId);

const at2 = await post("/bff/a2ui/sales.quote", { version: "1.0", action: { name: "quote.open", surfaceId: `quote-${outcome.quoteId}`, sourceComponentId: "smoke", timestamp: new Date().toISOString(), context: { quoteId: outcome.quoteId, step: 1 } } });
const dm = at2.body.messages.find((m) => m.updateDataModel).updateDataModel.value;
check("the chat-created quote opens at step 2 with the chosen capacity and term", dm.ui.step === 1 && dm.form.capacity[0] === "350" && dm.form.term[0] === "36");
done();
