import pytest


def test_folder_tree_and_privacy(board, connect):
    owner, key, _ = board
    other = connect()
    root = owner.ok("newFolder", title="Course")["id"]
    sub = owner.ok("newFolder", title="Unit", parent=root)["id"]
    assert not other.ok("list")["folders"]
    for action in ("renameFolder", "removeFolder", "newFolder"):
        assert "error" in other.request(action, id=root, parent=root, title="Other")
    assert "error" in owner.request("removeFolder", id=root)
    owner.ok("organize", id=key, field="folder", value=sub)
    assert owner.ok("list")["boards"][0]["folder"] == sub
    owner.ok("renameFolder", id=sub, title="Chapter")
    assert any(f["title"] == "Chapter" for f in owner.ok("list")["folders"])
    owner.ok("removeFolder", id=sub)
    assert owner.ok("list")["boards"][0]["folder"] is None
    owner.ok("removeFolder", id=root)


@pytest.mark.parametrize("field,value", [
    ("tags", [""]), ("tags", ["a"]*21), ("tags", ["x"*41]), ("tags", "abc"),
    ("favorite", 1), ("pinned", "false"), ("archived", None), ("owner", True)
])
def test_metadata_validation(board, field, value):
    owner, key, _ = board
    assert "error" in owner.request("organize", id=key, field=field, value=value)


def test_personal_organization_and_shared_access(board, connect):
    owner, key, links = board
    other = connect()
    folder = other.ok("newFolder", title="Mine")["id"]
    assert "error" in owner.request("organize", id=key, field="folder", value=folder)
    assert "error" in other.request("organize", id=key, field="pinned", value=True)
    assert "error" in other.request("preview", id=key)
    other.ok("open", id=key, key=links["viewer"])
    for field in ("favorite", "pinned", "archived"):
        other.ok("organize", id=key, field=field, value=True)
    other.ok("organize", id=key, field="tags", value=[" JS ", "js", "Web"])
    saved = other.ok("list")["boards"][0]
    assert saved["tags"] == ["js", "web"]
    assert saved["favorite"] and saved["pinned"] and saved["archived"]
    assert saved["opened"] and saved["role"] == "viewer"
    assert not owner.ok("list")["boards"][0]["favorite"]
    owner.ok("revoke", id=key)
    assert other.ok("list")["boards"] == []
    assert "error" in other.request("preview", id=key)


def test_trash_restore_and_purge(connect):
    owner, other = connect(), connect()
    key = owner.ok("create", title="Restore")["id"]
    links = owner.ok("open", id=key)["links"]
    patch = {"a":{"id":"a","type":"text","version":1,"text":"keep this"}}
    owner.ok("save", id=key, patch=patch)
    other.ok("open", id=key, key=links["editor"])
    assert "error" in owner.request("purge", id=key)
    owner.ok("delete", id=key)
    assert owner.ok("list")["trash"][0]["id"] == key
    assert not other.ok("list")["boards"]
    for action in ("restore", "purge", "open", "save"):
        assert "error" in other.request(action, id=key, key=links["editor"], patch=patch)
    owner.ok("restore", id=key)
    assert "error" in other.request("open", id=key, key=links["editor"])
    assert owner.ok("open", id=key)["scene"] == patch
    owner.ok("delete", id=key)
    owner.ok("purge", id=key)
    assert "error" in owner.request("restore", id=key)


def test_search_access_and_deleted_text(board, connect):
    owner, key, links = board
    other = connect()
    patch = {"a":{"id":"a","type":"text","version":1,"text":"Hello"},
             "b":{"id":"b","type":"image","version":1,"customData":{"kmn":{"text":"SELECT 42"}}},
             "c":{"id":"c","type":"text","version":1,"text":"removed","isDeleted":True}}
    owner.ok("save", id=key, patch=patch)
    assert owner.ok("search", term="hello") == [key]
    assert owner.ok("search", term="removed") == []
    assert other.ok("search", term="select") == []
    other.ok("open", id=key, key=links["viewer"])
    assert other.ok("search", term="select") == [key]
    assert other.ok("preview", id=key)["scene"] == patch
    owner.ok("revoke", id=key)
    assert other.ok("search", term="select") == []


def test_create_in_inaccessible_folder_is_atomic(connect):
    owner, other = connect(), connect()
    folder = owner.ok("newFolder", title="Private")["id"]
    assert "error" in other.request("create", title="New", folder=folder)
    assert other.ok("list")["boards"] == []
    owner.ok("removeFolder", id=folder)


def test_restore_preserves_private_settings(board):
    owner, key, _ = board
    owner.ok("organize", id=key, field="favorite", value=True)
    owner.ok("trash", id=key)
    assert owner.ok("list")["boards"] == []
    assert "error" in owner.request("save", id=key, patch={})
    owner.ok("restore", id=key)
    assert owner.ok("list")["boards"][0]["favorite"]
