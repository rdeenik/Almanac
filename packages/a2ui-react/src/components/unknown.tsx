import { z } from "zod";
import { createComponentImplementation } from "@a2ui/react";

/** Internal, renderer-only catalog. Never appears on the wire. */
export const INTERNAL_CATALOG_ID = "urn:purplestar:a2ui-react:internal";

export const UnknownComponentApi = { name: "UnknownComponent", schema: z.object({ originalType: z.string(), originalCatalog: z.string().optional() }) };
/** Shown instead of a component this renderer version doesn't implement. Never crashes the surface. */
export const UnknownComponent = createComponentImplementation(UnknownComponentApi, ({ props }) => (
  <div className="ps-unknown" role="note" data-original-type={props.originalType}>
    <strong>Needs a newer catalog</strong>
    <span>
      This app can't show <code>{props.originalType}</code> yet
      {props.originalCatalog ? <> from <code>{shortCatalog(props.originalCatalog)}</code></> : null}. Upgrade @purplestar/a2ui-react.
    </span>
  </div>
));

function shortCatalog(id: string) {
  const m = /\/a2ui\/catalogs\/([^/]+)\/(v\d+)\//.exec(id);
  return m ? `${m[1]}/${m[2]}` : id;
}
