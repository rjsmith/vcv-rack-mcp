import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ErrorCode, McpError } from "@modelcontextprotocol/sdk/types.js";
import { ToolError } from "./errors.js";

/** Asks the person a yes/no question. Resolves only if they accept. */
export type ConfirmWithUser = (question: string) => Promise<void>;

/** Same lifetime as a confirmation token: how long a question stays open. */
const ANSWER_TIMEOUT_MS = 5 * 60 * 1000;

/**
 * Confirmation through MCP elicitation, so the question goes to the person at
 * the client. A confirmation token cannot do that: it is returned to the model,
 * which can hand it straight back.
 *
 * Anything but an explicit accept throws, including a client that cannot ask.
 */
export function elicitConfirmation(server: McpServer["server"]): ConfirmWithUser {
  return async (question) => {
    if (!server.getClientCapabilities()?.elicitation?.form) {
      throw new ToolError(
        "CONFIRMATION_REQUIRED",
        "this needs the user's confirmation, and this MCP client cannot ask for it (no elicitation support); " +
          "nothing was saved. Save to a new file name instead, or have the user save from Rack",
      );
    }
    let action: string;
    try {
      const answer = await server.elicitInput(
        { message: question, requestedSchema: { type: "object", properties: {} } },
        { timeout: ANSWER_TIMEOUT_MS },
      );
      action = answer.action;
    } catch (err) {
      if (err instanceof McpError && err.code === ErrorCode.RequestTimeout) {
        throw new ToolError(
          "CONFIRMATION_EXPIRED",
          "the user did not answer the confirmation in time; nothing was saved",
        );
      }
      throw err;
    }
    if (action === "cancel") {
      // Also what a client answers when it accepts the request but has no way
      // to show it, so this must not claim that the user said no.
      throw new ToolError(
        "CONFIRMATION_REQUIRED",
        "the overwrite question was dismissed, or this client could not show it; nothing was saved. " +
          "Save to a new file name instead, or have the user save from Rack",
      );
    }
    if (action !== "accept") {
      throw new ToolError(
        "CONFIRMATION_REQUIRED",
        "the user did not agree to overwrite the file; nothing was saved. Do not retry unless they ask",
      );
    }
  };
}
