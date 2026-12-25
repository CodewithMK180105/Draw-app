from queue import Queue
from urllib.error import HTTPError
from urllib.request import Request, urlopen
import pytest


def test_http_probes(api):
    for method in ("GET", "HEAD"):
        with urlopen(Request(api + "/health", method=method), timeout=3) as response:
            assert response.status == 200
            assert response.read() == (b"OK" if method == "GET" else b"")
    with pytest.raises(HTTPError) as error:
        urlopen(api + "/unknown", timeout=3)
    assert error.value.code == 404


@pytest.mark.parametrize("action", ["guest", "signin", "signup", "list", "create", "open", "save", "upload", "delete", "revoke"])
def test_requires_google_session(connect, action):
    assert "error" in connect(False).request(action)


@pytest.mark.parametrize("credential", ["", "invalid", "fixture-unverified", None])
def test_invalid_identity(connect, credential):
    assert "error" in connect(False).request("google", credential=credential)


@pytest.mark.parametrize("title", ["", "   ", "a"*121, None, 7, []])
def test_invalid_title(connect, title):
    client = connect()
    assert "error" in client.request("create", title=title)
    assert client.ok("list")["boards"] == []


@pytest.mark.parametrize("title", ["A", "a"*120, "📓 日本語", "  padded  "])
def test_board_lifecycle(connect, title):
    client = connect()
    key = client.ok("create", title=title)["id"]
    assert client.ok("open", id=key)["title"] == title.strip()
    client.ok("rename", id=key, title="Revised")
    assert client.ok("list")["boards"][0]["title"] == "Revised"
    client.ok("delete", id=key)
    assert "error" in client.request("open", id=key)


@pytest.mark.parametrize("role,action", [
    ("viewer", "save"), ("viewer", "upload"), ("viewer", "rename"),
    ("editor", "rename"), ("editor", "delete"), ("editor", "revoke"),
])
def test_role_limits(board, connect, role, action):
    owner, key, links = board
    member = connect()
    args = dict(id=key, key=links[role])
    view = member.ok("open", **args)
    assert view["links"] is None
    assert view["write"] == (role == "editor")
    assert "error" in member.request(action, **args, title="Modified", patch={})
    assert owner.ok("open", id=key)["title"] == "Research"


@pytest.mark.parametrize("kind", ["text", "image", "ellipse", "rectangle", "diamond", "freedraw", "arrow", "line", "frame"])
def test_sync_and_restore(board, connect, kind):
    owner, key, links = board
    editor = connect()
    editor.ok("open", id=key, key=links["editor"])
    changes = Queue()
    editor.socket.on("patch", lambda room, patch: changes.put((room, patch)))
    patch = {"a": {"id": "a", "version": 1, "type": kind}}
    owner.ok("save", id=key, patch=patch)
    assert changes.get(timeout=3) == (key, patch)
    second = {"b": {"id": "b", "version": 1, "type": "text"}}
    editor.ok("save", id=key, key=links["editor"], patch=second)
    assert owner.ok("open", id=key)["scene"] == {**patch, **second}


@pytest.mark.parametrize("patch", [None, [], "bad", {"a": {}}, {"a":{"id":"b","type":"text","version":1}}, {"a":{"id":"a","type":"unknown","version":1}}, {"a":{"id":"a","type":"line","version":-1}}])
def test_invalid_patch_is_atomic(board, patch):
    owner, key, _ = board
    assert "error" in owner.request("save", id=key, patch=patch)
    assert owner.ok("open", id=key)["scene"] == {}


def test_privacy_and_revocation(board, connect):
    owner, key, links = board
    other = connect()
    assert other.ok("list")["boards"] == []
    assert "error" in other.request("open", id=key)
    other.ok("open", id=key, key=links["viewer"])
    owner.ok("revoke", id=key)
    for old in links.values():
        assert "error" in other.request("open", id=key, key=old)


@pytest.mark.parametrize("data", ["", "data:text/plain;base64,AA==", "data:image/svg+xml;base64,AA=="])
def test_invalid_upload(board, data):
    owner, key, _ = board
    assert "error" in owner.request("upload", id=key, file={"id":"pic","dataURL":data})
    assert owner.ok("open", id=key)["files"] == {}


def test_cursor_presence_and_departure(board, connect):
    owner, key, links = board
    guest = connect()
    left, cursors = Queue(), Queue()
    owner.socket.on("departed", left.put)
    owner.socket.on("cursor", lambda sid, pointer: cursors.put((sid, pointer)))
    users = guest.ok("open", id=key, key=links["editor"])["people"]
    assert len(users) == 2
    guest.socket.emit("cursor", {"x": 0, "y": -18.5})
    sid, pointer = cursors.get(timeout=3)
    assert pointer["x"] == 0 and pointer["y"] == -18.5
    guest.ok("leave")
    assert left.get(timeout=3) == sid


def test_reconnect_and_delete_marker(board, connect):
    owner, key, _ = board
    patch = {"shape": {"id": "shape", "type": "diamond", "version": 1}}
    owner.ok("save", id=key, patch=patch)
    token = owner.token
    owner.socket.disconnect()
    replacement = connect(False)
    replacement.token = token
    assert replacement.ok("open", id=key)["scene"] == patch
    patch["shape"].update(isDeleted=True, version=2)
    replacement.ok("save", id=key, patch=patch)
    assert replacement.ok("open", id=key)["scene"] == patch
    owner.socket = replacement.socket


def test_uploaded_asset_persists(board):
    owner, key, _ = board
    pixel = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4//8/AwAI/AL+KDvMlwAAAABJRU5ErkJggg=="
    file = {"id":"pic", "mimeType":"image/png", "dataURL":"data:image/png;base64,"+pixel}
    asset = owner.ok("upload", id=key, file=file)
    assert asset["dataURL"].startswith("https://")
    assert owner.ok("open", id=key)["files"]["pic"] == asset


def test_concurrent_different_edits(board, connect):
    from concurrent.futures import ThreadPoolExecutor
    owner, key, links = board
    editor = connect()
    patches = [{i: {"id":i,"type":"rectangle","version":1}} for i in ("first","second")]
    with ThreadPoolExecutor(2) as workers:
        a = workers.submit(owner.ok, "save", id=key, patch=patches[0])
        b = workers.submit(editor.ok, "save", id=key, patch=patches[1], key=links["editor"])
        a.result()
        b.result()
    assert owner.ok("open", id=key)["scene"] == {**patches[0], **patches[1]}
