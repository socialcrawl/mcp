/**
 * The parts of a tools/list that a connected client depends on: each tool's
 * name, its annotations, and every argument name with whether it is required.
 * Descriptions are left out on purpose, because they carry live counts that
 * change with each catalogue refresh without breaking anyone.
 */
interface ListedTool {
  name: string;
  annotations?: Record<string, unknown>;
  inputSchema: { properties?: Record<string, unknown>; required?: string[] };
}

export function surfaceShape(tools: ListedTool[]) {
  return tools
    .map((t) => ({
      name: t.name,
      annotations: t.annotations ?? null,
      arguments: Object.keys(t.inputSchema.properties ?? {}).sort(),
      required: [...(t.inputSchema.required ?? [])].sort(),
    }))
    .sort((x, y) => x.name.localeCompare(y.name));
}
