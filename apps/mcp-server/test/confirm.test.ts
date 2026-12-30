import { afterEach, describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ElicitRequestSchema, type ElicitResult } from "@modelcontextprotocol/sdk/types.js";
import { elicitConfirmation } from "../src/confirm.js";

/** A real client and server, so what is tested is the actual MCP exchange. */
async function connected(respond?: (message: string) => ElicitResult | Promise<ElicitResult>) {
  const server = new McpServer({ name: "test", version: "0" });
  const client = new Client(
    { name: "test", version: "0" },
    { capabilities: respond ? { elicitation: {} } : {} },
  );
  if (respond) {
    client.setRequestHandler(ElicitRequestSchema, (req) => respond(req.params.message));
  }
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  return elicitConfirmation(server.server);
}

afterEach(() => {
  vi.useRealTimers();
});

describe("elicitConfirmation", () => {
  it("shows the user the question and resolves when they accept", async () => {
    const shown: string[] = [];
    const confirm = await connected((message) => {
      shown.push(message);
      return { action: "accept", content: {} };
    });
    await expect(confirm("Replace it?")).resolves.toBeUndefined();
    expect(shown).toEqual(["Replace it?"]);
  });

  it.each([
    ["decline", "did not agree"],
    ["cancel", "could not show it"],
  ] as const)("refuses on %s", async (action, reason) => {
    const confirm = await connected(() => ({ action }));
    await expect(confirm("Replace it?")).rejects.toMatchObject({
      code: "CONFIRMATION_REQUIRED",
      message: expect.stringContaining(reason),
    });
  });

  it("refuses when the client cannot ask", async () => {
    const confirm = await connected();
    await expect(confirm("Replace it?")).rejects.toMatchObject({
      code: "CONFIRMATION_REQUIRED",
      message: expect.stringContaining("new file name"),
    });
  });

  it("refuses when nobody answers", async () => {
    const confirm = await connected(() => new Promise<ElicitResult>(() => {}));
    vi.useFakeTimers();
    const refused = expect(confirm("Replace it?")).rejects.toMatchObject({
      code: "CONFIRMATION_EXPIRED",
    });
    await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
    await refused;
  });
});
