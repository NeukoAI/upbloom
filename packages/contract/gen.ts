import { writeFileSync } from "node:fs";
import { z } from "zod";
import { routes } from "./api.ts";

const ref = (schema: z.core.$ZodType) => {
  const id = z.globalRegistry.get(schema)?.id;
  if (id === undefined) throw new Error("Every body and parameter schema needs a meta id.");
  return { $ref: `#/components/schemas/${id}` };
};

const parameters = (where: "query" | "path", shape: z.ZodRawShape) =>
  Object.entries(shape).map(([name, field]) => ({
    name,
    in: where,
    required: !(field instanceof z.ZodOptional),
    schema: ref(field instanceof z.ZodOptional ? field.unwrap() : field),
  }));

const paths: Record<string, Record<string, unknown>> = {};
for (const [operationId, route] of Object.entries(routes)) {
  const params = [
    ...("params" in route ? parameters("path", route.params.shape) : []),
    ...("query" in route ? parameters("query", route.query.shape) : []),
  ];
  paths[route.path] = {
    ...paths[route.path],
    [route.method]: {
      operationId,
      summary: route.summary,
      security: [{ bearer: [] }],
      ...(params.length > 0 ? { parameters: params } : {}),
      ...("body" in route
        ? {
            requestBody: {
              required: true,
              content: { "application/json": { schema: ref(route.body) } },
            },
          }
        : {}),
      responses: {
        "200": {
          description: "OK",
          content: { "application/json": { schema: ref(route.response) } },
        },
        default: {
          description: "Error",
          content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorBody" } } },
        },
      },
    },
  };
}

const { schemas } = z.toJSONSchema(z.globalRegistry, {
  uri: (id) => `#/components/schemas/${id}`,
});

const document = {
  openapi: "3.1.0",
  info: { title: "Upbloom", version: "1" },
  paths,
  components: {
    schemas,
    securitySchemes: { bearer: { type: "http", scheme: "bearer", bearerFormat: "JWT" } },
  },
};

writeFileSync(new URL("openapi.json", import.meta.url), `${JSON.stringify(document, null, 2)}\n`);
