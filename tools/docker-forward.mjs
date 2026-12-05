/*
 * The Docker image's forwarder (unit S41; started by tools/docker-entry.mjs). The desks answer on
 * 127.0.0.1 only, inside the container as outside it (AGENTS.md), but a port Docker publishes
 * arrives at the container's own address. This listens on that address, at each desk's port, and
 * passes every connection on to 127.0.0.1 at the same port, byte for byte: the page, its requests
 * and the desk's event stream go through as they are, with the Host the browser sent, which the
 * desk checks (it answers pages on this machine only). The hub's port is not forwarded: the desks
 * reach it inside the container. Plain Node, no dependency.
 */
import { connect, createServer } from "node:net";
import { networkInterfaces } from "node:os";

/**
 * The container's own addresses: every address but loopback's, IPv4 first, and no IPv6 link-local
 * one (it needs a scope to listen on, and Docker never publishes to it).
 */
export function ownAddresses(interfaces = networkInterfaces()) {
  const found = [];
  for (const list of Object.values(interfaces)) {
    for (const one of list ?? []) {
      if (one.internal) continue;
      if (one.family === "IPv6" && /^fe80:/i.test(one.address)) continue;
      found.push(one);
    }
  }
  const v4 = found.filter((one) => one.family === "IPv4").map((one) => one.address);
  const v6 = found.filter((one) => one.family !== "IPv4").map((one) => one.address);
  return [...new Set([...v4, ...v6])];
}

/** Starts listening, or fails with the reason. */
function listen(server, host, port) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen({ host, port }, () => {
      server.off("error", reject);
      resolve();
    });
  });
}

/**
 * Listens on each of `addresses` at each of `ports` and passes each connection to `to` at the same
 * port. Resolves once every one listens, with `close()`: it stops listening and ends every
 * connection at once (a desk's event stream would otherwise hold a stop up).
 */
export async function forward({ ports, addresses = ownAddresses(), to = "127.0.0.1" }) {
  if (addresses.length === 0) {
    throw new Error("The container has no address of its own to publish the desks on.");
  }
  const servers = [];
  const open = new Set();
  const keep = (socket) => {
    open.add(socket);
    socket.once("close", () => open.delete(socket));
  };

  const close = async () => {
    for (const socket of open) socket.destroy();
    await Promise.all(
      servers.map((server) => new Promise((resolve) => server.close(() => resolve()))),
    );
  };

  try {
    for (const port of ports) {
      for (const host of addresses) {
        const server = createServer((socket) => {
          const desk = connect(port, to);
          keep(socket);
          keep(desk);
          // Either end failing ends the other; an end that closes cleanly is passed on by pipe.
          socket.on("error", () => desk.destroy());
          desk.on("error", () => socket.destroy());
          socket.pipe(desk);
          desk.pipe(socket);
        });
        await listen(server, host, port);
        servers.push(server);
      }
    }
  } catch (error) {
    await close();
    throw error;
  }
  return { close };
}
