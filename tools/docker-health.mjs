/*
 * The Docker image's HEALTHCHECK (unit S41): healthy when both desks answer, asked the way a person
 * reaches them, through the forwarder on the container's own address (tools/docker-forward.mjs).
 * So it is healthy once the examples are in and the two addresses are printed, not before.
 */
import { request } from "node:http";
import { ownAddresses } from "./docker-forward.mjs";

const DESKS = [
  { name: "Ash", port: 4510 },
  { name: "Bob", port: 4511 },
];

/** The desk's answer to GET /api/state, through the forwarder: its status, or the error's words. */
function ask(address, port) {
  return new Promise((resolve) => {
    const asked = request(
      {
        host: address,
        port,
        path: "/api/state",
        // The desk answers pages of its own machine only; a browser on the host says this.
        headers: { host: `127.0.0.1:${port}` },
        timeout: 4000,
      },
      (answer) => {
        answer.resume();
        resolve(answer.statusCode === 200 ? null : `answered ${answer.statusCode}`);
      },
    );
    asked.on("timeout", () => asked.destroy(new Error("did not answer in time")));
    asked.on("error", (error) => resolve(error.message));
    asked.end();
  });
}

const [address] = ownAddresses();
if (!address) {
  console.error("The container has no address of its own.");
  process.exit(1);
}
const wrong = [];
for (const desk of DESKS) {
  const problem = await ask(address, desk.port);
  if (problem) wrong.push(`${desk.name}'s desk (${desk.port}): ${problem}`);
}
if (wrong.length > 0) {
  console.error(wrong.join("\n"));
  process.exit(1);
}
console.log("Both desks answer.");
