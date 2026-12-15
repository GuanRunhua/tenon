"""Check the public demo from outside. Signs in with the public demo account and signs out again.

python3 -I scripts/demo-verify.py maintenance   every path shows the maintenance page
python3 -I scripts/demo-verify.py api           the new API: identity, reads, refused writes, isolation
python3 -I scripts/demo-verify.py site          the Admin pages, then the same API checks

The released commit is EXPECT_COMMIT, or this checkout's HEAD. A second argument replaces the public
address, for a local rehearsal.
"""

import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

BASE = (sys.argv[2] if len(sys.argv) > 2 else "https://tenon-demo.itechhub.dev").rstrip("/")
ACTOR = "de000000-0000-4000-8000-000000000001"
LOGIN = {"email": "demo@example.test", "password": "demo12345"}
failures = []


def check(name, ok, detail=""):
    print(f"{'✅' if ok else '❌'} {name}{f' · {detail}' if detail else ''}")
    if not ok:
        failures.append(name)


def call(path, body=None, cookie=None):
    headers = {"Origin": BASE, "User-Agent": "demo-verify"}
    if cookie:
        headers["Cookie"] = cookie
    if body is not None:
        headers["Content-Type"] = "application/json"
    request = urllib.request.Request(
        BASE + path, data=None if body is None else json.dumps(body).encode(), headers=headers
    )
    try:
        response = urllib.request.urlopen(request, timeout=30)
    except urllib.error.HTTPError as error:
        response = error
    except urllib.error.URLError as error:
        sys.exit(f"停止：连不上 {BASE}（{error.reason}）")
    with response:
        cookies = "; ".join(c.split(";")[0] for c in response.headers.get_all("Set-Cookie") or [])
        return response.status, response.headers, response.read().decode(errors="replace"), cookies


def parse(text):
    try:
        return json.loads(text)
    except ValueError:
        return None


def rpc(path, cookie=None, value=None):
    return call(f"/api/rpc/{path}", {} if value is None else {"json": value}, cookie)[0]


def expected_commit():
    return os.environ.get("EXPECT_COMMIT") or subprocess.run(
        ["git", "-C", str(Path(__file__).resolve().parent), "rev-parse", "HEAD"],
        capture_output=True, text=True, check=True,
    ).stdout.strip()


def settle(ready):
    """A route or domain change takes a few seconds to reach the edge. Wait until the new state
    answers three rounds in a row, about two minutes at most; the checks after this still decide."""
    streak = 0
    for _ in range(45):
        streak = streak + 1 if ready() else 0
        if streak == 3:
            return
        time.sleep(2)


def maintenance():
    paths = ["/", "/system/users", "/api", "/api/health"]
    settle(lambda: all(call(path)[0] == 503 for path in paths))
    for path in paths:
        status = call(path)[0]
        check(f"{path} shows maintenance", status == 503, f"HTTP {status}")


def api():
    commit = expected_commit()
    settle(lambda: (parse(call("/api/health")[2]) or {}).get("commit") == commit)
    status, _, text, _ = call("/api/health")
    live = (parse(text) or {}).get("commit")
    check("Health reports the released commit", status == 200 and live == commit, f"HTTP {status}, {str(live)[:12]}")
    status = rpc("account/me")
    check("Signed-out request is refused", status == 401, f"HTTP {status}")
    for path in ["/api", "/api/not-a-route"]:
        status, headers, _, _ = call(path)
        kind = headers.get("content-type", "")
        check(f"{path} is a non-HTML 404", status == 404 and "html" not in kind, f"HTTP {status} {kind[:30]}")

    visitors = []
    for _ in range(2):
        status, _, _, cookie = call("/api/auth/sign-in/email", LOGIN)
        session = parse(call("/api/auth/get-session", cookie=cookie)[2]) or {}
        visitors.append((status, cookie, session))
    (status_a, a, session_a), (status_b, b, session_b) = visitors
    ids = [(s.get("session") or {}).get("id") for s in (session_a, session_b)]
    check("Two visitors sign in separately", status_a == status_b == 200 and all(ids) and ids[0] != ids[1], f"HTTP {status_a}, {status_b}")
    check("Signed in as the demo visitor", (session_a.get("user") or {}).get("id") == ACTOR)

    for path, value in [
        ("account/me", None),
        ("user/list", {"pagination": "offset"}),
        ("role/list", {}),
        ("auditLog/list", {"pagination": "cursor"}),
        ("email/listMessages", {"pagination": "cursor"}),
    ]:
        status = rpc(path, a, value)
        check(f"Read {path}", status == 200, f"HTTP {status}")
    status = rpc("account/updateLocale", a, {"locale": "zh-CN"})
    check("Business write refused", status == 403, f"HTTP {status}")

    call("/api/auth/sign-out", {}, a)
    check("Signing out ends only that visitor", rpc("account/me", a) == 401 and rpc("account/me", b) == 200)
    call("/api/auth/sign-out", {}, b)
    check("Second visitor signs out", rpc("account/me", b) == 401)


def site():
    paths = ["/", "/sign-in", "/system/users"]
    settle(lambda: all("html" in call(path)[1].get("content-type", "") for path in paths))
    for path in paths:
        status, headers, _, _ = call(path)
        check(f"{path} serves the Admin", status == 200 and "html" in headers.get("content-type", ""), f"HTTP {status}")
    api()


mode = sys.argv[1] if len(sys.argv) > 1 else ""
if mode not in ("maintenance", "api", "site"):
    sys.exit("用法：demo-verify.py maintenance | api | site [address]")
{"maintenance": maintenance, "api": api, "site": site}[mode]()
print(f"\n{len(failures)} check(s) failed" if failures else f"\n{mode} checks passed")
sys.exit(1 if failures else 0)
