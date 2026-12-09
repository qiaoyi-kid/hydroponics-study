"""Verify the standalone server behind an HTTPS reverse proxy using loopback only."""
import json
import os
import subprocess
import urllib.request
import uuid
from pathlib import Path

root = Path(__file__).resolve().parents[1]
data = root / ".local/hosting-check"
data.mkdir(parents=True, exist_ok=True)
environment = os.environ.copy()
environment.update(
    PORT="0", BIND_HOST="127.0.0.1",
    PUBLIC_ORIGIN="https://study.example.edu.cn",
    STUDY_DATABASE=str(data / "check.sqlite3"),
    STUDY_KEY_FILE=str(data / "admin-key.txt"),
)
opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
participant_id = "HOST-" + uuid.uuid4().hex[:12].upper()


def launch():
    process = subprocess.Popen(
        ["node", "server.mjs"], cwd=root, env=environment,
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
        creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
    )
    url = process.stdout.readline().strip()
    if not url.startswith("http://127.0.0.1:"):
        process.terminate()
        raise RuntimeError("Standalone server did not start.")
    return process, url


def call(url, path, body=None, cookie=""):
    request = urllib.request.Request(
        url + path,
        None if body is None else json.dumps(body).encode(),
        {"Origin": "https://study.example.edu.cn", "Cookie": cookie,
         "Content-Type": "application/json"},
    )
    return opener.open(request, timeout=10)


process, url = launch()
try:
    with call(url, "/") as response:
        assert b"./app.js" in response.read()
    with call(url, "/config.js") as response:
        assert b"apiBase: ''" in response.read()
    with call(url, "/api/assign", {"id": participant_id, "consent": True}) as response:
        cookie = response.headers["Set-Cookie"]
        assert "Secure" in cookie
        cookie = cookie.split(";")[0]
        assert json.load(response)["status"] == "ready"
finally:
    process.terminate()
    process.wait()

process, url = launch()
try:
    with call(url, "/api/state", cookie=cookie) as response:
        assert json.load(response)["id"] == participant_id
    key = (data / "admin-key.txt").read_text().strip()
    with call(url, "/api/admin/login", {"key": key}) as response:
        admin_cookie = response.headers["Set-Cookie"].split(";")[0]
    with call(url, "/api/admin/export", cookie=admin_cookie) as response:
        assert participant_id.encode() in response.read()
finally:
    process.terminate()
    process.wait()
print("PASS: same-origin frontend/API, HTTPS proxy origin, secure cookie, restart persistence and CSV export.")
