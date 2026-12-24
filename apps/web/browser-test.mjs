import { argv } from "node:process";
import { chromium } from "playwright-core";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const p = await browser.newPage();
p.setDefaultTimeout(150000);
p.on("pageerror", (e) => console.log("Page error", e.message.slice(0, 160)));
const warnings = [];
p.on("console", (msg) => {
  if (msg.text().includes("flushSync")) warnings.push(msg.text());
});
const button = (name) => p.getByRole("button", { name, exact: true });
try {
  p.on("dialog", async (d) => {
    console.log(d.message());
    await d.dismiss();
  });
  await p.addInitScript(() => {
    globalThis.prompt = globalThis.confirm = () => {
      throw Error("Native dialogs unsupported");
    };
  });
  // Isolate the browser test from Google, Neon and real boards.
  let board = null;
  await p.routeWebSocket(/socket[.]io/, (ws) => {
    ws.send(
      "0" +
        JSON.stringify({
          sid: "fixture",
          upgrades: [],
          pingInterval: 60000,
          pingTimeout: 60000,
          maxPayload: 8000000,
        }),
    );
    ws.onMessage((raw) => {
      if (raw.startsWith("40")) return ws.send('40{"sid":"fixture"}');
      const match = /^42(\d+)(.*)$/.exec(raw);
      if (!match) return;
      const [event, payload] = JSON.parse(match[2]);
      if (event === "presentation") {
        const active = payload ? { id: "fixture", name: "Tester", slide: payload } : null;
        return ws.send("43" + match[1] + JSON.stringify([{ active }]));
      }
      if (event !== "request") return;
      const { action, data } = payload;
      let value;
      if (action === "config") value = { clientId: "fake" };
      if (action === "google") value = "test";
      if (action === "list")
        value = { name: "Tester", boards: board ? [board] : [] };
      if (action === "create")
        value = board = {
          id: "test",
          title: data.title,
          write: true,
          scene: {},
          files: {},
          links: { editor: "edit", viewer: "view" },
          people: [
            { id: "fixture", name: "Tester" },
            { id: "guest", name: "Ada" },
          ],
        };
      if (action === "open") value = board;
      if (action === "save") Object.assign(board.scene, data.patch);
      if (action === "rename") board.title = data.title;
      if (action === "trash") board = null;
      ws.send("43" + match[1] + JSON.stringify([{ value }]));
    });
  });
  await p.route("https://accounts.google.com/gsi/client", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: 'window.google={accounts:{id:{initialize({callback}){this.cb=callback},renderButton(el){const b=document.createElement("button");b.innerText="Continue with Google";b.onclick=()=>this.cb({credential:"fixture"});el.append(b)}}}}',
    }),
  );
  console.log("Opening homepage");
  await p.goto(argv[2] || "http://localhost:3000");
  await button("Turn notebook page").click();
  await p.getByText("Launch plan").waitFor();
  await p.getByRole("link", { name: "Try the demo" }).click();
  const grid = p.locator(".playboard svg");
  await grid.click();
  await button("Undo").click();
  await p.getByLabel("Practice note").fill("Demo check");
  await button("Reset").click();
  assert.equal(
    await p.getByLabel("Practice note").inputValue(),
    "Sketch a better route",
  );
  await p.setViewportSize({ width: 390, height: 844 });
  assert(
    await p
      .locator(".landing nav")
      .evaluate((e) => e.scrollWidth <= e.clientWidth),
  );
  await p.setViewportSize({ width: 1366, height: 850 });
  await p.getByRole("link", { name: "Get started" }).click();
  await button("Continue with Google").click();
  await button("＋ New board").click();
  await p.getByLabel("Board name").fill("Browser test");
  await button("Create board").click();
  await p.setViewportSize({ width: 390, height: 844 });
  await button("Collaborate · 2").waitFor();
  assert(
    await button("Collaborate · 2").evaluate(
      (el) => el.getBoundingClientRect().right <= 390,
    ),
  );
  await button("Collaborate · 2").click();
  await p.getByText(/Online now.*Ada/).waitFor();
  assert((await p.getByLabel("editor link").inputValue()).includes("key=edit"));
  await button("Close").click();
  await p.setViewportSize({ width: 1366, height: 850 });
  await button("Markdown").click();
  const markdown =
    '# Browser test\n\n```mermaid\nflowchart LR\n Web["Next.js<br/>Dashboard"] --> API --> Queue[(Redis)]\n```\n' +
    "\nParagraph for the long document.\n".repeat(255);
  await p.locator(".cardEditor textarea").fill(markdown);
  console.log("Waiting for diagram");
  await p.locator(".diagramImage").waitFor({ state: "attached" });
  assert(await p.locator(".preview").evaluate((el) => el.scrollHeight > 8000));
  await button("Save card").click();
  await p.waitForTimeout(5000);
  console.log(await p.locator(".bar").innerText());
  await button("Saved").waitFor();
  for (const lang of ["Note", "cpp", "java", "python", "go", "javascript"]) {
    await button(lang === "Note" ? "Note" : "Code").click();
    if (lang !== "Note") {
      await p.getByRole("combobox", { name: "Language" }).click();
      await p
        .getByRole("option", {
          name: {
            cpp: "C++",
            python: "Python",
            go: "Go",
            java: "Java",
            javascript: "JavaScript",
          }[lang],
          exact: true,
        })
        .click();
      const editor = p.locator(".cm-content");
      await editor.click();
      await p.keyboard.press("Tab");
      await p.keyboard.insertText("a=12");
      await p.waitForTimeout(180);
      assert((await editor.textContent()).includes("    a=12"));
    } else {
      await p.locator(".cardEditor textarea").fill("sample " + lang);
      await p.locator(".cardEditor textarea").selectText();
      await button("Bold").click();
    }
    await button("Save card").click();
    await p.locator(".cardEditor").waitFor({ state: "hidden" });
  }
  await p.waitForTimeout(1200);
  await button("Saved").waitFor();
  await p.reload();
  await p.locator(".stage canvas").first().waitFor();
  await p.waitForTimeout(3500);
  for (const format of ["kmn", "png", "pdf"]) {
    const download = p.waitForEvent("download");
    await p.getByRole("combobox", { name: "Export" }).click();
    await p
      .getByRole("option", {
        name: { kmn: "Editable board", png: "PNG image", pdf: "PDF document" }[
          format
        ],
      })
      .click();
    const bytes = await readFile(await (await download).path());
    assert(bytes.length > 200);
    if (format === "kmn") {
      const doc = JSON.parse(bytes);
      assert(doc.elements.some((e) => e.customData.kmn.text === markdown));
      assert.equal(Object.keys(doc.files).length, 7);
      assert(
        doc.elements.filter(
          (e) => e.customData.kmn.text.includes("a=12") && e.width < 240,
        ).length === 5,
      );
    }
    console.log(format, "export passed");
  }
  console.log(await p.locator(".bar").innerText());
  await button("Boards").click();
  await button("Rename").click();
  await p.getByLabel("Board name").fill("Renamed");
  await button("Save changes").click();
  await p.getByText("Renamed", { exact: true }).waitFor();
  await button("Delete").click();
  await button("Move to trash").click();
  await button("Delete").waitFor({ state: "hidden" });
  assert.deepEqual(warnings, []);
  console.log("Browser flow passed");
} finally {
  await browser.close();
}
