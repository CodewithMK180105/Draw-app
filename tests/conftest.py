import os
import socket
import subprocess
import time
import uuid
from pathlib import Path

import pytest
import socketio

ROOT = Path(__file__).resolve().parents[1]
WEB = os.getenv("TEST_WEB_URL", "http://localhost:3188")


@pytest.fixture(scope="session")
def api():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    proc = subprocess.Popen(
        ["node", "apps/http-backend/test-api.mjs"], cwd=ROOT,
        env={**os.environ, "API_HOST": "127.0.0.1", "PORT": str(port), "API_PORT": "0", "WEB_ORIGIN": WEB},
    )
    try:
        for _ in range(300):
            assert proc.poll() is None, "Test API stopped during startup"
            try:
                with socket.create_connection(("127.0.0.1", port), timeout=.2):
                    break
            except OSError:
                time.sleep(.1)
        else:
            pytest.fail("Test API failed to start")
        yield f"http://127.0.0.1:{port}"
    finally:
        proc.terminate()
        proc.wait(timeout=10)


class Session:
    def __init__(self, url):
        self.socket = socketio.Client(reconnection=False, websocket_extra_options={"origin": WEB})
        self.socket.connect(url, transports=["websocket"])
        self.token = None

    def request(self, action, **values):
        return self.socket.call("request", {"action": action, "data": {"token": self.token, **values}}, timeout=6)

    def ok(self, action, **values):
        response = self.request(action, **values)
        assert "error" not in response, response
        return response.get("value")


@pytest.fixture(scope="session")
def identities(api):
    client = Session(api)
    try:
        return [client.ok("google", credential="fixture-" + uuid.uuid4().hex) for _ in range(3)]
    finally:
        client.socket.disconnect()


@pytest.fixture
def connect(api, identities):
    clients = []

    def new(login=True):
        client = Session(api)
        clients.append(client)
        if login:
            client.token = identities[len(clients)-1]
        return client
    yield new
    for client in clients:
        client.socket.disconnect()


@pytest.fixture
def board(connect):
    owner = connect()
    board_id = owner.ok("create", title="Research")["id"]
    links = owner.ok("open", id=board_id)["links"]
    yield owner, board_id, links
    owner.ok("delete", id=board_id)


@pytest.fixture(scope="session")
def web_server():
    if os.getenv("TEST_WEB_URL"):
        yield
        return
    proc = subprocess.Popen(["node", "node_modules/next/dist/bin/next", "start", "-p", "3188", "-H", "127.0.0.1"], cwd=ROOT / "apps/web")
    try:
        for _ in range(200):
            assert proc.poll() is None, "Build the web app before running browser tests"
            try:
                with socket.create_connection(("127.0.0.1", 3188), timeout=.2):
                    break
            except OSError:
                time.sleep(.1)
        else:
            pytest.fail("Web server failed to start")
        yield
    finally:
        proc.terminate()
        proc.wait(timeout=10)
