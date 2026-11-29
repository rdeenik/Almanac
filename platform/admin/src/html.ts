import { tokens } from "@everpure/tokens";
import { html, raw } from "hono/html";
import type { HtmlEscapedString } from "hono/utils/html";

type Body = HtmlEscapedString | Promise<HtmlEscapedString>;

// Light pass with the pure1 theme tokens (variables only; the admin uses the system font).
const VARS = tokens.pure1.map((t) => `${t.cssVar}:${t.value}`).join(";");
const STYLE = `
:root{color-scheme:light;${VARS}}
body{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;font-size:14px;margin:0;background:var(--ep-color-bg);color:var(--ep-color-text);line-height:1.45}
a{color:var(--ep-color-accent)}
header{display:flex;flex-wrap:wrap;gap:var(--ep-space-4);align-items:center;padding:var(--ep-space-3) var(--ep-space-5);background:var(--ep-color-surface);border-bottom:1px solid var(--ep-color-border)}
header a{text-decoration:none;color:var(--ep-color-text-muted)}
header a:hover{color:var(--ep-color-accent)}
main{padding:var(--ep-space-5);max-width:1200px}
h1{font-size:var(--ep-font-size-xl);margin:0 0 var(--ep-space-4)}
h2{font-size:var(--ep-font-size-lg)}
table{border-collapse:separate;border-spacing:0;width:100%;margin:var(--ep-space-3) 0;background:var(--ep-color-surface);border:1px solid var(--ep-color-border);border-radius:var(--ep-radius-md)}
th,td{text-align:left;padding:var(--ep-space-2) var(--ep-space-3);border-bottom:1px solid var(--ep-color-border);vertical-align:top}
th{background:var(--ep-color-surface-2);color:var(--ep-color-text-muted);font-size:var(--ep-font-size-sm)}
tr:last-child td{border-bottom:0}
form.inline{display:inline}
fieldset{border:1px solid var(--ep-color-border);border-radius:var(--ep-radius-md);background:var(--ep-color-surface);margin:var(--ep-space-4) 0;padding:var(--ep-space-3) var(--ep-space-4)}
legend{font-weight:var(--ep-font-weight-bold);padding:0 var(--ep-space-1)}
label{display:block;margin:var(--ep-space-2) 0}
input[type=text],input[type=email],input[type=search],select{font:inherit;min-width:min(320px,100%);padding:var(--ep-space-1) var(--ep-space-2);border:1px solid var(--ep-color-border);border-radius:var(--ep-radius-sm);background:var(--ep-color-surface);color:var(--ep-color-text)}
button{font:inherit;padding:var(--ep-space-1) var(--ep-space-3);border:1px solid var(--ep-color-border);border-radius:var(--ep-radius-md);background:var(--ep-color-surface);color:var(--ep-color-text);cursor:pointer}
fieldset button,button[type=submit]{background:var(--ep-color-accent);border-color:var(--ep-color-accent);color:var(--ep-color-accent-contrast)}
.secret{font-family:var(--ep-font-family-mono);width:100%;padding:var(--ep-space-2);font-size:14px}
.warn{border:2px solid var(--ep-color-warning);border-radius:var(--ep-radius-md);background:var(--ep-color-placeholder-bg);padding:var(--ep-space-3);margin:var(--ep-space-3) 0}
code{font-family:var(--ep-font-family-mono);font-size:13px}
.muted{color:var(--ep-color-text-muted)}
`;

export function page(title: string, email: string | null, body: Body) {
  return html`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${title} · Almanac admin</title><style>${raw(STYLE)}</style></head><body>
<header><strong>Almanac admin</strong>
<a href="/services">Services</a><a href="/apps">Apps</a><a href="/builders">Builders</a><a href="/domains">Domains</a><a href="/credentials">Credentials</a><a href="/audit">Audit log</a>
<span class="muted" style="margin-left:auto">${email ?? ""}</span></header>
<main><h1>${title}</h1>${body}</main></body></html>`;
}

/** One-time secret display. The value is rendered once and never stored or logged. */
export function secretBlock(label: string, secret: string, storeAs: string, workerHint: string) {
  const id = `s${Math.random().toString(36).slice(2)}`;
  return html`<div class="warn"><p><strong>${label}</strong>: shown once. Copy it now; it can't be shown again.</p>
<input class="secret" id="${id}" type="text" readonly value="${secret}" onclick="this.select()">
<p><button type="button" onclick="navigator.clipboard.writeText(document.getElementById('${id}').value);this.textContent='Copied'">Copy</button></p>
<p>Store it as <code>${storeAs}</code>, for example <code>npx wrangler secret put ${storeAs}${workerHint}</code> and paste when prompted, or as a local environment variable. Never paste it into chat, code or commits.</p></div>`;
}
