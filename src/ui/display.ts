import type { CallResult, ListedTool, ServerInfo } from "../context-vm-client";

export function printBanner(relays: string[]): void {
  console.log("Context VM Reference Client");
  console.log("Using relays:", relays.join(", "));
  console.log("");
}

export function printServerInfo(
  info: ServerInfo,
  instructions: string | undefined,
): void {
  if (info) {
    console.log(`Server: ${info.name} v${info.version}`);
  } else {
    console.log("Server version information not available.");
  }

  if (instructions) {
    console.log("Instructions:\n", instructions);
  }

  console.log("");
}

export function printToolList(tools: ListedTool[]): void {
  if (!tools.length) {
    console.log("No tools available. Use 'Refresh tool list' to try again.\n");
    return;
  }

  console.log("Available tools:");
  for (const tool of tools) {
    const title = tool.title ?? tool.annotations?.title ?? tool.name;
    const identifierSuffix = title !== tool.name ? ` [${tool.name}]` : "";
    const description = tool.description ?? "(no description)";
    console.log(`- ${title}${identifierSuffix}: ${description}`);
  }
  console.log("");
}

export function printToolOverview(tool: ListedTool): void {
  const title = tool.title ?? tool.annotations?.title ?? tool.name;
  console.log(`Preparing to call: ${title}`);
  if (title !== tool.name) {
    console.log(`Identifier: ${tool.name}`);
  }

  if (tool.description) {
    console.log(tool.description);
  }

  const hints = collectToolHints(tool);
  if (hints.length) {
    console.log(`Hints: ${hints.join(", ")}`);
  }

  if (tool.inputSchema?.properties) {
    console.log("Input parameters:");
    for (const [name, schema] of Object.entries(tool.inputSchema.properties)) {
      const required = tool.inputSchema.required?.includes(name) ?? false;
      const description = (schema as { description?: string }).description ?? "";
      const defaultValue = (schema as { default?: unknown }).default;
      const defaultText =
        typeof defaultValue !== "undefined"
          ? ` (default: ${formatDefaultValue(defaultValue)})`
          : "";
      console.log(`  - ${name}${required ? " (required)" : ""}${defaultText}: ${description}`);
    }
  }

  if (tool.name === "cashu_access") {
    console.log(
      "Note: cashu_access typically requires a Cashu token and optionally an amount. Retrieve tokens via MCP before invoking.",
    );
  }

  console.log("");
}

export function printCallResult(result: CallResult | undefined): void {
  if (!result) {
    console.log("No result returned.");
    return;
  }

  if (Array.isArray(result.content) && result.content.length > 0) {
    for (const item of result.content) {
      if (item.type === "text") {
        console.log(item.text);
      } else {
        console.log(`[${item.type}]`, item);
      }
    }
    return;
  }

  if (result.structuredContent) {
    console.log("Structured content:");
    console.dir(result.structuredContent, { depth: null });
    return;
  }

  console.dir(result, { depth: null });
}

function collectToolHints(tool: ListedTool): string[] {
  const hints: string[] = [];
  if (tool.annotations?.readOnlyHint) {
    hints.push("read-only");
  }
  if (tool.annotations?.idempotentHint) {
    hints.push("idempotent");
  }
  if (tool.annotations?.destructiveHint) {
    hints.push("may be destructive");
  }
  if (tool.annotations?.openWorldHint === false) {
    hints.push("closed-world");
  }
  return hints;
}

function formatDefaultValue(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}
