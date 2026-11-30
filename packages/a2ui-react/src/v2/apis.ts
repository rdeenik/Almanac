import { z } from "zod";
import { CommonSchemas, spec } from "@a2ui/web_core/v1_0";
import { SliderApi as CoreSliderApi, CheckBoxApi as CoreCheckBoxApi } from "@a2ui/web_core/catalogs/basic/v1";

/**
 * Component APIs (schemas) for the PurpleStar sales catalog. The catalog JSON in
 * packages/catalogs must match these; the parity test enforces it.
 *
 * Sales 1.2 adds optional props to ChoicePicker, OptionTable and PriceSummary.
 * The 1.0/1.1 shapes stay as they were (the *Api exports below), and the 1.2
 * shapes are separate (*V12Api) so each frozen version keeps parity.
 */

export const StepperApi = {
  name: "Stepper",
  schema: z
    .object({
      steps: z
        .array(
          z.object({
            id: z.string().describe("Stable step id."),
            label: z.string().describe("Short step label."),
            description: z.string().optional().describe("Optional one-line hint under the label."),
          }),
        )
        .describe("Ordered steps of the flow."),
      current: CommonSchemas.DynamicNumber.describe("Zero-based index of the active step."),
      action: CommonSchemas.Action.optional().describe(
        "Dispatched when the user selects a completed step. The context should carry the step.",
      ),
    })
    .describe("Shows progress through a multi-step flow."),
  allowedChildren: [] as string[],
};

export const SalesChoicePickerApi = {
  name: "ChoicePicker",
  schema: z
    .object({
      label: CommonSchemas.DynamicString.optional().describe("Label for the group of options."),
      mode: z
        .enum(["single", "multiple"])
        .default("single")
        .describe("single selects one option; multiple allows several."),
      options: z
        .array(
          z.object({
            value: z.string().describe("Stable value of the option."),
            label: z.string().describe("Option title."),
            description: z.string().optional().describe("Supporting text under the title."),
            badge: z.string().optional().describe("Short tag such as Recommended."),
            disabled: z.boolean().optional(),
          }),
        )
        .describe("Options shown as selectable cards."),
      value: CommonSchemas.DynamicStringList.describe(
        "Selected values. Bind to a string array in the data model.",
      ),
      action: CommonSchemas.Action.optional().describe("Dispatched after the selection changes."),
    })
    .describe("Card-style picker for single or multiple choices with descriptions and badges."),
  allowedChildren: [] as string[],
};

export const OptionTableApi = {
  name: "OptionTable",
  schema: z
    .object({
      columns: z
        .array(
          z.object({
            key: z.string().describe("Row field to show."),
            label: z.string().describe("Column header."),
            align: z.enum(["start", "end"]).optional(),
            format: z.enum(["text", "currency", "number"]).optional(),
          }),
        )
        .describe("Columns in display order."),
      rows: CommonSchemas.DynamicValue.describe(
        "Array of row objects. Each row needs the rowKey field. Usually bound to the data model.",
      ),
      rowKey: z.string().default("id").describe("Field that uniquely identifies a row."),
      selected: CommonSchemas.DynamicString.optional().describe(
        "Key of the selected row. Bind to the data model to make the table selectable.",
      ),
      currency: z.string().optional().describe("ISO currency for currency columns. Defaults to USD."),
      action: CommonSchemas.Action.optional().describe("Dispatched after a row is selected."),
    })
    .describe("Comparison table of options with an optional single selection."),
  allowedChildren: [] as string[],
};

export const PriceSummaryApi = {
  name: "PriceSummary",
  schema: z
    .object({
      title: CommonSchemas.DynamicString.optional().describe("Heading, e.g. Quote summary."),
      currency: z.string().default("USD").describe("ISO 4217 currency code."),
      lines: CommonSchemas.DynamicValue.describe(
        "Array of { label, amount, kind? } where kind is charge, discount or tax.",
      ),
      total: CommonSchemas.DynamicNumber.describe("Total amount, computed by the service."),
      period: z.string().optional().describe("Billing period suffix such as /month."),
      note: CommonSchemas.DynamicString.optional().describe("Small print under the total."),
      child: CommonSchemas.ComponentId.optional().describe("Optional footer child, usually a Button."),
    })
    .describe("Read-only price breakdown and total. Never computes prices itself."),
  allowedChildren: ["Button", "Row"],
};

export const StatRowApi = {
  name: "StatRow",
  schema: z
    .object({
      stats: CommonSchemas.DynamicValue.describe(
        "Array of { label, value, delta?, trend? } where trend is up, down or flat.",
      ),
    })
    .describe("Row of key figures with optional trend deltas."),
  allowedChildren: [] as string[],
};


// ---------------------------------------------------------------------------
// Sales 1.2: compatible additions to existing components (all optional).
// ---------------------------------------------------------------------------

const salesChoicePickerFields = SalesChoicePickerApi.schema.shape;
export const SalesChoicePickerV12Api = {
  name: "ChoicePicker",
  schema: z
    .object({
      ...salesChoicePickerFields,
      display: z
        .enum(["cards", "chips", "select"])
        .default("cards")
        .describe("cards shows option cards with descriptions; chips shows compact toggles; select shows a dropdown (single mode only)."),
      disabled: CommonSchemas.DynamicBoolean.optional().describe("Disables every option, e.g. while the quote is locked."),
    })
    .describe("Picker for single or multiple choices, shown as cards, chips or a dropdown."),
  allowedChildren: [] as string[],
};

export const OptionTableV12Api = {
  name: "OptionTable",
  schema: z
    .object({
      ...OptionTableApi.schema.shape,
      rows: CommonSchemas.DynamicValue.describe(
        "Array of row objects. Each row needs the rowKey field. Rows of the form { id, cells: { [columnKey]: value } } are also accepted.",
      ),
      selectable: z
        .boolean()
        .optional()
        .describe("Show a radio column and allow selection. Defaults to true when selected is bound to the data model."),
    })
    .describe("Comparison table of options with an optional single selection."),
  allowedChildren: [] as string[],
};

export const PriceSummaryV12Api = {
  name: "PriceSummary",
  schema: z
    .object({
      ...PriceSummaryApi.schema.shape,
      lines: CommonSchemas.DynamicValue.describe(
        "Array of { label, amount, kind? } where kind is charge, discount or tax. A line may give a preformatted value string instead of amount, and tone normal, muted or strong.",
      ),
      emphasis: z.enum(["last", "none"]).optional().describe("last renders the final line in bold, e.g. a subtotal."),
    })
    .describe("Read-only price breakdown and total. Never computes prices itself."),
  allowedChildren: ["Button", "Row"],
};

// Sales 1.2 replaces the core Slider and CheckBox with a strict superset of
// their props, the same way ChoicePicker already replaces the core one.
export const SalesSliderApi = {
  name: "Slider",
  schema: spec(
    CoreSliderApi.schema
      .extend({
        step: z.number().positive().optional().describe("Increment between values. Takes precedence over steps."),
        unit: z.string().optional().describe("Unit shown after the value, e.g. TB."),
        showInput: z.boolean().optional().describe("Show a number input next to the slider for exact values."),
        disabled: CommonSchemas.DynamicBoolean.optional().describe("Disables the slider."),
        action: CommonSchemas.Action.optional().describe("Dispatched when the user finishes changing the value."),
      })
      .describe("Selects a number in a range, with an optional unit and number input."),
    { mixins: ["Checkable"], required: ["value", "max"] },
  ),
  allowedChildren: [] as string[],
};

export const SalesCheckBoxApi = {
  name: "CheckBox",
  schema: spec(
    CoreCheckBoxApi.schema
      .extend({
        disabled: CommonSchemas.DynamicBoolean.optional().describe("Disables the checkbox."),
        action: CommonSchemas.Action.optional().describe("Dispatched after the value changes."),
      })
      .describe("A checkbox bound to a boolean, with an optional action."),
    { mixins: ["Checkable"] },
  ),
  allowedChildren: [] as string[],
};

// ---------------------------------------------------------------------------
// Sales 1.2: new components. Generic and token-styled; services own content.
// ---------------------------------------------------------------------------

const labelValue = "Array of { label, value }.";

export const GridApi = {
  name: "Grid",
  schema: z
    .object({
      columns: z.string().describe('CSS grid-template-columns value, e.g. "1fr 1fr" or "260px 1fr". Collapses to one column on narrow screens.'),
      gap: z.enum(["sm", "md", "lg"]).optional().describe("Gap between cells. Defaults to md."),
      children: CommonSchemas.ChildList.describe("Cells in order."),
    })
    .describe("Two-dimensional layout with explicit column widths."),
};

export const PanelApi = {
  name: "Panel",
  schema: z
    .object({
      title: CommonSchemas.DynamicString.optional().describe("Section heading."),
      collapsible: z.boolean().optional().describe("Show a toggle that collapses the body. Requires a title."),
      tone: z.enum(["plain", "muted"]).optional().describe("plain uses the surface color; muted the alternate surface."),
      children: CommonSchemas.ChildList.describe("Body content."),
    })
    .describe("Titled section that groups related content, optionally collapsible."),
};

export const BreadcrumbsApi = {
  name: "Breadcrumbs",
  schema: z
    .object({
      items: z
        .array(
          z.object({
            label: CommonSchemas.DynamicString.describe("Crumb text."),
            action: CommonSchemas.Action.optional().describe("Dispatched when the crumb is selected. Ignored on the last crumb."),
          }),
        )
        .describe("Trail from the top level to the current page. The last item is the current page."),
    })
    .describe("Breadcrumb trail showing where the user is."),
  allowedChildren: [] as string[],
};

const actionItem = z.object({
  label: CommonSchemas.DynamicString.describe("Menu item text."),
  action: CommonSchemas.Action.optional(),
});

export const ActionBarApi = {
  name: "ActionBar",
  schema: z
    .object({
      actions: z
        .array(
          z.object({
            id: z.string().describe("Stable id of the button."),
            label: CommonSchemas.DynamicString.describe("Button text."),
            variant: z.enum(["primary", "secondary", "ghost"]).optional().describe("Defaults to secondary."),
            align: z.enum(["start", "end"]).optional().describe("Side of the bar. Defaults to start."),
            disabled: CommonSchemas.DynamicBoolean.optional(),
            action: CommonSchemas.Action.optional().describe("Dispatched on click. Ignored when menu is set."),
            menu: z.array(actionItem).optional().describe("Turns the button into a menu of actions."),
          }),
        )
        .describe("Buttons in order. start buttons sit left, end buttons right."),
    })
    .describe("Bottom bar of flow actions such as Back, Save and Next."),
  allowedChildren: [] as string[],
};

export const BadgeApi = {
  name: "Badge",
  schema: z
    .object({
      label: CommonSchemas.DynamicString.describe("Badge text."),
      tone: z.enum(["neutral", "warning", "info", "positive", "danger"]).optional().describe("Status color. Defaults to neutral."),
      action: CommonSchemas.Action.optional().describe("Makes the badge a button."),
    })
    .describe("Short status label."),
  allowedChildren: [] as string[],
};

export const StatGridApi = {
  name: "StatGrid",
  schema: z
    .object({
      items: CommonSchemas.DynamicValue.describe("Array of { label, value, tag?, note? }."),
      columns: z.number().int().min(1).max(8).optional().describe("Fixed number of columns. Defaults to as many as fit."),
    })
    .describe("Grid of labelled values such as quote terms or specifications."),
  allowedChildren: [] as string[],
};

export const DataTableApi = {
  name: "DataTable",
  schema: z
    .object({
      columns: z
        .array(
          z.object({
            key: z.string().describe("Cell key."),
            label: z.string().describe("Column header."),
            align: z.enum(["start", "end"]).optional(),
            width: z.string().optional().describe("CSS width, e.g. 48px."),
          }),
        )
        .describe("Columns in display order."),
      rows: CommonSchemas.DynamicValue.describe(
        'Array of { id, kind?, cells: { [columnKey]: string | number } }. kind is "group", "item" (default) or "sub". Group rows collapse the sub rows that follow them.',
      ),
      dense: z.boolean().optional().describe("Tighter row height."),
    })
    .describe("Read-only data table with optional collapsible groups."),
  allowedChildren: [] as string[],
};

export const FieldApi = {
  name: "Field",
  schema: z
    .object({
      label: CommonSchemas.DynamicString.optional().describe("Field label."),
      value: CommonSchemas.DynamicValue.describe("Bound value. Bind to the data model."),
      type: z.enum(["text", "number", "date"]).optional().describe("Input type. Defaults to text."),
      suffix: z.string().optional().describe("Unit shown inside the field, e.g. TB."),
      placeholder: z.string().optional(),
      disabled: CommonSchemas.DynamicBoolean.optional(),
      action: CommonSchemas.Action.optional().describe("Dispatched when the user commits the value (blur or Enter)."),
    })
    .describe("Compact labelled input for text, numbers or dates."),
  allowedChildren: [] as string[],
};

export const ProductHeaderApi = {
  name: "ProductHeader",
  schema: z
    .object({
      name: CommonSchemas.DynamicString.describe("Product name."),
      tag: CommonSchemas.DynamicString.optional().describe("Short model tag shown next to the name."),
      specs: CommonSchemas.DynamicValue.optional().describe(`${labelValue} Shown as tiles.`),
      meta: CommonSchemas.DynamicValue.optional().describe(`${labelValue} Shown inline.`),
    })
    .describe("Product title with optional spec tiles and inline details."),
  allowedChildren: [] as string[],
};

export const ProductGridApi = {
  name: "ProductGrid",
  schema: z
    .object({
      items: CommonSchemas.DynamicValue.describe(
        "Array of { id, title, tag?, stats?: [{ label, value }], range?: { label, lo, hi, min, max }, priceLabel?, price?, facets?: { skuType?, family?, line?, generation? } }.",
      ),
      query: CommonSchemas.DynamicString.optional().describe("Free-text filter on title, tag and id."),
      skuType: CommonSchemas.DynamicValue.optional().describe("Array of facets.skuType values to show. Empty shows all."),
      family: CommonSchemas.DynamicValue.optional().describe("Array of facets.family values to show. Empty shows all."),
      line: CommonSchemas.DynamicValue.optional().describe("Array of facets.line values to show. Empty shows all."),
      generation: CommonSchemas.DynamicValue.optional().describe("Array of facets.generation values to show. Empty shows all."),
      capacity: CommonSchemas.DynamicNumber.optional().describe("Shows only items whose range includes this value."),
      layout: CommonSchemas.DynamicString.optional().describe("grid or list. Defaults to grid."),
      selected: CommonSchemas.DynamicString.optional().describe("Id of the selected item. Bind to the data model."),
      action: CommonSchemas.Action.optional().describe("Dispatched after an item is selected."),
    })
    .describe("Filterable grid of product cards with single selection."),
  allowedChildren: [] as string[],
};

export const SummaryCardListApi = {
  name: "SummaryCardList",
  schema: z
    .object({
      items: CommonSchemas.DynamicValue.describe(
        "Array of { id, title, subtitle?, tag?, qty?, price?, groups?: [{ title?, lines: [{ sku, qty, term?, price }] }] }.",
      ),
      selected: CommonSchemas.DynamicString.optional().describe("Id of the highlighted card."),
    })
    .describe("Stack of summary cards with grouped line items, e.g. one per site."),
  allowedChildren: [] as string[],
};

export const DialogApi = {
  name: "Dialog",
  schema: z
    .object({
      label: CommonSchemas.DynamicString.describe("Text of the button that opens the dialog."),
      title: CommonSchemas.DynamicString.optional().describe("Dialog heading. Defaults to label."),
      count: CommonSchemas.DynamicNumber.optional().describe("Small count badge on the button."),
      children: CommonSchemas.ChildList.describe("Dialog content."),
    })
    .describe("Button that opens a modal dialog with its children."),
};

export const SALES_COMPONENT_APIS = [
  StepperApi,
  SalesChoicePickerV12Api,
  OptionTableV12Api,
  PriceSummaryV12Api,
  StatRowApi,
  GridApi,
  PanelApi,
  BreadcrumbsApi,
  ActionBarApi,
  BadgeApi,
  StatGridApi,
  DataTableApi,
  SalesSliderApi,
  FieldApi,
  SalesCheckBoxApi,
  ProductHeaderApi,
  ProductGridApi,
  SummaryCardListApi,
  DialogApi,
];
