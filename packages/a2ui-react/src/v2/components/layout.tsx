import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createComponentImplementation } from "@a2ui/react";
import { GridApi, PanelApi, BreadcrumbsApi, ActionBarApi, DialogApi } from "../apis";
import { arr, refBase, refId } from "./shared";

export const Grid = createComponentImplementation(GridApi, ({ props, buildChild }) => (
  <div className="ps2-grid" data-gap={props.gap ?? "md"} style={{ "--ps-grid-cols": props.columns } as CSSProperties}>
    {arr(props.children).map((c, i) => (
      <div className="ps2-grid-cell" key={refId(c) || i}>
        {buildChild(refId(c), refBase(c))}
      </div>
    ))}
  </div>
));

export const Panel = createComponentImplementation(PanelApi, ({ props, buildChild }) => {
  const [open, setOpen] = useState(true);
  const collapsible = !!props.collapsible && !!props.title;
  return (
    <section className="ps2-panel" data-tone={props.tone ?? "plain"} aria-label={props.title ?? undefined}>
      {props.title ? (
        <header className="ps2-panel-head">
          <h3>{props.title}</h3>
          {collapsible ? (
            <button
              type="button"
              className="ps2-iconbtn"
              aria-expanded={open}
              aria-label={open ? `Collapse ${props.title}` : `Expand ${props.title}`}
              onClick={() => setOpen(!open)}
            >
              <span aria-hidden="true" className="ps2-chev" data-open={open} />
            </button>
          ) : null}
        </header>
      ) : null}
      {open ? (
        <div className="ps2-panel-body">
          {arr(props.children).map((c, i) => (
            <div key={refId(c) || i}>{buildChild(refId(c), refBase(c))}</div>
          ))}
        </div>
      ) : null}
    </section>
  );
});

export const Breadcrumbs = createComponentImplementation(BreadcrumbsApi, ({ props }) => {
  const items = arr(props.items);
  return (
    <nav className="ps2-crumbs" aria-label="Breadcrumb">
      <ol>
        {items.map((it, i) => {
          const last = i === items.length - 1;
          return (
            <li key={i} aria-current={last ? "page" : undefined}>
              {!last && typeof it.action === "function" ? (
                <button type="button" onClick={() => it.action()}>
                  {it.label}
                </button>
              ) : (
                <span>{it.label}</span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
});

export const ActionBar = createComponentImplementation(ActionBarApi, ({ props }) => {
  const [menu, setMenu] = useState<string | null>(null);
  const actions = arr(props.actions);
  const render = (a: any) => (
    <span className="ps2-bar-item" key={a.id}>
      <button
        type="button"
        className="ps2-btn"
        data-variant={a.variant ?? "secondary"}
        disabled={!!a.disabled}
        aria-haspopup={a.menu ? "menu" : undefined}
        aria-expanded={a.menu ? menu === a.id : undefined}
        onClick={() => (a.menu ? setMenu(menu === a.id ? null : a.id) : a.action?.())}
      >
        {a.label}
        {a.menu ? <span aria-hidden="true" className="ps2-chev" data-open={menu === a.id} /> : null}
      </button>
      {a.menu && menu === a.id ? (
        <ul className="ps2-menu" role="menu">
          {arr(a.menu).map((m, i) => (
            <li key={i} role="none">
              <button
                role="menuitem"
                type="button"
                onClick={() => {
                  setMenu(null);
                  m.action?.();
                }}
              >
                {m.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </span>
  );
  return (
    <div className="ps2-bar" role="toolbar">
      <div className="ps2-bar-side">{actions.filter((a) => a.align !== "end").map(render)}</div>
      <div className="ps2-bar-side">{actions.filter((a) => a.align === "end").map(render)}</div>
    </div>
  );
});

export const Dialog = createComponentImplementation(DialogApi, ({ props, buildChild }) => {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal?.();
    if (!open && d.open) d.close();
  }, [open]);
  const title = props.title ?? props.label;
  const count = Number(props.count ?? 0);
  return (
    <>
      <button type="button" className="ps2-btn" data-variant="secondary" onClick={() => setOpen(true)}>
        {props.label}
        {count ? (
          <span className="ps2-count" aria-label={`${count} items`}>
            {count}
          </span>
        ) : null}
      </button>
      <dialog
        ref={ref}
        className="ps2-dialog"
        aria-label={title ?? undefined}
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === ref.current) setOpen(false);
        }}
      >
        <header>
          <h3>{title}</h3>
          <button type="button" className="ps2-iconbtn" aria-label="Close" onClick={() => setOpen(false)}>
            <span aria-hidden="true">×</span>
          </button>
        </header>
        <div className="ps2-dialog-body">
          {open ? arr(props.children).map((c, i) => <div key={refId(c) || i}>{buildChild(refId(c), refBase(c))}</div>) : null}
        </div>
      </dialog>
    </>
  );
});
