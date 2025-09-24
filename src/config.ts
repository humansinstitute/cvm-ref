import { nip19 } from "nostr-tools";
import type { Client } from "@modelcontextprotocol/sdk/client";

export interface ClientConfig {
  clientPrivateKey: string;
  serverPublicKey: string;
  relays: string[];
  requestTimeoutMs: number;
  maxTotalTimeoutMs?: number;
  resetTimeoutOnProgress: boolean;
}

export type RequestOptionsInput = NonNullable<
  Parameters<Client["connect"]>[1]
>;

const DEFAULT_TIMEOUT_MS = 300_000;
const DEFAULT_RELAYS = ["wss://relay.contextvm.org"];

export function loadConfig(env: typeof Bun.env = Bun.env): ClientConfig {
  const clientKey = env.CLIENT_PRIVKEY;
  if (!clientKey) {
    throw new Error("Missing CLIENT_PRIVKEY in environment");
  }

  const serverKey = env.CVM_PUBKEY;
  if (!serverKey) {
    throw new Error("Missing CVM_PUBKEY in environment");
  }

  const relays = parseRelayList(env.CVM_RELAYS);
  const requestTimeoutMs = parseInteger(env.CVM_REQUEST_TIMEOUT_MS, DEFAULT_TIMEOUT_MS);
  const maxTotalTimeoutMs = parseInteger(env.CVM_MAX_TOTAL_TIMEOUT_MS, 0);
  const resetTimeoutOnProgress = (env.CVM_RESET_TIMEOUT_ON_PROGRESS ?? "1") === "1";

  return {
    clientPrivateKey: normalizePrivateKey(clientKey.trim()),
    serverPublicKey: normalizePublicKey(serverKey.trim()),
    relays,
    requestTimeoutMs,
    maxTotalTimeoutMs: maxTotalTimeoutMs > 0 ? maxTotalTimeoutMs : undefined,
    resetTimeoutOnProgress,
  };
}

export function buildRequestOptions(config: ClientConfig): RequestOptionsInput {
  const base: RequestOptionsInput = {
    timeout: config.requestTimeoutMs,
    resetTimeoutOnProgress: config.resetTimeoutOnProgress,
  };

  if (config.maxTotalTimeoutMs) {
    base.maxTotalTimeout = config.maxTotalTimeoutMs;
  }

  return base;
}

function parseRelayList(raw: string | undefined): string[] {
  if (!raw) {
    return DEFAULT_RELAYS;
  }
  return raw
    .split(/[\s,|]+/)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function parseInteger(value: string | undefined, fallback: number): number {
  if (!value) {
    return fallback;
  }
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function normalizePrivateKey(raw: string): string {
  return normalizeKey(raw, "nsec");
}

function normalizePublicKey(raw: string): string {
  return normalizeKey(raw, "npub");
}

function normalizeKey(raw: string, expectedType: "npub" | "nsec"): string {
  if (isHexKey(raw)) {
    return raw.toLowerCase();
  }

  try {
    const decoded = nip19.decode(raw);
    if (decoded.type !== expectedType) {
      throw new Error(`expected ${expectedType}, received ${decoded.type}`);
    }

    if (typeof decoded.data === "string") {
      return ensureHex(decoded.data);
    }

    if (decoded.data instanceof Uint8Array) {
      return ensureHex(bytesToHex(decoded.data));
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to decode ${expectedType} key: ${reason}`);
  }

  throw new Error(`Unable to normalise ${expectedType} key value`);
}

function isHexKey(value: string): boolean {
  return /^[0-9a-fA-F]{64}$/.test(value);
}

function ensureHex(value: string): string {
  if (!/^[0-9a-fA-F]+$/.test(value)) {
    throw new Error("value contains non-hex characters");
  }
  if (value.length !== 64) {
    throw new Error(`expected 64 hex characters, got ${value.length}`);
  }
  return value.toLowerCase();
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}
