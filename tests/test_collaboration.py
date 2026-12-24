from queue import Queue
import pytest
import uuid


def shape():
    return dict(id="box", type="rectangle", x=1, width=100, height=80, version=1, strokeColor="blue")


def test_thread(board, connect):
    owner, bid, links = board
    guest = connect()
    key = links["editor"]
    guest.ok("open", id=bid, key=key)
    owner.ok("save", id=bid, patch={"box": shape()})
    member = owner.ok("discussion", id=bid)["members"][0]["id"]
    owner.ok("comment", id=bid, element="box", body="Check", mention=member)
    info = guest.ok("discussion", id=bid, key=key)
    root = info["posts"][0]["id"]
    assert info["alerts"][0]["reason"] == "Mention"
    guest.ok("readAlert", id=bid, key=key, alert=info["alerts"][0]["id"])
    guest.ok("comment", id=bid, key=key, thread=root, body="Done")
    guest.ok("resolve", id=bid, key=key, thread=root, resolved=True)
    assert "error" in owner.request("comment", id=bid, thread=root, body="Late")
    owner.ok("resolve", id=bid, thread=root, resolved=False)
    assert guest.ok("discussion", id=bid, key=key)["alerts"] == []
    assert owner.ok("discussion", id=bid)["alerts"][0]["reason"] == "Reply"
    new = owner.ok("newPage", id=bid, title="Other")["id"]
    assert "error" in owner.request("comment", id=bid, page=new, thread=root, body="Wrong")


@pytest.mark.parametrize("role", ["viewer", "commenter", "editor"])
def test_grants(board, connect, role):
    owner, bid, links = board
    guest = connect(False)
    name = uuid.uuid4().hex
    guest.token = guest.ok("google", credential="fixture-"+name)
    email = name+"@example.test"
    owner.ok("save", id=bid, patch={"box": shape()})
    response = owner.ok("invite", id=bid, email=email.upper(), permission=role)
    assert response["delivery"] == "Invitation sent."
    assert guest.ok("list")["boards"][0]["role"] == role
    result = guest.ok("open", id=bid)
    assert result["write"] == (role == "editor")
    assert result["comment"] == (role != "viewer")
    assert ("error" in guest.request("comment", id=bid, element="box", body="Hi")) == (role == "viewer")
    assert ("error" in guest.request("save", id=bid, patch={"box": shape()})) == (role != "editor")
    assert "error" in guest.request("permissions", id=bid)
    owner.ok("uninvite", id=bid, email=email)
    assert "error" in guest.request("open", id=bid)
    assert guest.ok("list")["boards"] == []


def test_merge_and_follow(board, connect):
    owner, bid, links = board
    guest = connect()
    key = links["editor"]
    base = {"box": shape()}
    owner.ok("save", id=bid, patch=base)
    guest.ok("open", id=bid, key=key)
    events = Queue()
    guest.socket.on("viewport", lambda sid, data: events.put(data))
    view = dict(x=30, y=-10, zoom=2)
    owner.socket.emit("viewport", view)
    assert events.get(timeout=3) == view
    owner.ok("save", id=bid, base=base, patch={"box":dict(shape(), x=60, version=2)})
    guest.ok("save", id=bid, key=key, base=base, patch={"box":dict(shape(), strokeColor="red", version=2)})
    merged = owner.ok("open", id=bid)["scene"]["box"]
    assert merged["x"] == 60 and merged["strokeColor"] == "red"
    assert merged["version"] > 2


@pytest.mark.parametrize("body", ["", "   ", "a"*4001, 42])
def test_invalid_comment(board, body):
    owner, bid, _ = board
    owner.ok("save", id=bid, patch={"box": shape()})
    assert "error" in owner.request("comment", id=bid, body=body, element="box")


def test_independent_text_edits(board, connect):
    owner, bid, links = board
    other = connect()
    text = dict(id="note", type="text", text="hello", version=1)
    base = {"note": text}
    owner.ok("save", id=bid, patch=base)
    other.ok("open", id=bid, key=links["editor"])
    owner.ok("save", id=bid, base=base, patch={"note":dict(text, text="Say hello", version=2)})
    other.ok("save", id=bid, key=links["editor"], base=base,
             patch={"note":dict(text, text="hello world", version=2)})
    assert owner.ok("open", id=bid)["scene"]["note"]["text"] == "Say hello world"
