#!/usr/bin/env python3
"""Local merchant UI -> exact approved cloud-dev Core, with no deployment."""
import argparse
import json
import os
from pathlib import Path
import socket
import subprocess

parser = argparse.ArgumentParser()
parser.add_argument("--port", type=int, default=47230)
args = parser.parse_args()
if not 1024 < args.port <= 65535:
    raise SystemExit("Use an unprivileged local preview port.")
with socket.socket() as listener:
    listener.bind(("127.0.0.1", args.port))
env = {k: v for k, v in os.environ.items() if k in ("PATH", "HOME", "TMPDIR", "LANG")}
env.update(NEXT_TELEMETRY_DISABLED="1", BEREKA_PORTAL_MODE="core",
           BEREKA_CORE_ENVIRONMENT="cloud-dev", BEREKA_CORE_BASE_URL="https://core.bereka.dev")
root = Path(__file__).resolve().parents[1]
child = subprocess.Popen(["node", "node_modules/next/dist/bin/next", "dev", "--hostname", "127.0.0.1", "--port", str(args.port)], cwd=root, env=env)
print(json.dumps({"preview": f"http://127.0.0.1:{args.port}", "environment": "cloud-dev", "readOnly": True, "authentication": "blocked until deployed contracts verified; OTP delivery always false"}), flush=True)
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
