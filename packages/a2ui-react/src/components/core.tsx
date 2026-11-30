import { z } from "zod";
import { createComponentImplementation } from "@a2ui/react";
import { CommonSchemas } from "@a2ui/web_core/v1_0";
import { parseLiteMarkdown } from "../format.js";

const Weight = z.number().optional();
const JUSTIFY = z.enum(["start", "center", "end", "spaceBetween", "spaceAround", "spaceEvenly", "stretch"]).optional();
const ALIGN = z.enum(["start", "center", "end", "stretch"]).optional();
const flex = (w?: number) => (w ? { flexGrow: w, flexBasis: 0 } : undefined);
const cls = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(" ");

type Child = string | { id: string; basePath: string };
type BuildChild = (id: string, basePath?: string) => React.ReactNode;
const renderChildren = (children: Child[] | undefined, buildChild: BuildChild) =>
  (children ?? []).map((c, i) => (typeof c === "string" ? <span className="ps-slot" key={c + i}>{buildChild(c)}</span> : <span className="ps-slot" key={c.id + c.basePath}>{buildChild(c.id, c.basePath)}</span>));

export const TextApi = { name: "Text", schema: z.object({ text: CommonSchemas.DynamicString, variant: z.enum(["caption", "body"]).optional(), weight: Weight }) };
export const Text = createComponentImplementation(TextApi, ({ props }) => {
  const md = parseLiteMarkdown(String(props.text ?? ""));
  const inner = md.parts.map((p, i) => (p.bold ? <strong key={i}>{p.text}</strong> : <span key={i}>{p.text}</span>));
  const Tag = md.level ? (`h${md.level + 1}` as "h2" | "h3" | "h4") : "p";
  return <Tag className={cls("ps-text", md.level > 0 && `ps-text-h${md.level}`, props.variant === "caption" && "ps-text-caption")} style={flex(props.weight)}>{inner}</Tag>;
});

const layoutSchema = z.object({ children: CommonSchemas.ChildList, justify: JUSTIFY, align: ALIGN, weight: Weight });
export const RowApi = { name: "Row", schema: layoutSchema };
export const Row = createComponentImplementation(RowApi, ({ props, buildChild }) => (
  <div className={cls("ps-row", props.justify && `ps-justify-${props.justify}`, props.align && `ps-align-${props.align}`)} style={flex(props.weight)}>
    {renderChildren(props.children as Child[], buildChild)}
  </div>
));
export const ColumnApi = { name: "Column", schema: layoutSchema };
export const Column = createComponentImplementation(ColumnApi, ({ props, buildChild }) => (
  <div className={cls("ps-column", props.justify && `ps-justify-${props.justify}`, props.align && `ps-align-${props.align}`)} style={flex(props.weight)}>
    {renderChildren(props.children as Child[], buildChild)}
  </div>
));
export const ListApi = { name: "List", schema: z.object({ children: CommonSchemas.ChildList, direction: z.enum(["vertical", "horizontal"]).optional(), align: ALIGN, weight: Weight }) };
export const List = createComponentImplementation(ListApi, ({ props, buildChild }) => (
  <div className={cls("ps-list", props.direction === "horizontal" ? "ps-row" : "ps-column")} role="list" style={flex(props.weight)}>
    {renderChildren(props.children as Child[], buildChild)}
  </div>
));
export const CardApi = { name: "Card", schema: z.object({ child: CommonSchemas.ComponentId, weight: Weight }) };
export const Card = createComponentImplementation(CardApi, ({ props, buildChild }) => (
  <section className="ps-card" style={flex(props.weight)}>{buildChild(props.child)}</section>
));
export const DividerApi = { name: "Divider", schema: z.object({ axis: z.enum(["horizontal", "vertical"]).optional(), weight: Weight }) };
export const Divider = createComponentImplementation(DividerApi, ({ props }) => <hr className={cls("ps-divider", props.axis === "vertical" && "ps-divider-v")} />);

export const ButtonApi = {
  name: "Button",
  schema: z.object({ child: CommonSchemas.ComponentId, variant: z.enum(["default", "primary", "borderless"]).optional(), action: CommonSchemas.Action, "@checks": CommonSchemas.Checkable.shape["@checks"], weight: Weight }),
};
export const Button = createComponentImplementation(ButtonApi, ({ props, buildChild }) => (
  <button type="button" className={cls("ps-button", `ps-button-${props.variant ?? "default"}`)} disabled={props.isValid === false} onClick={() => void props.action?.()} style={flex(props.weight)}>
    {buildChild(props.child)}
  </button>
));

export const TextFieldApi = {
  name: "TextField",
  schema: z.object({ label: CommonSchemas.DynamicString, value: CommonSchemas.DynamicString, placeholder: CommonSchemas.DynamicString.optional(), variant: z.enum(["longText", "number", "shortText", "obscured"]).optional(), "@checks": CommonSchemas.Checkable.shape["@checks"], weight: Weight }),
};
export const TextField = createComponentImplementation(TextFieldApi, ({ props, accessibilityRef }) => (
  <label className="ps-field" style={flex(props.weight)}>
    <span className="ps-field-label">{props.label}</span>
    {props.variant === "longText" ? (
      <textarea ref={accessibilityRef} className="ps-input" value={props.value ?? ""} placeholder={props.placeholder ?? undefined} onChange={(e) => props.setValue(e.target.value)} />
    ) : (
      <input ref={accessibilityRef} className="ps-input" type={props.variant === "number" ? "number" : props.variant === "obscured" ? "password" : "text"} value={props.value ?? ""} placeholder={props.placeholder ?? undefined} onChange={(e) => props.setValue(e.target.value)} />
    )}
    {props.validationErrors?.length ? <span className="ps-field-error">{props.validationErrors.join(" ")}</span> : null}
  </label>
));

export const CheckBoxApi = { name: "CheckBox", schema: z.object({ label: CommonSchemas.DynamicString, value: CommonSchemas.DynamicBoolean, "@checks": CommonSchemas.Checkable.shape["@checks"], weight: Weight }) };
export const CheckBox = createComponentImplementation(CheckBoxApi, ({ props, accessibilityRef }) => (
  <label className="ps-checkbox" style={flex(props.weight)}>
    <input ref={accessibilityRef} type="checkbox" checked={!!props.value} onChange={(e) => props.setValue(e.target.checked)} />
    <span>{props.label}</span>
  </label>
));

export const CORE_COMPONENTS = [Text, Row, Column, List, Card, Divider, Button, TextField, CheckBox];
