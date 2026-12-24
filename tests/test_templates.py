import pytest


def test_private_templates(connect):
    owner, other = connect(), connect()
    card = dict(lang="Sticky", text="Private", id="source")
    new = owner.ok("saveTemplate",title="My sticky",card=card)
    try:
        assert not any(t["id"] == new["id"] for t in other.ok("templates"))
        assert "error" in other.request("deleteTemplate",id=new["id"])
        saved = next(t for t in owner.ok("templates") if t["id"] == new["id"])
        assert saved["card"] == {"lang":"Sticky","text":"Private"}
    finally:
        owner.ok("deleteTemplate",id=new["id"])


@pytest.mark.parametrize("title,text", [(" ", "Hi"),("x"*81,"Hi"),("Test","  "),("Test","x"*1000001)])
def test_invalid_templates(connect,title,text):
    assert "error" in connect().request("saveTemplate",title=title,card=dict(lang="Note",text=text))


def test_library_components_are_personal(board, connect):
    owner, bid, links = board
    other = connect()
    component = dict(id="unit", status="unpublished", created=1,
                     elements=[dict(id="shape", type="rectangle", width=20, height=20)])
    second = owner.ok("create",title="Second")["id"]
    try:
        owner.ok("saveComponents", items=[component])
        assert owner.ok("open",id=second)["components"] == [component]
        assert other.ok("open",id=bid,key=links["editor"])["components"] == []
        assert "error" in owner.request("saveComponents",items=[{"id":"empty","elements":[]}])
        assert owner.ok("open",id=bid)["components"] == [component]
    finally:
        owner.ok("saveComponents", items=[])
        owner.ok("delete",id=second)
