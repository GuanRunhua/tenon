"""Point the demo's three public entries at a Worker: the custom domain and the /api and /api/* routes.

python3 -I scripts/demo-cutover.py status
python3 -I scripts/demo-cutover.py maintenance   all three -> the maintenance page (also the only rollback)
python3 -I scripts/demo-cutover.py api           /api and /api/* -> the new API
python3 -I scripts/demo-cutover.py admin         the domain -> the new Admin, which reopens the site

Reads CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID from the environment. Re-running a command is
safe. No other hostname is touched, and the token is never printed.
"""

import json
import os
import sys
import urllib.error
import urllib.request

API = "https://api.cloudflare.com/client/v4"
ZONE = "itechhub.dev"
HOST = f"tenon-demo.{ZONE}"
ROUTES = [f"{HOST}/api", f"{HOST}/api/*"]
TARGETS = {
    "maintenance": {"worker": "tenon-demo-maintenance", "domain": True, "routes": ROUTES},
    "api": {"worker": "tenon-demo-api", "domain": False, "routes": ROUTES},
    "admin": {"worker": "tenon-demo-admin", "domain": True, "routes": []},
}
TOKEN = os.environ.get("CLOUDFLARE_API_TOKEN", "")
ACCOUNT = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "")


def call(method, path, body=None):
    request = urllib.request.Request(
        API + path,
        data=None if body is None else json.dumps(body).encode(),
        method=method,
        headers={
            "Authorization": f"Bearer {TOKEN}",
            "Content-Type": "application/json",
            "User-Agent": "demo-cutover",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return json.load(response)["result"]
    except urllib.error.HTTPError as error:
        try:
            reason = "; ".join(item["message"] for item in json.load(error)["errors"])
        except (ValueError, KeyError):
            reason = error.reason
        sys.exit(f"停止：{method} {path.split('?')[0]} 返回 HTTP {error.code} {reason}")
    except urllib.error.URLError as error:
        sys.exit(f"停止：{method} {path.split('?')[0]} 网络错误 {error.reason}")


def read(zone_id):
    routes = {r["pattern"]: r for r in call("GET", f"/zones/{zone_id}/workers/routes")}
    domains = call("GET", f"/accounts/{ACCOUNT}/workers/domains?hostname={HOST}")
    service = next((d["service"] for d in domains if d["hostname"] == HOST), None)
    return service, routes


def show(zone_id):
    service, routes = read(zone_id)
    print(f"  域名 {HOST:<34} -> {service or '(未绑定)'}")
    for pattern in ROUTES:
        print(f"  路由 {pattern:<34} -> {routes.get(pattern, {}).get('script') or '(无)'}")


def main(command):
    if command != "status" and command not in TARGETS:
        sys.exit("用法：demo-cutover.py status | maintenance | api | admin")
    if not TOKEN or not ACCOUNT:
        sys.exit("停止：需要环境变量 CLOUDFLARE_API_TOKEN 和 CLOUDFLARE_ACCOUNT_ID")
    zone_id = call("GET", f"/zones?name={ZONE}")[0]["id"]
    if command != "status":
        target = TARGETS[command]
        worker = target["worker"]
        service, routes = read(zone_id)
        # Routes first: they win over the domain, so /api never falls through while the domain moves.
        for pattern in target["routes"]:
            existing = routes.get(pattern)
            body = {"pattern": pattern, "script": worker}
            if existing is None:
                call("POST", f"/zones/{zone_id}/workers/routes", body)
            elif existing.get("script") != worker:
                call("PUT", f"/zones/{zone_id}/workers/routes/{existing['id']}", body)
        if target["domain"] and service != worker:
            # The same request wrangler sends when it moves a custom domain to another Worker.
            call(
                "PUT",
                f"/accounts/{ACCOUNT}/workers/scripts/{worker}/domains/records",
                {
                    "override_scope": True,
                    "override_existing_origin": True,
                    "override_existing_dns_record": False,
                    "origins": [{"hostname": HOST, "zone_id": zone_id}],
                },
            )
        print(f"已执行 {command}。当前状态：")
    show(zone_id)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "status")
