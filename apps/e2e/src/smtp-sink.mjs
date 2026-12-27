// Minimal SMTP sink for the e2e suite: accepts plain SMTP (no auth, no TLS —
// the API runs with NODE_ENV=development + MAIL_MODE=smtp pointed here) and
// appends every message to a JSONL inbox the tests read. Stands in for
// Mailpit so the suite needs no external service (audit P0-8: no external
// network/credentials at test time).
import { createConnection, createServer } from "node:net";
import { appendFile } from "node:fs/promises";

/**
 * Start the sink. `port: 0` picks a free port. Messages are appended as
 * `{ time, from, to, raw }` lines (raw = the RFC 5322 message).
 */
export async function startSmtpSink({ port = 0, inboxFile }) {
  /** @type {Map<import("node:stream").Socket, { from: string, to: string[], data: string[] | null }>} */
  const conns = new Map();

  const server = createServer((socket) => {
    const state = { from: "", to: [], data: null };
    conns.set(socket, state);
    let buffer = "";

    const send = (line) => socket.write(`${line}\r\n`);

    socket.on("data", async (chunk) => {
      buffer += chunk.toString("utf8");
      let index;
      while ((index = buffer.indexOf("\r\n")) !== -1) {
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);

        if (state.data !== null) {
          // In DATA mode: the terminator is a lone dot.
          if (line === ".") {
            const raw = state.data.join("\r\n");
            state.data = null;
            await appendFile(
              inboxFile,
              `${JSON.stringify({ time: Date.now(), from: state.from, to: state.to, raw })}\n`,
            );
            send("250 OK");
          } else {
            state.data.push(line);
          }
          continue;
        }

        const command = line.toUpperCase();
        if (command.startsWith("EHLO") || command.startsWith("HELO")) {
          send("250 bowerbird-e2e-sink");
        } else if (command.startsWith("MAIL FROM:")) {
          state.from = extractAddress(line);
          send("250 OK");
        } else if (command.startsWith("RCPT TO:")) {
          state.to.push(extractAddress(line));
          send("250 OK");
        } else if (command === "DATA") {
          state.data = [];
          send("354 End data with <CR><LF>.<CR><LF>");
        } else if (command === "RSET") {
          state.from = "";
          state.to = [];
          send("250 OK");
        } else if (command === "NOOP") {
          send("250 OK");
        } else if (command === "QUIT") {
          send("221 Bye");
          socket.end();
        } else {
          send("502 Syntax error");
        }
      }
    });

    const cleanup = () => conns.delete(socket);
    socket.on("error", cleanup);
    socket.on("close", cleanup);
    send("220 bowerbird-e2e-sink E2E SMTP");
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });

  const address = server.address();
  const actualPort = typeof address === "object" && address !== null ? address.port : port;

  return {
    port: actualPort,
    async close() {
      for (const socket of conns.keys()) socket.destroy();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

/** `MAIL FROM:<a@b>` / `RCPT TO:<a@b>` → `a@b` (best-effort, sink-only). */
function extractAddress(line) {
  const match = /<([^>]+)>/.exec(line);
  return match?.[1] ?? line;
}

/** Smoke check used by run.mjs: connect, QUIT, expect the greeting. */
export async function pingSmtp(port, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host: "127.0.0.1", port }, () => {
      socket.write("NOOP\r\n");
    });
    let greeting = "";
    socket.on("data", (chunk) => {
      greeting += chunk.toString();
      if (greeting.includes("220")) {
        socket.end();
        resolve(true);
      }
    });
    socket.on("error", reject);
    socket.setTimeout(timeoutMs, () => {
      socket.destroy();
      reject(new Error("smtp ping timeout"));
    });
  });
}
