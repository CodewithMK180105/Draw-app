import json
import re
import subprocess
import uuid
import pytest
from playwright.sync_api import sync_playwright, expect
from conftest import ROOT, WEB


@pytest.fixture(scope="session")
def browser(web_server):
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome")
        yield browser
        browser.close()


@pytest.fixture
def visitor(browser, api):
    contexts = []

    def make(width=1280, name=None):
        ctx = browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce")
        contexts.append(ctx)
        # Redirect only the application's Socket.IO connection to the isolated API.
        ctx.add_init_script("""
        const NativeSocket=window.WebSocket;
        window.WebSocket=class extends NativeSocket {
          constructor(url,...args) {
            const endpoint=new URL(url);
            if(endpoint.pathname==='/socket.io/') {
              endpoint.protocol='ws:';
              endpoint.host=HOST;
            }
            super(endpoint.href,...args);
          }
        };
        """.replace("HOST", json.dumps(api.split("//")[1])))
        subject = "fixture-" + (name or uuid.uuid4().hex)
        ctx.route("https://accounts.google.com/gsi/client", lambda route: route.fulfill(
            content_type="application/javascript", body="""
            window.google={accounts:{id:{
              initialize({callback}){this.cb=callback},
              renderButton(el){const b=document.createElement("button");
                b.innerText="Continue with Google";
                b.onclick=()=>this.cb({credential:SUBJECT});el.append(b)}
            }}}
            """.replace("SUBJECT", json.dumps(subject))))
        page = ctx.new_page()
        page.set_default_timeout(15000)
        return page

    yield make
    for ctx in contexts:
        ctx.close()


def login(page, path="/boards"):
    page.goto(WEB + path)
    page.get_by_text("Continue with Google", exact=True).click()


@pytest.mark.parametrize("width", [360, 390, 768, 1440])
def test_theme_and_layout(visitor, width):
    page = visitor(width)
    page.goto(WEB)
    toggle = page.get_by_role("button", name="Switch to dark mode")
    toggle.click()
    expect(page.locator(".landing")).to_have_class(re.compile("midnight"))
    page.reload()
    expect(page.get_by_role("button", name="Switch to light mode")).to_be_visible()
    page.get_by_text("Get started", exact=True).click()
    expect(page).to_have_url(WEB+"/boards")
    expect(page.locator(".km")).to_have_class("km night")
    page.get_by_text("Continue with Google", exact=True).click()
    expect(page.get_by_text("My boards", exact=False).first).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    page.get_by_role("button", name="Switch to light mode").click()
    expect(page.locator(".km")).to_have_class("km")


def test_legacy_dashboard_and_signed_out_flow(visitor):
    page = visitor()
    page.goto(WEB+"/#boards")
    expect(page).to_have_url(WEB+"/boards")
    assert not page.locator("input[type=password]").count()
    page.get_by_text("Continue with Google", exact=True).click()
    page.get_by_text("Sign out").click()
    expect(page).to_have_url(WEB+"/")
    page.goto(WEB+"/boards")
    expect(page.get_by_text("Continue with Google")).to_be_visible()


def test_board_form_cancel_search_and_reopen(visitor):
    page = visitor()
    login(page)
    page.get_by_text("＋ New board").click()
    field = page.get_by_label("Board name")
    field.fill("  ")
    expect(page.get_by_text("Create board", exact=True)).to_be_disabled()
    field.press("Escape")
    expect(page.get_by_role("dialog")).to_have_count(0)
    page.get_by_text("＋ New board").click()
    field.fill("Field notes")
    field.press("Enter")
    expect(page).to_have_url(re.compile(r"/boards/[a-f0-9-]+$"))
    url = page.url
    page.locator(".bar").get_by_text("Boards", exact=True).click()
    page.get_by_label("Search boards").fill("absent")
    expect(page.get_by_text("No matching boards.", exact=False)).to_be_visible()
    page.get_by_text("Clear search").click()
    page.get_by_text("Field notes").click()
    expect(page).to_have_url(url)


def test_two_sessions_and_old_invitation(visitor, board):
    owner, key, links = board
    editor, viewer = visitor(), visitor()
    login(editor, f"/boards/{key}#key={links['editor']}")
    login(viewer, f"/#id={key}&key={links['viewer']}")
    expect(viewer).to_have_url(f"{WEB}/boards/{key}#key={links['viewer']}")
    expect(viewer.get_by_text("View only", exact=True)).to_be_visible()
    expect(viewer.locator(".boardTools").get_by_text("Code", exact=True)).to_have_count(0)
    expect(editor.get_by_text("Collaborate · 3")).to_be_visible()
    editor.locator(".boardTools").get_by_text("Note", exact=True).click()
    editor.locator(".cardEditor textarea").fill("Shared text")
    editor.get_by_text("Save card", exact=True).click()
    expect(editor.locator(".cardEditor")).to_have_count(0)
    expect(editor.get_by_text("Saved", exact=True)).to_be_visible()
    viewer.get_by_role("combobox", name="Export").click()
    with viewer.expect_download() as dl:
        viewer.get_by_role("option", name="Editable board").click()
    assert "Shared text" in dl.value.path().read_text(encoding="utf-8")


def test_phase_one_editor_and_exports(web_server):
    subprocess.run(["node", "apps/web/browser-test.mjs", WEB], cwd=ROOT, check=True, timeout=300)



def test_sort_search_and_session_restore(visitor, connect):
    user = connect()
    for title in ["Alpha", "Zebra"]:
        user.ok("create", title=title)
    page = visitor()
    page.add_init_script("localStorage.kmn=" + json.dumps(user.token))
    page.goto(WEB + "/boards")
    titles = page.locator(".cards article b")
    expect(titles.first).to_have_text("Zebra")
    page.get_by_label("Sort boards").select_option("name")
    expect(titles.first).to_have_text("Alpha")
    page.get_by_label("Search boards").fill("  ZEB ")
    expect(titles).to_have_text(["Zebra"])
    for board in user.ok("list")["boards"]:
        user.ok("delete", id=board["id"])


def test_drawing_undo_redo_and_import(visitor):
    page = visitor()
    login(page)
    page.get_by_text("＋ New board").click()
    page.get_by_text("Create board").click()
    canvas = page.locator(".stage canvas").last
    canvas.wait_for()
    page.mouse.click(300, 290)
    page.keyboard.press("r")
    page.mouse.move(380, 350)
    page.mouse.down()
    page.mouse.move(590, 500, steps=8)
    page.mouse.up()

    def scene():
        page.get_by_role("combobox", name="Export").click()
        with page.expect_download() as download:
            page.get_by_role("option", name="Editable board").click()
        return json.loads(download.value.path().read_text(encoding="utf-8"))

    first = scene()
    assert first["elements"][0]["type"] == "rectangle"
    page.locator('.stage button[aria-label^="Undo"],.stage button[title^="Undo"]').first.click(timeout=4000)
    assert not scene()["elements"]
    page.locator('.stage button[aria-label^="Redo"],.stage button[title^="Redo"]').first.click(timeout=4000)
    assert scene()["elements"][0]["type"] == "rectangle"
    upload = page.locator(".boardTools input[type=file]")
    page.once("dialog", lambda dialog: dialog.accept())
    upload.set_input_files({"name":"drawing.kmn","mimeType":"application/json","buffer":json.dumps(first).encode()})
    expect(page.get_by_text("Saved", exact=True)).to_be_visible()
    assert scene()["elements"][0]["id"] == first["elements"][0]["id"]
    upload.set_input_files({"name":"example.PY","mimeType":"text/plain","buffer":b"print(42)"})
    expect(page.locator(".cm-content")).to_contain_text("print(42)")
    page.get_by_text("Cancel", exact=True).click()
    upload.set_input_files({"name":"notes.md","mimeType":"text/markdown","buffer":b"# Notes"})
    expect(page.locator(".preview h1")).to_have_text("Notes")





