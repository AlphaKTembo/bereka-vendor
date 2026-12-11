#!/usr/bin/env python3
"""Run only against an independently started, owned, synthetic Core sandbox."""
import argparse
import json
import os
from pathlib import Path
import socket
import subprocess
import urllib.request

parser = argparse.ArgumentParser()
parser.add_argument("--sandbox-state", required=True, type=Path)
parser.add_argument("--port", default=47210, type=int)
args = parser.parse_args()
state = json.loads(args.sandbox_state.read_text())
base = state["baseUrl"]
assert base == f"http://127.0.0.1:{state['apiPort']}"
assert 1024 < args.port <= 65535

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        raise RuntimeError("Sandbox redirects are forbidden")

opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
with opener.open(base + "/health/sandbox", timeout=5) as response:
    proof = json.load(response)
assert proof["instanceId"] == state["instanceId"]
assert proof["syntheticOnly"] is True and proof["outboundHttp"] == "blocked"
assert proof["catalogPublishing"] == "paused" and proof["backgroundWorkers"] is False
with socket.socket() as listener:
    listener.bind(("127.0.0.1", args.port))

env = {key: value for key, value in os.environ.items() if key in ("PATH", "HOME", "TMPDIR", "LANG")}
env.update(NEXT_TELEMETRY_DISABLED="1", BEREKA_PORTAL_MODE="core", BEREKA_CORE_ENVIRONMENT="local",
           BEREKA_CORE_BASE_URL=base, BEREKA_CORE_SANDBOX_INSTANCE=state["instanceId"])
root = Path(__file__).resolve().parents[1]
child = subprocess.Popen(["node", "node_modules/next/dist/bin/next", "dev", "--hostname", "127.0.0.1", "--port", str(args.port)], cwd=root, env=env)
print(json.dumps({"preview": f"http://127.0.0.1:{args.port}", "readOnly": True, "syntheticOnly": True}), flush=True)
try:
    child.wait()
except KeyboardInterrupt:
    pass
finally:
    if child.poll() is None:
        child.terminate()
        try:
            child.wait(timeout=10)
        except subprocess.TimeoutExpired:
            child.kill()
            child.wait()
