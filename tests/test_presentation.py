from queue import Queue
import pytest


def present(client,slide=None):
    return client.socket.call("presentation", (slide,), timeout=4)


def test_live_access_and_page_isolation(board,connect):
    host,bid,links=board
    viewer,editor=connect(),connect()
    second=host.ok("newPage",id=bid,title="Other")["id"]
    viewer.ok("open",id=bid,key=links["viewer"])
    editor.ok("open",id=bid,key=links["editor"],page=second)
    assert "error" in present(viewer,"first")
    assert present(host,"first")["active"]["slide"]=="first"
    assert present(viewer)["active"]["slide"]=="first"
    assert present(editor)["active"] is None
    editor.ok("open",id=bid,key=links["editor"])
    assert "error" in present(editor,"second")
    assert "error" in present(editor,False)
    assert "error" in present(viewer,False)
    assert present(host,False)["active"] is None
    assert present(editor,"second")["active"]["slide"]=="second"
    editor.ok("leave")
    assert present(viewer)["active"] is None


@pytest.mark.parametrize("slide",["","x"*101,"bad name",True,42,{}])
def test_invalid_slide(board,slide):
    host,_,_=board
    assert "error" in present(host,slide)
    assert present(host)["active"] is None


def test_laser_ownership_and_bounds(board,connect):
    host,bid,links=board
    viewer,other=connect(),connect()
    viewer.ok("open",id=bid,key=links["viewer"])
    other.ok("open",id=bid,key=links["editor"])
    received=Queue()
    viewer.socket.on("laser",lambda sid,slide,p:received.put((slide,p)))
    host.socket.emit("laser",{"x":0,"y":0})
    present(host,"slide")
    other.socket.emit("laser",{"x":0,"y":0})
    present(other)
    host.socket.emit("laser",{"x":-1,"y":0})
    host.socket.emit("laser",{"x":0,"y":2})
    host.socket.emit("laser",{"x":0.25,"y":0.7,"extra":23})
    assert received.get(timeout=3)==("slide",{"x":0.25,"y":0.7})
    assert host.ok("history",id=bid)["rows"]==[]
