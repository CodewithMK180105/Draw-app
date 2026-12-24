import uuid
import pytest


def note(text, version=1):
    return {"id":"a","type":"text","text":text,"version":version}


def test_restore_and_undo_restore(board, connect):
    owner, bid, links = board
    editor = connect()
    editor.ok("open",id=bid,key=links["editor"])
    owner.ok("save", id=bid, patch={"a":note("First")})
    checkpoint = editor.ok("checkpoint", id=bid,key=links["editor"],title="Draft")["id"]
    owner.ok("save", id=bid, patch={"a":note("Next",2),"b":{"id":"b","type":"ellipse","version":1}})
    listing = owner.ok("history",id=bid)
    latest = listing["rows"][0]["id"]
    assert listing["rows"][1]["title"] == "Draft"
    result = owner.ok("restoreVersion",id=bid,version=checkpoint,revision=listing["revision"])["patch"]
    assert result["a"]["text"]=="First" and result["b"]["isDeleted"]
    assert result["a"]["version"] > 2
    new = owner.ok("history",id=bid)
    assert new["rows"][0]["kind"]=="restore"
    owner.ok("restoreVersion",id=bid,version=latest,revision=new["revision"])
    scene = editor.ok("open",id=bid,key=links["editor"])["scene"]
    assert scene["a"]["text"]=="Next" and not scene["b"]["isDeleted"]


def test_history_isolation_and_roles(board,connect):
    owner,bid,links=board
    other=connect()
    page=owner.ok("newPage",id=bid,title="New")["id"]
    checkpoint=owner.ok("checkpoint",id=bid,title="Original")["id"]
    for action in ("checkpoint","history","restoreVersion"):
        assert "error" in other.request(action,id=bid,key=links["viewer"],version=checkpoint,revision=0,title="No")
    assert "error" in other.request("restoreVersion",id=bid,key=links["editor"],version=checkpoint,revision=0)
    assert "error" in owner.request("restoreVersion",id=bid,page=page,version=checkpoint,revision=0)
    assert not owner.ok("history",id=bid,page=page)["rows"]
    owner.ok("save",id=bid,page=page,patch={"a":note("sub")})
    version=owner.ok("history",id=bid,page=page)["rows"][-1]["id"]
    owner.ok("restoreVersion",id=bid,page=page,version=version,revision=1)
    assert owner.ok("open",id=bid,page=page)["scene"]["a"]["isDeleted"]
    assert owner.ok("open",id=bid)["scene"]=={}
    activity=owner.ok("history",id=bid,activity=True)["rows"]
    assert {"newPage","edit","restore","checkpoint"} <= {v["kind"] for v in activity}
    assert all("payload" not in v for v in activity)


def test_duplicate_save_and_stale_restore(board):
    owner,bid,_=board
    checkpoint=owner.ok("checkpoint",id=bid,title="Before")["id"]
    op=str(uuid.uuid4())
    owner.ok("save",id=bid,patch={"a":note("first")},operation=op)
    owner.ok("save",id=bid,patch={"a":note("second",2)})
    owner.ok("save",id=bid,patch={"a":note("first")},operation=op)
    assert "error" in owner.request("restoreVersion",id=bid,version=checkpoint,revision=0)
    assert owner.ok("open",id=bid)["scene"]["a"]["text"]=="second"
    assert int(owner.ok("history",id=bid)["revision"])==2


def test_history_pagination_and_reconstruction(board):
    owner,bid,_=board
    for n in range(1,54):
        owner.ok("save",id=bid,patch={"a":note(str(n),n)})
    history=owner.ok("history",id=bid)
    assert history["more"] and len(history["rows"])==50
    older=owner.ok("history",id=bid,before=history["rows"][-1]["id"])
    assert len(older["rows"])==4
    target=next(v for v in history["rows"] if int(v["revision"])==35)
    restored=owner.ok("restoreVersion",id=bid,version=target["id"],revision=history["revision"])
    assert restored["patch"]["a"]["text"]=="35"


@pytest.mark.parametrize("title",["", "    ", 4, "a"*101])
def test_invalid_checkpoint(board,title):
    owner,bid,_=board
    assert "error" in owner.request("checkpoint",id=bid,title=title)
