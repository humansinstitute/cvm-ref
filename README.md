# Context VM Reference Client

A Bun-powered Model Context Protocol (MCP) client that connects to a remote Context VM server over Nostr. The CLI discovers available tools, surfaces their metadata, and guides you through supplying the required arguments before invoking them. It is intended as a reference implementation for interacting with Context VM relays.

## Prerequisites

- [Bun](https://bun.com) v1.2 or newer
- A Context VM server public key
- A client private key in hex form that you control

## Installation

Install dependencies once you have cloned the repository:

```bash
bun install
```

## Configuration

Copy the example environment file and populate the required keys:

```bash
cp .env.example .env
```

Environment variables:

| Variable | Required | Description |
| --- | --- | --- |
| `CLIENT_PRIVKEY` | Yes | Hex-encoded private key used by the client to sign Nostr messages. |
| `CVM_PUBKEY` | Yes | Public key of the target Context VM server. |
| `CVM_RELAYS` | No | Comma, space, or `|` separated relay list. Defaults to `wss://relay.contextvm.org`. |
| `CVM_REQUEST_TIMEOUT_MS` | No | Per-request timeout in milliseconds (default `300000`). |
| `CVM_MAX_TOTAL_TIMEOUT_MS` | No | Hard cap for total request duration. Set to `0` to disable. |
| `CVM_RESET_TIMEOUT_ON_PROGRESS` | No | When set to `1`, progress notifications reset the timeout window (default `1`). |

Bun automatically loads `.env` files when running scripts.

## Usage

Start the CLI:

```bash
bun run src/cli.ts
# or
bun run start
```

After connecting, the client:

1. Displays server instructions and the discovered tool list (including names, titles, and descriptions).
2. Lets you refresh the tool list, inspect server metadata, or invoke a tool.
3. When you select a tool, shows parameter hints (required flags, defaults, descriptions) and interactively prompts for each argument. JSON-typed parameters can be pasted directly.
4. Streams any progress notifications and prints structured responses when the call completes.

Special handling is included for the `cashu_access` tool: the CLI reminds you that a Cashu token (and optional amount) is required so you can obtain it via MCP before invoking.

## Development

- Type-check the project: `bun run typecheck`
- Run the CLI with your own configuration to verify behaviour.

The entry point is `src/cli.ts`, which uses `@contextvm/sdk` for Nostr transport and the MCP TypeScript SDK for protocol handling.
