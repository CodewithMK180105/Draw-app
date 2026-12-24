// Store unsent edits only. Never persist session tokens or invitation keys.
let database;
function open() {
  if (!database)
    database = new Promise((resolve, reject) => {
      const req = indexedDB.open("kmn-recovery", 1);
      req.onupgradeneeded = () =>
        req.result
          .createObjectStore("drafts", { keyPath: "operation" })
          .createIndex("scope", "scope");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  return database;
}
async function transaction(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("drafts", mode);
    const req = fn(tx.objectStore("drafts"));
    tx.oncomplete = () => resolve(req.result);
    tx.onabort = () => reject(tx.error);
  });
}
const tab = crypto.randomUUID();
const scope = (board) => [board.accountId, board.id, board.page].join("/");
export function storeDraft(board, batch) {
  if (!board.accountId) return Promise.resolve();
  return transaction("readwrite", (s) =>
    s.put({ ...batch, scope: scope(board), tab }),
  );
}
export function forget(operation) {
  return transaction("readwrite", (s) => s.delete(operation));
}

// An active tab owns its drafts. On a crash the browser releases its lock.
if (globalThis.document && navigator.locks) {
  navigator.locks.request(
    "kmn-" + tab,
    () =>
      new Promise((resolve) =>
        globalThis.addEventListener("pagehide", () => resolve(), { once: true }),
      ),
  );
}
export async function recover(board, request) {
  if (!board.accountId || !board.write) return board;
  const rows = await transaction("readonly", (s) =>
    s.index("scope").getAll(scope(board)),
  );
  if (!rows.length) return board;
  const locks = navigator.locks ? await navigator.locks.query() : null;
  const { id, page, key } = board;
  const call = (action, params) =>
    request(action, { id, page, key, ...params });
  let recovered = false;
  for (const row of rows.sort((a, b) => a.created - b.created)) {
    if (row.tab !== tab && locks?.held.some((l) => l.name === "kmn-" + row.tab))
      continue;
    for (const file of row.files)
      if (!board.files[file.id]) {
        board.files[file.id] = await call("upload", { file });
      }
    const { operation, patch, base } = row;
    await call("save", { operation, patch, base });
    await forget(operation);
    recovered = true;
  }
  return recovered ? { ...board, ...(await call("open")), recovered } : board;
}
