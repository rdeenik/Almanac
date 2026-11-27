import { html, raw } from "hono/html";
import type { HtmlEscapedString } from "hono/utils/html";

type Body = HtmlEscapedString | Promise<HtmlEscapedString>;

const STYLE = `
:root{color-scheme:light;--bg:Canvas;--fg:CanvasText}
body{font-family:system-ui,sans-serif;margin:0;background:Canvas;color:CanvasText}
header{display:flex;gap:20px;align-items:center;padding:12px 24px;border-bottom:1px solid GrayText}
header a{text-decoration:none}
main{padding:24px;max-width:1200px}
table{border-collapse:collapse;width:100%;margin:12px 0}
th,td{text-align:left;padding:6px 8px;border-bottom:1px solid GrayText;font-size:14px;vertical-align:top}
form.inline{display:inline}
fieldset{border:1px solid GrayText;margin:16px 0;padding:12px 16px}
label{display:block;margin:6px 0}
input[type=text],input[type=email],select{min-width:320px;padding:4px}
.secret{font-family:ui-monospace,monospace;width:100%;padding:8px;font-size:14px}
.warn{border:2px solid Mark;padding:12px;margin:12px 0}
code{font-family:ui-monospace,monospace}
.muted{color:GrayText}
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
