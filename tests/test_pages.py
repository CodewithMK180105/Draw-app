import uuid
from queue import Queue
import pytest


def test_page_scene_isolation_and_search(board, connect):
    owner, key, links = board
    editor, viewer = connect(), connect()
    page = owner.ok("newPage", id=key, title="Second")["id"]
    editor.ok("open", id=key, key=links["editor"], page=page)
    viewer.ok("open", id=key, key=links["viewer"], page=page)
    received, main = Queue(), Queue()
    viewer.socket.on("patch", lambda _, patch: received.put(patch))
    owner.socket.on("patch", lambda _, patch: main.put(patch))
    patch = {"a": {"id":"a","type":"text","version":1,"text":"isolation"}}
    editor.ok("save", id=key, page=page, key=links["editor"], patch=patch)
    assert received.get(timeout=3) == patch
    assert main.empty()
    assert owner.ok("open", id=key)["scene"] == {}
    assert owner.ok("open", id=key, page=page)["scene"] == patch
    assert key in viewer.ok("search", term="isolation")
    owner.ok("renamePage", id=key, title="Overview")
    result = editor.ok("renamePage", id=key, key=links["editor"], page=page, title="Notes")
    assert [row["title"] for row in result["pages"]] == ["Overview","Notes"]


def test_page_cursor_scope(board, connect):
    owner, key, links = board
    new = owner.ok("newPage", id=key, title="Two")["id"]
    other = connect()
    other.ok("open", id=key, key=links["editor"], page=new)
    pointers = Queue()
    owner.socket.on("cursor", lambda _, data: pointers.put(data["x"]))
    other.socket.emit("cursor", {"x":1,"y":0})
    other.ok("open", id=key, key=links["editor"])
    other.socket.emit("cursor", {"x":2,"y":0})
    assert pointers.get(timeout=3) == 2


@pytest.mark.parametrize("action", ["newPage","renamePage","removeEntry","boardLink","bookmark"])
def test_viewer_navigation_read_only(board, connect, action):
    _, key, links = board
    viewer = connect()
    assert "error" in viewer.request(action, key=links["viewer"], id=key, title="Test", viewport={"x":0,"y":0,"zoom":1})


@pytest.mark.parametrize("title", [None,"","  ","a"*101])
def test_page_names(board,title):
    user, key, _ = board
    assert "error" in user.request("newPage",id=key,title=title)


@pytest.mark.parametrize("viewport", [None,{},{"x":"0","y":0,"zoom":1},{"x":0,"y":0,"zoom":0}])
def test_invalid_bookmark(board,viewport):
    user, key, _ = board
    assert "error" in user.request("bookmark",id=key,title="Here",viewport=viewport)


def test_navigation_persistence_and_link_permissions(board, connect):
    user, key, links = board
    viewer = connect()
    target = user.ok("create",title="Destination")["id"]
    try:
        viewport = {"x":-430,"y":360,"zoom":1.5}
        bookmark = user.ok("bookmark",id=key,title="Focus",viewport=viewport)["id"]
        link = user.ok("boardLink",id=key,title="Read more",target=target)["id"]
        nav = viewer.ok("open",id=key,key=links["viewer"])["pages"][0]["navigation"]
        assert nav[bookmark] == dict(viewport,kind="bookmark",title="Focus")
        assert nav[link] == {"kind":"link","title":"Read more","target":target}
        assert "error" in viewer.request("open",id=target)
        user.ok("removeEntry",id=key,entry=link)
        assert link not in user.ok("open",id=key)["pages"][0]["navigation"]
        assert "error" in user.request("boardLink",id=key,title="Self",target=key)
    finally:
        user.ok("trash",id=target)
        user.ok("purge",id=target)


@pytest.mark.parametrize("action", ["open","save","renamePage","bookmark"])
def test_unknown_page(board,action):
    user,key,_ = board
    result = user.request(action,id=key,page=str(uuid.uuid4()),title="Missing",patch={},viewport={"x":0,"y":0,"zoom":1})
    assert "error" in result
