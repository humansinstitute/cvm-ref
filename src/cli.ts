#!/usr/bin/env bun
import { loadConfig } from "./config";
import {
  ContextVmClient,
  type ListedTool,
} from "./context-vm-client";
import {
  CANCELLED,
  promptAction,
  promptForArguments,
  promptToolSelection,
} from "./ui/prompts";
import {
  printBanner,
  printCallResult,
  printServerInfo,
  printToolList,
  printToolOverview,
} from "./ui/display";

async function main() {
  const config = loadConfig();
  printBanner(config.relays);

  const contextVmClient = new ContextVmClient(config);
  contextVmClient.onError = (error) => {
    console.error("Client error:", error);
  };

  let connected = false;

  try {
    await contextVmClient.connect();
    connected = true;
  } catch (error) {
    console.error("Failed to connect to the Context VM server.");
    console.error(
      "Tips: verify the server is online, relays are reachable, and your keys are correct.",
    );
    throw error;
  }

  try {
    printServerInfo(
      contextVmClient.getServerInfo(),
      contextVmClient.getInstructions(),
    );

    let tools = await fetchToolList(contextVmClient);
    let exitRequested = false;

    while (!exitRequested) {
      printToolList(tools);

      const action = await promptAction(tools.length > 0);
      if (action === CANCELLED || action === "exit") {
        exitRequested = true;
        continue;
      }

      if (action === "refresh") {
        tools = await fetchToolList(contextVmClient);
        continue;
      }

      if (action === "info") {
        printServerInfo(
          contextVmClient.getServerInfo(),
          contextVmClient.getInstructions(),
        );
        continue;
      }

      if (action === "call") {
        const selectedTool = await promptToolSelection(tools);
        if (selectedTool === CANCELLED) {
          continue;
        }

        printToolOverview(selectedTool);

        const args = await promptForArguments(selectedTool);
        if (args === CANCELLED) {
          console.log("Cancelled tool invocation.\n");
          continue;
        }

        await callTool(contextVmClient, selectedTool, args);
      }
    }
  } finally {
    if (connected) {
      try {
        await contextVmClient.close();
        console.log("Disconnected. Goodbye!");
      } catch (closeError) {
        console.error("Failed to close client cleanly:", closeError);
      }
    }
  }
}

async function fetchToolList(client: ContextVmClient): Promise<ListedTool[]> {
  try {
    return await client.listTools();
  } catch (error) {
    console.error("Failed to retrieve tools:", error);
    return [];
  }
}

async function callTool(
  client: ContextVmClient,
  tool: ListedTool,
  args: Record<string, unknown>,
) {
  console.log("Calling tool...\n");
  try {
    const result = await client.callTool(tool.name, args, {
      onProgress: (progress) => {
        const message = formatProgress(progress);
        if (message) {
          console.log(`[progress] ${message}`);
        }
      },
    });

    printCallResult(result);
    console.log("");
  } catch (error) {
    console.error("Tool invocation failed:", error);
    console.log("");
  }
}

function formatProgress(progress: unknown): string | undefined {
  if (!progress || typeof progress !== "object") {
    return typeof progress === "string" ? progress : JSON.stringify(progress);
  }

  const parts: string[] = [];
  const progressValue = (progress as { progress?: number }).progress;
  if (typeof progressValue === "number") {
    parts.push(`${Math.round(progressValue * 100)}%`);
  }

  const message = (progress as { message?: string }).message;
  if (typeof message === "string" && message.length) {
    parts.push(message);
  }

  if (!parts.length) {
    return undefined;
  }

  return parts.join(" - ");
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exitCode = 1;
});
