import { Link } from "react-router-dom";
import { COMPONENT_SAMPLES } from "@purplestar/catalogs";
import { useApi } from "../api.js";
import { Code } from "../ui.js";

const STEPS_BUILD = [
  ["Find services", <>Browse <Link className="text-violet-700 hover:underline" to="/services">Services</Link> or let your agent search through the MCP server.</>],
  ["Resolve versions", <><Code>POST /api/v1/resolve</Code> returns exact tarball URLs, an install command and the renderer setup.</>],
  ["Call from your server", <>A small BFF gets tokens from <Code>/oauth/token</Code> with your app's credentials. Browsers never hold secrets.</>],
  ["Theme and ship", <>Style with <Link className="text-violet-700 hover:underline" to="/design">design tokens</Link>, validate with <Code>/api/v1/validate/app</Code>, then register.</>],
] as const;

const STEPS_PUBLISH = [
  ["Get your keys", <>An admin creates your service and hands out a registration key and client credentials, once.</>],
  ["Verify tokens offline", <>Check Almanac tokens against the JWKS at <Code>/.well-known/jwks.json</Code>.</>],
  ["Describe it", <>Serve <Code>/.well-known/service-manifest.json</Code> (<a className="text-violet-700 hover:underline" href="/schemas/service/v1.json">schema</a>) and example payloads.</>],
  ["Register each deploy", <>Validate the manifest and payloads, then register. Every app sees the new version on reload.</>],
] as const;

export function Home() {
  const origin = location.origin;
  const services = useApi<{ services: unknown[] }>("/api/v1/services").data?.services.length;
  const packages = useApi<{ packages: unknown[] }>("/api/v1/packages").data?.packages.length;
  const stats = [
    [services ?? "–", "services"],
    [COMPONENT_SAMPLES.length, "UI components"],
    [packages ?? "–", "packages"],
    ["4", "protocols"],
  ] as const;

  return (
    <div className="space-y-16">
      <section className="relative overflow-hidden rounded-3xl bg-slate-950 px-6 py-14 text-white shadow-xl sm:px-12 sm:py-20">
        <div className="pointer-events-none absolute -right-24 -top-24 size-96 rounded-full bg-fuchsia-500/30 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-16 size-96 rounded-full bg-indigo-500/30 blur-3xl" />
        <div className="relative max-w-3xl">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-violet-100 ring-1 ring-white/15">
            <span className="size-1.5 rounded-full bg-emerald-400" /> A2UI · API · MCP · A2A
          </span>
          <h1 className="mt-6 text-4xl font-semibold tracking-tight sm:text-6xl">
            Every service, <span className="bg-linear-to-r from-indigo-300 via-violet-300 to-fuchsia-300 bg-clip-text text-transparent">ready to build with.</span>
          </h1>
          <p className="mt-6 text-lg leading-relaxed text-slate-300">
            Almanac is where services are discovered and documented. Services own the logic, pricing and permissions. Your app owns the layout, the flow and the look. Ship once, and every app picks it up.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/services" className="btn btn-primary btn-lg">Browse services →</Link>
            <Link to="/skills" className="btn btn-lg border-white/20 bg-white/10 text-white hover:border-white/30 hover:bg-white/15">Connect your agent</Link>
          </div>
        </div>
        <dl className="relative mt-14 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {stats.map(([n, label]) => (
            <div key={label} className="rounded-2xl bg-white/5 px-5 py-4 ring-1 ring-white/10">
              <dt className="text-sm text-slate-400">{label}</dt>
              <dd className="mt-1 text-3xl font-semibold tracking-tight">{n}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        {([["Build an app", "For app builders", STEPS_BUILD, "/skills", "build-with-purplestar-services"], ["Publish a service", "For service teams", STEPS_PUBLISH, "/skills", "publish-a-purplestar-service"]] as const).map(([title, eyebrow, steps, to, skill]) => (
          <div key={title} className="card card-body">
            <p className="eyebrow">{eyebrow}</p>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">{title}</h2>
            <ol className="mt-6 space-y-5">
              {steps.map(([h, body], i) => (
                <li key={h} className="flex gap-4">
                  <span className="brand-gradient flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white">{i + 1}</span>
                  <div><p className="font-semibold text-slate-900">{h}</p><p className="mt-0.5 text-sm leading-relaxed text-slate-600">{body}</p></div>
                </li>
              ))}
            </ol>
            <p className="mt-6 text-sm text-slate-500">The <Link to={to} className="font-medium text-violet-700 hover:underline">{skill}</Link> skill walks a coding agent through all of it.</p>
          </div>
        ))}
      </section>

      <section className="card overflow-hidden">
        <div className="grid lg:grid-cols-5">
          <div className="card-body min-w-0 lg:col-span-2">
            <p className="eyebrow">Agent-ready</p>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">Plug Almanac into your coding agent</h2>
            <p className="mt-3 text-slate-600">One MCP server for discovery, version resolution, validation and sandbox credentials. Every connection signs in as an Almanac builder: your MCP client opens a browser sign-in. Agents without a browser can use a builder key instead.</p>
          </div>
          <div className="min-w-0 bg-slate-950 p-6 lg:col-span-3">
            <pre className="codeblock p-0! shadow-none"><span className="text-slate-500"># Claude Code: then /mcp, Authenticate</span>{"\n"}claude mcp add --transport http almanac {origin}/mcp{"\n\n"}<span className="text-slate-500"># No browser: a builder key instead</span>{"\n"}claude mcp add --transport http almanac {origin}/mcp \{"\n"}  --header <span className="text-emerald-300">"Authorization: Bearer $ALMANAC_BUILDER_KEY"</span></pre>
          </div>
        </div>
      </section>

      <p className="text-center text-sm text-slate-400">Prototype: all data is illustrative. Almanac is for signed-in builders: these pages, the MCP server, the REST API and every download need a sign-in or a credential, and each use is written to the audit log.</p>
    </div>
  );
}
