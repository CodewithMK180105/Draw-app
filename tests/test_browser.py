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


def test_dashboard_navigation_without_editor(visitor):
    page = visitor()
    documents = []
    page.on("request", lambda req: documents.append(req.url) if req.resource_type == "document" else None)
    page.goto(WEB)
    page.get_by_text("Get started", exact=True).click()
    page.get_by_text("Continue with Google", exact=True).click()
    expect(page.locator(".boardFilters")).to_be_visible()
    assert documents == [WEB + "/"]
    assert not page.evaluate("""performance.getEntriesByType('resource')
        .some(entry => /excalidraw|codemirror/i.test(entry.name))""")


def test_home_hydration_after_theme_reload(visitor):
    page = visitor()
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
    page.emulate_media(color_scheme="light")
    response = page.goto(WEB)
    assert 'id="top"' in response.text()
    page.get_by_role("button", name="Switch to dark mode").click()
    expect(page.locator("#top .landing")).to_have_class("landing midnight")
    page.reload()
    expect(page.locator("#top .landing")).to_have_class("landing midnight")
    page.get_by_role("button", name="Switch to light mode").click()
    expect(page.locator("#top .landing")).to_have_class("landing")
    assert not [e for e in errors if re.search(r"hydrat|#418|#423", e, re.I)]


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


def test_bound_label_order_on_restore_and_patch(visitor, board):
    owner, key, links = board
    page = visitor()
    errors = []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))

    def element(kind, index, **properties):
        return dict(id=uuid.uuid4().hex, type=kind, index=index, x=100, y=100,
                    width=180, height=90, version=1, versionNonce=23, **properties)

    shape = element("ellipse", "aL")
    label = element("text", "aF", text="Review", containerId=shape["id"])
    shape["boundElements"] = [{"type": "text", "id": label["id"]}]
    lower = element("diamond", "aH")
    upper = element("rectangle", "aM")
    deleted = element("text", "aG", text="Old", isDeleted=True)
    owner.ok("save", id=key, patch={e["id"]: e for e in [upper, label, deleted, shape, lower]})
    sockets = []
    page.on("websocket", lambda ws: sockets.append(ws) if "/socket.io/" in ws.url else None)
    login(page, f"/boards/{key}#key={links['viewer']}")
    page.locator(".stage canvas").last.wait_for(timeout=90000)

    def exported():
        page.get_by_role("combobox", name="Export").click()
        with page.expect_download() as download:
            page.get_by_role("option", name="Editable board").click()
        return json.loads(download.value.path().read_text(encoding="utf-8"))["elements"]

    for version in (1, 2):
        if version == 2:
            label.update(index="aE", version=2, versionNonce=42, text="Revised")
            with sockets[-1].expect_event("framereceived", predicate=lambda frame: "Revised" in str(frame)):
                owner.ok("save", id=key, patch={label["id"]: label})
        scene = exported()
        assert [e["id"] for e in scene] == [lower["id"], shape["id"], label["id"], upper["id"]]
        assert scene[2]["text"] == label["text"]
        assert scene[2]["containerId"] == shape["id"]
        assert all(a["index"] < b["index"] for a, b in zip(scene, scene[1:]))
    assert not [e for e in errors if "fractional indices" in e.lower()]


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
    page.get_by_role("combobox", name="Sort boards").click()
    page.get_by_role("option", name="Name A–Z").click()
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







def test_workspace_organization(visitor):
    page = visitor()
    login(page)

    def click(text):
        page.get_by_role("button", name=text, exact=True).click()

    click("＋ New folder")
    page.get_by_label("Folder name").fill("Study")
    click("Create folder")
    click("＋ Subfolder")
    page.get_by_label("Folder name").fill("Data")
    click("Create folder")
    expect(page.locator(".boardFilters h2")).to_contain_text("Study / Data")
    click("＋ New board")
    page.get_by_label("Board name").fill("Exercise")
    click("Create board")
    page.locator(".bar").get_by_text("Note", exact=True).click()
    page.locator(".cardEditor textarea").fill("Dijkstra")
    click("Save card")
    expect(page.locator(".cardEditor")).to_have_count(0)
    expect(page.get_by_text("Saved", exact=True)).to_be_visible()
    click("Boards")
    expect(page.get_by_alt_text("Board preview")).to_be_visible(timeout=15000)
    expect(page.locator(".meta")).to_contain_text("Study / Data")
    click("Recent")
    click("Favorite")
    expect(page.get_by_role("button", name="Favorite", exact=True)).to_have_attribute("aria-pressed", "true")
    click("Favorites")
    click("Pin")
    expect(page.get_by_role("button", name="Unpin")).to_be_visible()
    click("Pinned")
    page.locator("summary").click()
    click("Edit labels")
    page.get_by_label("Labels separated by commas").fill("Graph, DSA")
    click("Save labels")
    expect(page.locator(".meta")).to_contain_text("#graph")
    page.locator("summary").click()
    click("Move to folder")
    page.get_by_role("combobox", name="Destination").click()
    page.get_by_role("option", name="Study", exact=True).click()
    click("Move board")
    expect(page.locator(".meta")).not_to_contain_text("Data")
    page.locator("summary").click()
    page.locator("details").get_by_text("Archive", exact=True).click()
    expect(page.locator(".cards article")).to_have_count(0)
    page.get_by_label("Search boards").fill("dijkstra")
    expect(page.locator(".cards b")).to_have_text("Exercise")
    page.locator(".views").get_by_text("Archive").click()
    page.locator("summary").click()
    click("Unarchive")
    expect(page.locator(".cards article")).to_have_count(0)
    click("My boards")
    click("Delete")
    click("Move to trash")
    expect(page.locator(".cards article")).to_have_count(0)
    click("Trash")
    click("Restore")
    expect(page.locator(".cards article")).to_have_count(0)
    click("My boards")
    expect(page.locator(".cards b")).to_have_text("Exercise")


def test_shared_library_after_revocation(visitor, board):
    owner, key, links = board
    page = visitor()
    login(page, f"/boards/{key}#key={links['viewer']}")
    page.locator(".bar").get_by_text("Boards", exact=True).click()
    page.get_by_text("Shared with me", exact=True).click()
    page.locator(".cards b").get_by_text("Research").click()
    expect(page.get_by_text("View only", exact=True)).to_be_visible()
    owner.ok("revoke", id=key)
    expect(page).to_have_url(WEB+"/boards")
    page.get_by_text("Shared with me", exact=True).click()
    expect(page.locator(".cards article")).to_have_count(0)

def open_editor(visitor):
    page = visitor()
    login(page)
    page.get_by_text("＋ New board").click()
    page.get_by_text("Create board").click()
    page.locator(".stage canvas").last.wait_for()
    return page


def contents(page):
    page.get_by_role("button", name="Pages and contents").click()
    return page.locator(".navigator")


def name_item(panel, action, title):
    panel.get_by_role("button", name=action, exact=True).click()
    panel.get_by_label("Name", exact=True).fill(title)
    panel.get_by_role("button", name="Save", exact=True).click()


def test_page_navigation(visitor):
    page = open_editor(visitor)
    panel = contents(page)
    name_item(panel, "Rename page", "Outline")
    expect(panel.get_by_text("Outline")).to_be_visible()
    name_item(panel, "Bookmark view", "Entrance")
    expect(panel.locator(".navRow", has_text="Entrance")).to_be_visible()
    name_item(panel, "New section", "Design")
    expect(panel.locator(".navRow", has_text="Design")).to_be_visible()
    panel.get_by_label("Minimap").press("ArrowRight")
    expect(page.locator(".saveState")).to_have_text("Saved")
    name_item(panel, "New page", "Draft")
    page.wait_for_url(re.compile(r"[?]page="))
    panel = contents(page)
    expect(panel.locator('[aria-current="page"]')).to_have_text("Draft")
    expect(panel.get_by_text("Design")).to_have_count(0)
    panel.locator(".navRow", has_text="Entrance").click()
    page.wait_for_url(re.compile("bookmark="))
    panel = contents(page)
    expect(panel.locator('[aria-current="page"]')).to_have_text("Outline")
    expect(panel.locator(".navRow", has_text="Design")).to_be_visible()


def test_minimap_drag_and_bookmark_reload(visitor):
    page = open_editor(visitor)
    panel = contents(page)
    overview = panel.get_by_label("Minimap")
    view = overview.locator("rect").last
    box = overview.bounding_box()
    x, y = box["x"] + box["width"]/2, box["y"] + box["height"]/2
    page.mouse.move(x, y)
    page.mouse.down()
    start = float(view.get_attribute("x"))
    page.mouse.move(x + 35, y, steps=6)
    page.mouse.up()
    page.wait_for_function("x => Number(document.querySelector('.overview rect:last-child').getAttribute('x')) > x", arg=start)
    saved = float(view.get_attribute("x"))
    assert saved > start
    name_item(panel, "Bookmark view", "Review")
    overview.press("ArrowRight")
    page.wait_for_function("x => Number(document.querySelector('.overview rect:last-child').getAttribute('x')) > x", arg=saved)
    panel.locator(".navRow", has_text="Review").click()
    expect(page).to_have_url(re.compile("bookmark="))
    page.reload()
    panel = contents(page)
    panel.get_by_label("Minimap").wait_for()
    page.wait_for_function("x => Math.abs(Number(document.querySelector('.overview rect:last-child').getAttribute('x')) - x) < 1", arg=saved, timeout=5000)
    panel.get_by_role("button", name="Remove Review").click()
    expect(page).not_to_have_url(re.compile("bookmark="))


def test_viewer_page_bookmarks_preserve_invitation(visitor, board):
    owner, key, links = board
    draft = owner.ok("newPage", id=key, title="Review page")["id"]
    mark = owner.ok("bookmark", id=key, page=draft, title="Diagram",
                    viewport={"x": 100, "y": 50, "zoom": 2})["id"]
    viewer = visitor()
    login(viewer, f"/boards/{key}#key={links['viewer']}")
    panel = contents(viewer)
    panel.locator(".navRow", has_text="Diagram").click()
    expect(viewer).to_have_url(f"{WEB}/boards/{key}?page={draft}&bookmark={mark}#key={links['viewer']}")
    panel = contents(viewer)
    expect(panel.locator('[aria-current="page"]')).to_have_text("Review page")
    expect(panel.get_by_text("New page")).to_have_count(0)
    expect(panel.get_by_role("button", name="Remove Diagram")).to_have_count(0)


def test_collapsed_export(visitor):
    page = open_editor(visitor)
    page.mouse.click(300, 290)
    for x in (380, 650):
        page.keyboard.press("r")
        page.mouse.move(x, 350)
        page.mouse.down()
        page.mouse.move(x+140, 500, steps=8)
        page.mouse.up()
    page.keyboard.press("Control+a")
    panel = contents(page)
    name_item(panel, "Group selection", "Pair")
    panel.get_by_text("Collapse", exact=True).click()
    expect(panel.get_by_text("Expand", exact=True)).to_be_visible()
    page.get_by_role("combobox", name="Export").click()
    with page.expect_download() as download:
        page.get_by_role("option", name="Editable board").click()
    objects = json.loads(download.value.path().read_text(encoding="utf-8"))["elements"]
    assert len(objects) == 2
    assert objects[0]["groupIds"] and objects[0]["groupIds"] == objects[1]["groupIds"]
    panel.get_by_text("Expand", exact=True).click()
    expect(panel.get_by_text("Collapse", exact=True)).to_be_visible()

@pytest.mark.parametrize("width", [360, 768, 1440])
def test_home_board_tour_and_faq(visitor, width):
    page = visitor(width)
    page.goto(WEB)
    page.get_by_role("navigation").get_by_text("Board tour").click()
    tour = page.locator("#tour")
    expect(tour).to_be_in_viewport()
    for label, target in [("Launch brief", ".briefSheet"), ("Signup flow", ".flowSheet"),
                          ("Release checklist", ".checkSheet")]:
        button = tour.get_by_role("button", name=re.compile(label))
        button.click()
        expect(button).to_have_attribute("aria-pressed", "true")
        expect(tour.locator(target)).to_be_in_viewport(ratio=0.99)
    tour.get_by_role("button", name=re.compile("Entire board")).click()
    expect(tour.locator(".tourBar b")).to_have_text("100%")
    page.get_by_role("button", name="Switch to dark mode").click()
    page.get_by_role("navigation").get_by_text("FAQ").click()
    question = page.locator("#faq summary").first
    question.press("Enter")
    expect(page.locator("#faq details[open] p")).to_be_visible()
    question.press("Enter")
    expect(page.locator("#faq details[open]")).to_have_count(0)
    page.get_by_text("Back to top", exact=False).click()
    expect(page.get_by_role("navigation")).to_be_in_viewport()


def test_live_discussions_and_follow(visitor, board):
    owner, bid, links = board
    owner.ok("save", id=bid, patch={"box": dict(id="box", type="rectangle", width=120, height=100,
                                               x=200, y=200, version=1, index="a0")})
    editor = visitor(name="writer")
    other = visitor(name="reader")
    login(editor, f"/boards/{bid}#key={links['editor']}")
    login(other, f"/boards/{bid}#key={links['editor']}")
    for page in (editor, other):
        page.locator(".stage canvas").last.wait_for()
        page.get_by_role("button", name="Comments").click()
    panel = editor.locator(".discussions")
    panel.get_by_role("combobox", name="Comment on object").click()
    editor.get_by_role("option", name="1. rectangle").click()
    panel.get_by_role("combobox", name="Mention participant").click()
    editor.get_by_role("option", name="@reader").click()
    panel.get_by_label("Message").fill("Please review")
    panel.get_by_role("button", name="Post", exact=True).click()
    inbox = other.locator(".discussions")
    inbox.get_by_text("Mention · Please review").click()
    inbox.get_by_role("button", name="Reply").click()
    inbox.get_by_label("Message").fill("Looks good")
    inbox.get_by_text("Send reply").click()
    expect(panel.locator(".post").last).to_contain_text("Looks good")
    panel.get_by_text("Resolve", exact=True).click()
    inbox.get_by_text("Reopen", exact=True).click()
    expect(panel.get_by_text("Resolve", exact=True)).to_be_visible()
    other.get_by_label("Close comments").click()
    other.get_by_role("button", name=re.compile("Collaborate")).click()
    other.get_by_text("Follow writer").click()
    other.get_by_text("Stop following").click()


def test_editor_panel_layout(visitor):
    page = open_editor(visitor)
    for dark in (False, True):
        if dark:
            page.get_by_role("button", name="Switch to dark mode").click()
            expect(page.locator(".km.night").first).to_be_visible()
        page.get_by_role("button", name=re.compile("Collaborate")).click()
        email = page.get_by_label("Google email")
        expect(email).to_be_visible()
        assert email.evaluate("el => parseFloat(getComputedStyle(el).borderRadius)") > 0
        panel = page.locator(".sharePanel")
        reset = panel.get_by_text("Reset links")
        close = panel.get_by_text("Close", exact=True)
        box = reset.bounding_box()
        assert close.bounding_box()["x"] >= box["x"] + box["width"] + 8
        page.set_viewport_size({"width": 390, "height": 844})
        assert panel.evaluate("el => el.scrollWidth <= el.clientWidth")
        close.click()
        page.set_viewport_size({"width": 1440, "height": 900})
        page.get_by_role("button", name="Comments").click()
        expect(page.get_by_label("Message", exact=True)).to_be_visible()
        expect(page.locator(".discussions form .primary")).to_have_css("white-space", "nowrap")
        page.get_by_label("Close comments").click()
        page.keyboard.press("/")
        field = page.get_by_label("Slash command")
        field.fill("Note")
        page.locator(".insertLine").get_by_text("Note", exact=True).click()
        page.locator(".cardEditor textarea").fill("Meeting notes")
        expect(page.locator(".cardEditor .preview")).not_to_be_in_viewport()
        size = page.get_by_label("Size", exact=True)
        size.fill("20")
        size.press("ArrowUp")
        expect(size).to_have_value("21")
        save_note(page)


def test_invitation_ui(visitor):
    page = open_editor(visitor)
    page.get_by_role("button", name=re.compile("Collaborate")).click()
    page.get_by_label("Google email").fill("reader@example.test")
    page.get_by_role("combobox", name="Access level").click()
    page.get_by_role("option", name="Commenter").click()
    page.get_by_role("button", name="Invite", exact=True).click()
    expect(page.get_by_text("Invitation sent.")).to_be_visible()
    expect(page.locator(".directAccess")).to_contain_text("reader@example.test · commenter")
    page.locator(".directAccess").get_by_text("Remove").click()
    expect(page.locator(".directAccess")).not_to_contain_text("reader@example.test")


def note_export(page):
    page.get_by_role("combobox", name="Export").click()
    with page.expect_download() as dl:
        page.get_by_role("option", name="Editable board").click()
    return json.loads(dl.value.path().read_text(encoding="utf-8"))["elements"]


def slash(page, command):
    page.keyboard.press("/")
    field = page.get_by_label("Slash command")
    field.fill(command)
    field.press("Enter")


def save_note(page):
    page.get_by_text("Save card", exact=True).click()
    expect(page.locator(".cardEditor")).to_have_count(0, timeout=15000)
    expect(page.locator(".saveState")).to_have_text("Saved")


def test_table_and_templates(visitor):
    page = open_editor(visitor)
    slash(page, "table")
    page.get_by_label("Row 1 column 1").fill("Project")
    page.get_by_text("+ Row", exact=True).click()
    page.get_by_text("+ Column", exact=True).click()
    page.get_by_label("Row 3 column 3").fill("Friday")
    page.get_by_label("Delete column 2").click()
    page.get_by_text("Save as template").click()
    page.get_by_label("Template name").fill("Sprint schedule")
    page.get_by_text("Save template", exact=True).click()
    expect(page.get_by_text("Saved to your Insert menu.")).to_be_visible()
    save_note(page)
    page.reload()
    page.locator(".stage canvas").last.wait_for()
    page.get_by_label("Insert tools and templates").click()
    page.locator(".insertLine button").filter(has_text="Sprint schedule").click()
    expect(page.get_by_label("Row 3 column 2")).to_have_value("Friday")
    page.get_by_label("Row 3 column 2").fill("Saturday")
    save_note(page)
    cards = [e["customData"]["kmn"] for e in note_export(page)]
    assert [c["rows"][2][1] for c in cards] == ["Friday", "Saturday"]


def test_checklist_sticky_equation(visitor):
    page = open_editor(visitor)
    page.get_by_role("button", name="Note", exact=True).click()
    field = page.locator(".cardEditor textarea")
    field.fill("/checklist")
    field.press("Enter")
    page.get_by_label("Item 1", exact=True).fill("Verify")
    page.get_by_text("+ Add item").click()
    page.get_by_label("Item 2", exact=True).fill("Release")
    page.get_by_label("Complete item 1").check()
    save_note(page)
    slash(page, "sticky")
    page.get_by_label("Mint", exact=True).click()
    field.fill("Hello")
    save_note(page)
    slash(page, "equation")
    field.fill(r"\frac{")
    expect(page.get_by_text("Save card", exact=True)).to_be_disabled()
    field.fill(r"\frac{a}{b} + x^2")
    expect(page.locator(".cardEditor .katex")).to_be_visible()
    save_note(page)
    cards = [e["customData"]["kmn"] for e in note_export(page)]
    assert [c["lang"] for c in cards] == ["Checklist", "Sticky", "Equation"]
    assert [v["done"] for v in cards[0]["items"]] == [True,False]
    assert cards[1]["paper"]
    assert cards[2]["text"] == r"\frac{a}{b} + x^2"


def test_import_annotate_pdf(visitor):
    page = open_editor(visitor)
    doc = page.context.new_page()
    doc.set_content('<p style="break-after:page">First</p><p>Second</p>')
    pdf = doc.pdf()
    doc.close()
    page.locator(".boardTools input[type=file]").set_input_files(
        {"name":"Notes.pdf","mimeType":"application/pdf","buffer":pdf})
    dialog = page.get_by_role("dialog", name="Import PDF")
    expect(dialog).to_contain_text("2 pages",timeout=10000)
    dialog.get_by_label("From").fill("3")
    expect(dialog.get_by_text("Insert pages")).to_be_disabled()
    dialog.get_by_label("From").fill("2")
    dialog.get_by_text("Insert pages").click()
    expect(dialog).to_have_count(0,timeout=15000)
    page.mouse.click(300,300)
    page.keyboard.press("r")
    page.mouse.move(450,300)
    page.mouse.down()
    page.mouse.move(600,450,steps=6)
    page.mouse.up()
    imported, annotation = note_export(page)
    assert imported["locked"] and imported["customData"]["pdfPage"] == 2
    assert annotation["type"] == "rectangle"


def test_invalid_pdf_and_empty_notes(visitor):
    page = open_editor(visitor)
    page.locator(".boardTools input[type=file]").set_input_files(
        {"name": "Broken.PDF", "mimeType": "application/pdf", "buffer": b"invalid document"})
    dialog = page.get_by_role("dialog", name="Import PDF")
    expect(dialog.get_by_role("alert")).to_be_visible(timeout=10000)
    dialog.get_by_text("Cancel").click()
    slash(page, "checklist")
    expect(page.get_by_text("Save card", exact=True)).to_be_disabled()
    expect(page.get_by_label("Remove item 1")).to_be_disabled()
    page.get_by_text("Cancel", exact=True).click()
    assert note_export(page) == []


def add_history_note(page, text):
    page.get_by_role("button", name="Note", exact=True).click()
    page.locator(".cardEditor textarea").fill(text)
    save_note(page)


def test_history_panel(visitor):
    page = open_editor(visitor)
    add_history_note(page, "Original")
    button = page.get_by_role("button", name="History", exact=True)
    button.click()
    panel = page.locator(".timeline")
    panel.get_by_label("Checkpoint name").fill("Milestone")
    panel.get_by_text("Save checkpoint").click()
    expect(panel.get_by_text("Milestone", exact=True)).to_be_visible()
    button.click()
    add_history_note(page, "After")
    button.click()
    panel.locator(".revision", has_text="Milestone").get_by_text("Restore", exact=True).click()
    panel.get_by_text("Confirm restore").click()
    expect(panel.locator(".revision").first).to_contain_text("Restored")
    panel.get_by_text("Board activity").click()
    expect(panel.locator(".revision").first).to_contain_text("Restored")
    button.click()
    scene = note_export(page)
    assert [item["customData"]["kmn"]["text"] for item in scene] == ["Original"]


@pytest.mark.parametrize("crash", [False, True])
def test_offline_sync_and_crash(visitor, crash):
    page = open_editor(visitor)
    url, context = page.url, page.context
    context.set_offline(True)
    expect(page.locator(".saveState")).to_contain_text("Offline", timeout=8000)
    page.get_by_role("button", name="Note", exact=True).click()
    page.locator(".cardEditor textarea").fill("Offline notes")
    page.get_by_text("Save card", exact=True).click()
    expect(page.locator(".saveState")).to_contain_text("saved locally")
    if crash:
        page.close(run_before_unload=False)
        context.set_offline(False)
        page = context.new_page()
        page.goto(url)
        expect(page.locator(".recoveryNotice")).to_contain_text("Recovered",timeout=10000)
    else:
        context.set_offline(False)
        expect(page.locator(".saveState")).to_have_text("Saved",timeout=15000)
    page.reload()
    page.locator(".stage canvas").last.wait_for()
    scene = note_export(page)
    assert [item["customData"]["kmn"]["text"] for item in scene] == ["Offline notes"]


def test_live_slides_and_laser(visitor, board):
    host,bid,links=board
    scene={}
    for n,title in enumerate(["Brief","Launch"]):
        frame="frame"+str(n)
        scene[frame]=dict(id=frame,type="frame",x=600*n,y=0,width=500,height=300,
                          version=1,index="a"+str(2*n+1),name=title)
        child="object"+str(n)
        scene[child]=dict(id=child,type="rectangle",x=600*n+40,y=40,width=120,height=140,
                          version=1,index="a"+str(2*n),frameId=frame,backgroundColor="#ff0000",fillStyle="solid")
    host.ok("save",id=bid,patch=scene)
    editor=visitor(name="speaker")
    login(editor,f"/boards/{bid}#key={links['editor']}")
    editor.get_by_role("button",name="Present",exact=True).click()
    stage=editor.locator(".showroom")
    canvas=stage.locator("canvas")
    expect(canvas).to_be_visible()
    expect(stage.locator("strong")).to_have_text("Brief")
    first_slide = canvas.element_handle()
    assert canvas.evaluate("c=>Math.abs(c.width/c.height - 5/3)<0.02")
    assert canvas.evaluate("c=>c.getContext('2d').getImageData(c.width*.2,c.height*.3,1,1).data[1]<100")
    expect(stage.get_by_label("Previous slide")).to_be_disabled()
    stage.get_by_text("Go live").click()
    expect(stage.get_by_text("Stop sharing")).to_be_visible()
    viewer=visitor(390,name="audience")
    login(viewer,f"/boards/{bid}#key={links['viewer']}")
    viewer.get_by_text("Join speaker",exact=False).click()
    audience=viewer.locator(".showroom")
    expect(audience.locator("canvas")).to_be_visible()
    assert audience.evaluate("el=>el.scrollWidth<=el.clientWidth")
    expect(audience.get_by_label("Next slide")).to_have_count(0)
    editor.keyboard.press("ArrowRight")
    expect(audience.locator("strong")).to_have_text("Launch")
    expect(stage.get_by_label("Next slide")).to_be_disabled()
    editor.keyboard.press("l")
    canvas.hover()
    expect(audience.locator(".laserDot")).to_be_visible()
    editor.keyboard.press("l")
    expect(audience.locator(".laserDot")).to_be_hidden()
    stage.get_by_text("Slides",exact=True).click()
    stage.get_by_text("1 · Brief").click()
    expect(audience.locator("strong")).to_have_text("Brief")
    expect(stage.locator("canvas")).to_be_visible()
    assert first_slide.evaluate("c=>c===document.querySelector('.slideImage canvas')")
    editor.keyboard.press("Escape")
    expect(stage).to_have_count(0)
    expect(audience).to_have_count(0)
    assert [item["id"] for item in note_export(editor)] == ["object0","frame0","object1","frame1"]


def test_presentation_empty_and_whole_page(visitor):
    page=open_editor(visitor)
    start=page.get_by_role("button",name="Present",exact=True)
    start.click()
    show=page.locator(".showroom")
    expect(show.get_by_text("Draw on this page",exact=False)).to_be_visible()
    expect(show.get_by_text("Go live")).to_have_count(0)
    show.get_by_text("Exit",exact=True).click()
    add_history_note(page,"No frames needed")
    start.click()
    expect(show.locator("canvas")).to_be_visible()
    expect(show.get_by_text("1 / 1")).to_be_visible()
    show.get_by_label("Fullscreen",exact=True).click()
    expect(show.get_by_label("Exit fullscreen")).to_be_visible()
    show.get_by_label("Exit fullscreen").click()
    show.get_by_text("Exit",exact=True).click()
    expect(page.locator(".stage canvas").last).to_be_visible()
