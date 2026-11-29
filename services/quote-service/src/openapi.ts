import { serviceVersion } from "./version.js";

/** OpenAPI 3.1 for the service-to-service endpoints (exercises Almanac's `api` interface level). */
export function openapi(publicUrl: string, powerSpace: boolean) {
  const bearer = [{ almanac: [] as string[] }];
  const err = { description: "Error", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } };
  return {
    openapi: "3.1.0",
    info: { title: "Quote builder service API", version: serviceVersion(powerSpace), description: "Service-to-service endpoints of sales.quote. Persona comes from the access token; fields a persona can't see are removed. Pricing is illustrative." },
    servers: [{ url: publicUrl }],
    components: {
      securitySchemes: { almanac: { type: "oauth2", flows: { clientCredentials: { tokenUrl: "/oauth/token (Almanac)", scopes: { "quote:read": "Open and view quotes", "quote:write": "Change and submit quotes" } } } } },
      schemas: {
        Error: { type: "object", properties: { error: { type: "string" }, message: { type: "string" } }, required: ["error"] },
        CreateQuote: { type: "object", required: ["opportunityId", "capacityTb", "termMonths"], properties: { opportunityId: { type: "string", example: "006-8KX2" }, capacityTb: { type: "integer", enum: [100, 200, 350, 500, 750, 1000] }, termMonths: { type: "integer", enum: [12, 36, 60] }, workload: { type: "string", enum: ["vmware", "databases", "file-object", "ai"] }, options: { type: "array", items: { type: "integer" } } } },
        Quote: { type: "object", properties: { id: { type: "string" }, opportunityId: { type: "string" }, capacityTb: { type: "integer" }, termMonths: { type: "integer" }, workload: { type: "string" }, status: { type: "string", enum: ["draft", "pending", "approved"] }, step: { type: "integer" }, price: { type: "object", description: "Persona-filtered price fields" } } },
        PricePoint: { type: "object", required: ["capacityTb", "termMonths"], properties: { capacityTb: { type: "integer" }, termMonths: { type: "integer", enum: [12, 36, 60] } } },
      },
    },
    paths: {
      "/quotes": { post: { operationId: "createQuote", summary: "Create a quote for an opportunity", description: "Creates a draft quote at step 2 (term and options). Emits the outcome quote.created.", security: [{ almanac: ["quote:write"] }], requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/CreateQuote" } } } }, responses: { "201": { description: "Created", content: { "application/json": { schema: { type: "object", properties: { quote: { $ref: "#/components/schemas/Quote" }, outcomes: { type: "array" } } } } } }, "400": err, "401": err, "403": err } }, get: { operationId: "listQuotes", summary: "List the quotes of an opportunity", description: "Prices are filtered for the caller's persona.", security: [{ almanac: ["quote:read"] }], parameters: [{ name: "opportunityId", in: "query", required: true, schema: { type: "string", example: "006-8KX2" } }], responses: { "200": { description: "The quotes, oldest first", content: { "application/json": { schema: { type: "object", properties: { opportunityId: { type: "string" }, quotes: { type: "array", items: { $ref: "#/components/schemas/Quote" } } } } } } }, "400": err, "401": err, "403": err } } },
      "/quotes/{id}": { get: { operationId: "getQuote", summary: "Get a quote", security: [{ almanac: ["quote:read"] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", example: "Q-1042" } }], responses: { "200": { description: "The quote", content: { "application/json": { schema: { $ref: "#/components/schemas/Quote" } } } }, "401": err, "403": err, "404": err } } },
      "/price-preview": { post: { operationId: "pricePreview", summary: "Price capacity and term points", description: "Returns persona-filtered prices for up to 12 points. Used by the sales agent so both producers show identical numbers.", security: [{ almanac: ["quote:read"] }], requestBody: { required: true, content: { "application/json": { schema: { type: "object", properties: { points: { type: "array", maxItems: 12, items: { $ref: "#/components/schemas/PricePoint" } } } } } } }, responses: { "200": { description: "Prices" }, "400": err, "401": err, "403": err } } },
      "/reset": { post: { operationId: "resetDemo", summary: "Reseed demo quote Q-1042", security: [{ almanac: ["quote:write", "demo:reset"] }], responses: { "200": { description: "Reset" }, "401": err, "403": err } } },
      "/health": { get: { operationId: "health", summary: "Health and version", security: [], responses: { "200": { description: "ok" } } } },
    },
  };
}
