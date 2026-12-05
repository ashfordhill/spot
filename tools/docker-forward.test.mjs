import { createServer as createHttpServer, request } from "node:http";
import { connect, createServer } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { forward, ownAddresses } from "./docker-forward.mjs";

/*
 * The Docker image's forwarder (unit S41). In the container the desk listens on 127.0.0.1 and the
 * forwarder on the container's own address, at the same port. Here 127.0.0.2 plays the container's
 * address: on Linux the whole of 127/8 is this machine, so nothing leaves it. Ports are the
 * system's free ones, never the demo's or the tests'.
 */

const OWN = "127.0.0.2";
const linux = process.platform === "linux";
const cleanup = [];

afterEach(async () => {
  for (const one of cleanup.splice(0).reverse()) await one();
});

/** An HTTP server on 127.0.0.1 at a free port, standing for a desk. */
async function deskOn(handler) {
  const http = createHttpServer(handler);
  await new Promise((resolve) => http.listen({ host: "127.0.0.1", port: 0 }, resolve));
  cleanup.push(
    () =>
      new Promise((resolve) => {
        http.closeAllConnections();
        http.close(() => resolve());
      }),
  );
  return http.address().port;
}

/** A port nobody listens on, at 127.0.0.1. */
async function freePort() {
  const server = createServer();
  await new Promise((resolve) => server.listen({ host: "127.0.0.1", port: 0 }, resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

/** GET through the forwarder, with the Host a browser on the host would send. */
function get(port, path, host) {
  return new Promise((resolve, reject) => {
    const asked = request({ host: OWN, port, path, headers: { host } }, (answer) => {
      let body = "";
      answer.setEncoding("utf8");
      answer.on("data", (part) => {
        body += part;
      });
      answer.on("end", () => resolve({ status: answer.statusCode, body }));
    });
    asked.on("error", reject);
    asked.end();
  });
}

describe("the container's own addresses", () => {
  it("are every address but loopback's, IPv4 first, with no IPv6 link-local one, each once", () => {
    const interfaces = {
      lo: [
        { address: "127.0.0.1", family: "IPv4", internal: true },
        { address: "::1", family: "IPv6", internal: true },
      ],
      eth0: [
        { address: "fe80::42:acff:fe11:2", family: "IPv6", internal: false },
        { address: "fd00::2", family: "IPv6", internal: false },
        { address: "172.17.0.2", family: "IPv4", internal: false },
      ],
      eth1: [{ address: "172.17.0.2", family: "IPv4", internal: false }],
    };
    expect(ownAddresses(interfaces)).toEqual(["172.17.0.2", "fd00::2"]);
    expect(ownAddresses({ lo: interfaces.lo })).toEqual([]);
  });
});

describe.skipIf(!linux)("the forwarder", () => {
  it("passes a request to the desk on 127.0.0.1 and its answer back, the Host as it was sent", async () => {
    const seen = [];
    const port = await deskOn((asked, answer) => {
      seen.push({ url: asked.url, host: asked.headers.host });
      answer.end("from the desk");
    });
    const forwarder = await forward({ ports: [port], addresses: [OWN] });
    cleanup.push(() => forwarder.close());

    const answer = await get(port, "/api/state", "localhost:8080");
    expect(answer).toEqual({ status: 200, body: "from the desk" });
    expect(seen).toEqual([{ url: "/api/state", host: "localhost:8080" }]);
  });

  it("forwards only the ports it is given: the hub's stays inside", async () => {
    const desk = await deskOn((_asked, answer) => answer.end("desk"));
    const hub = await deskOn((_asked, answer) => answer.end("hub"));
    const forwarder = await forward({ ports: [desk], addresses: [OWN] });
    cleanup.push(() => forwarder.close());

    expect((await get(desk, "/", "127.0.0.1")).body).toBe("desk");
    await expect(get(hub, "/", "127.0.0.1")).rejects.toMatchObject({ code: "ECONNREFUSED" });
  });

  it("ends a connection at once when nothing listens inside", async () => {
    const port = await freePort();
    const forwarder = await forward({ ports: [port], addresses: [OWN] });
    cleanup.push(() => forwarder.close());

    const socket = connect(port, OWN);
    socket.on("error", () => {});
    const closed = await new Promise((resolve) => {
      socket.once("close", () => resolve(true));
      setTimeout(() => resolve(false), 2000);
    });
    expect(closed).toBe(true);
  });

  it("closes at once with a stream still open, and gives its ports back", async () => {
    const port = await deskOn((_asked, answer) => {
      // A desk's event stream: it never ends by itself.
      answer.writeHead(200, { "content-type": "text/event-stream" });
      answer.write(": open\n\n");
    });
    const forwarder = await forward({ ports: [port], addresses: [OWN] });

    const socket = connect(port, OWN);
    socket.on("error", () => {});
    socket.write(`GET /api/events HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\n\r\n`);
    await new Promise((resolve) => socket.once("data", resolve));
    const ended = new Promise((resolve) => socket.once("close", resolve));

    const started = Date.now();
    await forwarder.close();
    await ended;
    expect(Date.now() - started).toBeLessThan(1000);

    const again = createServer();
    await new Promise((resolve, reject) => {
      again.once("error", reject);
      again.listen({ host: OWN, port }, resolve);
    });
    await new Promise((resolve) => again.close(resolve));
  });

  it("refuses to start without an address of the container's own", async () => {
    await expect(forward({ ports: [4510], addresses: [] })).rejects.toThrow(
      "The container has no address of its own to publish the desks on.",
    );
  });

  it("gives back what it opened when a port cannot be had", async () => {
    const first = await freePort();
    const taken = createServer();
    await new Promise((resolve) => taken.listen({ host: OWN, port: first }, resolve));
    cleanup.push(() => new Promise((resolve) => taken.close(resolve)));
    const other = await freePort();

    await expect(forward({ ports: [other, first], addresses: [OWN] })).rejects.toMatchObject({
      code: "EADDRINUSE",
    });
    const again = createServer();
    await new Promise((resolve, reject) => {
      again.once("error", reject);
      again.listen({ host: OWN, port: other }, resolve);
    });
    await new Promise((resolve) => again.close(resolve));
  });
});
