import prompts, { type PromptObject } from "prompts";

import type { ListedTool } from "../context-vm-client";

export type Action = "call" | "refresh" | "info" | "exit";
export const CANCELLED = Symbol("cancelled");

type PromptOutcome<T> = T | typeof CANCELLED;

type EnumChoice = {
  title: string;
  value: number;
};

type JsonSchemaProperty = {
  type?: string | string[];
  enum?: unknown[];
  description?: string;
  default?: unknown;
};

type JsonSchemaObject = {
  type?: string;
  properties?: Record<string, JsonSchemaProperty>;
  required?: string[];
};

export async function promptAction(hasTools: boolean): Promise<PromptOutcome<Action>> {
  const choices = [
    {
      title: "Call a tool",
      value: "call" as const,
      disabled: !hasTools,
    },
    { title: "Refresh tool list", value: "refresh" as const },
    { title: "Show server info", value: "info" as const },
    { title: "Exit", value: "exit" as const },
  ];

  const result = await promptWithCancel<"action", Action>({
    type: "select",
    name: "action",
    message: "Select an action",
    choices,
  });

  return result;
}

export async function promptToolSelection(
  tools: ListedTool[],
): Promise<PromptOutcome<ListedTool>> {
  const toolMap = new Map<string, ListedTool>();
  const choices = tools.map((tool, index) => {
    const title = tool.title ?? tool.annotations?.title ?? tool.name;
    const description = tool.description
      ? ` — ${truncate(tool.description, 60)}`
      : "";
    const value = `${index}`;
    toolMap.set(value, tool);
    return {
      title: `${title}${description}`,
      value,
    };
  });

  const selected = await promptWithCancel<"tool", string>({
    type: "select",
    name: "tool",
    message: "Choose a tool to call",
    choices,
  });

  if (selected === CANCELLED) {
    return CANCELLED;
  }

  const tool = selected ? toolMap.get(selected) : undefined;
  return tool ?? CANCELLED;
}

export async function promptForArguments(
  tool: ListedTool,
): Promise<PromptOutcome<Record<string, unknown>>> {
  const schema = tool.inputSchema as JsonSchemaObject | undefined;
  if (!schema || !schema.properties || !Object.keys(schema.properties).length) {
    return promptForLooseArguments();
  }

  const requiredFields = new Set(schema.required ?? []);
  const args: Record<string, unknown> = {};

  for (const [name, property] of Object.entries(schema.properties)) {
    const result = await promptForSchemaProperty(name, property, requiredFields.has(name));
    if (result === CANCELLED) {
      return CANCELLED;
    }

    if (result !== undefined) {
      args[name] = result;
    }
  }

  return args;
}

async function promptForSchemaProperty(
  name: string,
  property: JsonSchemaProperty,
  required: boolean,
): Promise<unknown | typeof CANCELLED | undefined> {
  const label = buildPromptLabel(name, property.description, required);
  const defaultValue = property.default;

  if (property.enum && property.enum.length) {
    return promptForEnum(label, property.enum, required, defaultValue);
  }

  const type = Array.isArray(property.type)
    ? property.type[0]
    : property.type;

  switch (type) {
    case "boolean":
      return promptForBoolean(label, required, defaultValue);
    case "number":
    case "integer":
      return promptForNumber(label, required, defaultValue, type === "integer");
    case "array":
    case "object":
      return promptForJsonField(label, required, defaultValue);
    case "string":
    default:
      return promptForText(label, required, defaultValue);
  }
}

async function promptForEnum(
  label: string,
  values: unknown[],
  required: boolean,
  defaultValue: unknown,
): Promise<unknown | typeof CANCELLED | undefined> {
  const choices: EnumChoice[] = values.map((value, index) => ({
    title: typeof value === "string" ? value : JSON.stringify(value),
    value: index,
  }));

  if (!required) {
    choices.unshift({ title: "(skip)", value: -1 });
  }

  const initial = defaultValue !== undefined
    ? values.findIndex((value) => areEnumValuesEqual(value, defaultValue))
    : -1;

  const choice = await promptWithCancel<"enum", number>({
    type: "select",
    name: "enum",
    message: label,
    choices,
    initial: initial >= 0 ? (required ? initial : initial + 1) : 0,
  });

  if (choice === CANCELLED) {
    return CANCELLED;
  }

  if (choice === -1) {
    return undefined;
  }

  return values[choice];
}

async function promptForBoolean(
  label: string,
  required: boolean,
  defaultValue: unknown,
): Promise<boolean | typeof CANCELLED | undefined> {
  const choices = [
    { title: "true", value: "true" },
    { title: "false", value: "false" },
  ];

  if (!required) {
    choices.unshift({ title: "(skip)", value: "skip" });
  }

  let initialIndex = 0;
  if (typeof defaultValue === "boolean") {
    initialIndex = choices.findIndex((choice) => choice.value === String(defaultValue));
    if (initialIndex < 0) {
      initialIndex = 0;
    }
  }

  const result = await promptWithCancel<"bool", string>({
    type: "select",
    name: "bool",
    message: label,
    choices,
    initial: initialIndex,
  });

  if (result === CANCELLED) {
    return CANCELLED;
  }
  if (result === "skip") {
    return undefined;
  }

  return result === "true";
}

async function promptForNumber(
  label: string,
  required: boolean,
  defaultValue: unknown,
  requireInteger: boolean,
): Promise<number | typeof CANCELLED | undefined> {
  while (true) {
    const initial =
      typeof defaultValue === "number" ? String(defaultValue) : undefined;

    const result = await promptWithCancel<"num", string>({
      type: "text",
      name: "num",
      message: label,
      initial,
    });

    if (result === CANCELLED) {
      return CANCELLED;
    }

    const trimmed = result?.trim() ?? "";
    if (!trimmed) {
      if (!required) {
        return undefined;
      }
      console.error("This field is required.");
      continue;
    }

    const numeric = requireInteger ? Number.parseInt(trimmed, 10) : Number.parseFloat(trimmed);
    if (Number.isNaN(numeric)) {
      console.error("Please enter a valid number.");
      continue;
    }

    return numeric;
  }
}

async function promptForJsonField(
  label: string,
  required: boolean,
  defaultValue: unknown,
): Promise<unknown | typeof CANCELLED | undefined> {
  while (true) {
    const initial =
      typeof defaultValue !== "undefined" ? JSON.stringify(defaultValue, null, 2) : undefined;

    const result = await promptWithCancel<"json", string>({
      type: "text",
      name: "json",
      message: `${label} (enter JSON)`,
      initial,
    });

    if (result === CANCELLED) {
      return CANCELLED;
    }

    const trimmed = result?.trim() ?? "";
    if (!trimmed) {
      if (!required) {
        return undefined;
      }
      console.error("This field is required.");
      continue;
    }

    try {
      return JSON.parse(trimmed);
    } catch (error) {
      console.error("Invalid JSON:", error instanceof Error ? error.message : String(error));
    }
  }
}

async function promptForText(
  label: string,
  required: boolean,
  defaultValue: unknown,
): Promise<string | typeof CANCELLED | undefined> {
  while (true) {
    const initial =
      typeof defaultValue !== "undefined" ? String(defaultValue) : undefined;

    const result = await promptWithCancel<"text", string>({
      type: "text",
      name: "text",
      message: label,
      initial,
    });

    if (result === CANCELLED) {
      return CANCELLED;
    }

    const trimmed = result?.trim() ?? "";
    if (!trimmed) {
      if (!required) {
        return undefined;
      }
      console.error("This field is required.");
      continue;
    }

    return trimmed;
  }
}

async function promptForLooseArguments(): Promise<PromptOutcome<Record<string, unknown>>> {
  while (true) {
    const result = await promptWithCancel<"jsonArg", string>({
      type: "text",
      name: "jsonArg",
      message: "Enter JSON arguments (leave blank for none)",
    });

    if (result === CANCELLED) {
      return CANCELLED;
    }

    const trimmed = result?.trim() ?? "";
    if (!trimmed) {
      return {};
    }

    try {
      return JSON.parse(trimmed);
    } catch (error) {
      console.error("Invalid JSON:", error instanceof Error ? error.message : String(error));
    }
  }
}

async function promptWithCancel<TName extends string, TValue = unknown>(
  question: PromptObject<TName>,
): Promise<TValue | typeof CANCELLED> {
  let cancelled = false;
  const response = await prompts(question, {
    onCancel: () => {
      cancelled = true;
      return true;
    },
  });

  if (cancelled) {
    return CANCELLED;
  }

  const key = question.name as string;
  const value = (response as Record<string, unknown>)[key];
  return value as TValue;
}

function buildPromptLabel(name: string, description: string | undefined, required: boolean): string {
  const parts = [name];
  if (required) {
    parts.push("(required)");
  }
  if (description) {
    parts.push(`— ${description}`);
  }
  return parts.join(" ");
}

function truncate(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value;
  }
  return `${value.slice(0, Math.max(0, maxLength - 3))}...`;
}

function areEnumValuesEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) {
    return true;
  }

  try {
    return JSON.stringify(left) === JSON.stringify(right);
  } catch {
    return false;
  }
}
