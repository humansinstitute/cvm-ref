import { Client } from "@modelcontextprotocol/sdk/client";
import {
  NostrClientTransport,
  PrivateKeySigner,
  SimpleRelayPool,
} from "@contextvm/sdk";

import type { ClientConfig, RequestOptionsInput } from "./config";
import { buildRequestOptions } from "./config";

type ClientInstance = InstanceType<typeof Client>;
type ListToolsResult = Awaited<ReturnType<ClientInstance["listTools"]>>;
type CallToolResult = Awaited<ReturnType<ClientInstance["callTool"]>>;

export type ListedTool = NonNullable<ListToolsResult["tools"]>[number];
export type ServerInfo = ReturnType<ClientInstance["getServerVersion"]>;
export type CallResult = CallToolResult;

export interface CallToolOptions {
  signal?: AbortSignal;
  onProgress?: (progress: unknown) => void;
}

export class ContextVmClient {
  private readonly config: ClientConfig;
  private readonly client: Client;
  private readonly transport: NostrClientTransport;
  private readonly baseOptions: RequestOptionsInput;

  constructor(config: ClientConfig) {
    this.config = config;
    this.baseOptions = buildRequestOptions(config);

    const signer = new PrivateKeySigner(config.clientPrivateKey);
    const relayPool = new SimpleRelayPool(config.relays);

    this.transport = new NostrClientTransport({
      signer,
      relayHandler: relayPool,
      serverPubkey: config.serverPublicKey,
    });

    this.client = new Client({
      name: "cvm-ref-client",
      version: "0.1.0",
    });
  }

  set onError(handler: ((error: Error) => void) | undefined) {
    this.client.onerror = handler;
  }

  async connect(): Promise<void> {
    await this.client.connect(this.transport, this.baseOptions);
  }

  async close(): Promise<void> {
    await this.client.close();
  }

  async listTools(): Promise<ListedTool[]> {
    const result = await this.client.listTools({}, this.baseOptions);
    return (result.tools ?? []) as ListedTool[];
  }

  async callTool(
    toolName: string,
    args: Record<string, unknown>,
    options: CallToolOptions = {},
  ): Promise<CallToolResult> {
    const requestOptions: RequestOptionsInput = {
      ...this.baseOptions,
      signal: options.signal ?? this.baseOptions.signal,
      onprogress: options.onProgress ?? this.baseOptions.onprogress,
    };

    return this.client.callTool(
      {
        name: toolName,
        arguments: args,
      },
      undefined,
      requestOptions,
    );
  }

  getInstructions(): string | undefined {
    return this.client.getInstructions();
  }

  getServerInfo(): ServerInfo {
    return this.client.getServerVersion();
  }
}
