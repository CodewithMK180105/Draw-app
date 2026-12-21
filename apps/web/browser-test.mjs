import { chromium } from "playwright-core";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const p = await browser.newPage();
p.setDefaultTimeout(60000);
p.on("pageerror", (e) => console.log("Page error", e.message.slice(0, 160)));
const button = (name) => p.getByRole("button", { name, exact: true });
try {
  await p.addInitScript(() => {
    globalThis.prompt = globalThis.confirm = () => {
      throw Error("Native dialogs unsupported");
    };
  });
  await p.goto("http://localhost:3000");
  await button("Continue as guest →").click();
  await button("＋ New board").click();
  await p.getByLabel("Board name").fill("Browser test");
  await button("Create board").click();
  await button("Markdown").click();
  await p.locator(".cardEditor textarea").fill("# Browser test");
  await button("Save card").click();
  await p.waitForTimeout(5000);
  console.log(await p.locator(".bar").innerText());
  await button("Saved").waitFor();
  for (const lang of ["Note", "cpp", "java", "python", "go", "javascript"]) {
    await button(lang === "Note" ? "＋ Note" : "‹/› Code").click();
    await p.locator(".cardEditor select").first().selectOption(lang);
    await p.locator(".cardEditor textarea").fill("sample " + lang);
    if (lang === "Note") {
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
    await p.locator(".bar select").selectOption(format);
    const bytes = await readFile(await (await download).path());
    assert(bytes.length > 200);
    if (format === "kmn") {
      const doc = JSON.parse(bytes);
      assert(
        doc.elements.some((e) => e.customData.kmn.text === "# Browser test"),
      );
      assert.equal(Object.keys(doc.files).length, 7);
    }
    console.log(format, "export passed");
  }
  console.log(await p.locator(".bar").innerText());
  await button("← Boards").click();
  await button("Rename").click();
  await p.getByLabel("Board name").fill("Renamed");
  await button("Save changes").click();
  await p.getByText("Renamed", { exact: true }).waitFor();
  await button("Delete").click();
  await button("Delete permanently").click();
  await button("Delete").waitFor({ state: "hidden" });
  console.log("Browser flow passed");
} finally {
  await browser.close();
}
