import {env} from 'node:process'
import { io } from "socket.io-client";
import assert from "node:assert/strict";
import { once } from "node:events";
const clients = [1, 2].map(() =>
  io("http://localhost:3001", {
    transports: ["websocket"],
    extraHeaders: { Origin: "http://localhost:3000" },
    reconnection: false,
  }),
);
const [a, b] = clients;
async function run(s, action, data = {}) {
  const result = await s
    .timeout(12000)
    .emitWithAck("request", { action, data: { ...data, token: s.authToken } });
  if (result.error) throw Error(result.error);
  return result.value;
}
let id;
try {
  for (const method of ["guest", "signin", "signup", "google"])
    await assert.rejects(run(a, method, { credential: "invalid" }));
  console.log("Rejected legacy and invalid authentication");
  if (!env.TEST_OWNER_TOKEN || !env.TEST_EDITOR_TOKEN) {
    console.log("Two-account test skipped. Requires two Google sessions.");
  } else {
    a.authToken = env.TEST_OWNER_TOKEN;
    b.authToken = env.TEST_EDITOR_TOKEN(
      ({ id } = await run(a, "create", { title: "Phase one smoke test" })),
    );
    const { links } = await run(a, "open", { id });
    await assert.rejects(run(b, "open", { id }), /Access denied/);
    await run(b, "open", { id, key: links.viewer });
    const patch = { test: { id: "test", type: "rectangle", version: 1 } };
    await assert.rejects(
      run(b, "save", { id, key: links.viewer, patch }),
      /Access denied/,
    );
    const seen = once(b, "patch");
    await run(a, "save", { id, patch });
    assert.deepEqual(await seen, [id, patch]);
    assert.deepEqual(
      (await run(b, "open", { id, key: links.editor })).scene,
      patch,
    );
    await run(b, "save", { id, key: links.editor, patch });
    await run(a, "revoke", { id });
    await assert.rejects(
      run(b, "open", { id, key: links.editor }),
      /Access denied/,
    );
    console.log(
      "Passed private access, viewer denial, live delivery, reload, editor writes and revocation",
    );
  }
} finally {
  if (id) await run(a, "delete", { id });
  clients.forEach((s) => s.disconnect());
}
