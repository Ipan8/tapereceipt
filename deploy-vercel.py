#!/usr/bin/env python3
"""Deploy TapeReceipt static app to Vercel (project: tapereceipt).
Pattern copied from ~/workspace/hsk-horizon-01/deploy-vercel-api.py (proven).
Uploads every file under vercel-deploy/ then creates a production deployment.
No secrets in any file (app is fully client-side, no keys).
"""
import base64, hashlib, json, os, subprocess, sys, time

VERCEL = "/opt/hatch/bin/vercel"
TEAM = "team_Yeq06FGN6WAArgrCwcsiUqrB"
PROJECT = "tapereceipt"
STAGE = "/home/hatch/workspace/okx-tapeout-hackathon/vercel-deploy"

def call_tool(name, args):
    r = subprocess.run([VERCEL, "call-tool", "--name", name,
                        "--arguments-json", json.dumps(args)],
                       capture_output=True, text=True, timeout=300)
    try:
        env = json.loads(r.stdout)
    except Exception:
        print("TOOL PARSE FAIL:", r.stdout[:500], r.stderr[:300])
        sys.exit(1)
    # unwrap MCP envelope: content[0].text holds the JSON payload
    if isinstance(env, dict) and "content" in env:
        try:
            inner = json.loads(env["content"][0]["text"])
            if isinstance(inner, dict) and "result" in inner:
                return {"ok": True, "result": inner["result"]}
            return {"ok": True, "result": inner}
        except Exception:
            pass
    return env

files = []
for dp, dn, fn in os.walk(STAGE):
    for f in fn:
        fp = os.path.join(dp, f)
        files.append((os.path.relpath(fp, STAGE), fp))
files.sort()
print(f"{len(files)} files to upload")

recs = []
for i, (rel, fp) in enumerate(files):
    data = open(fp, "rb").read()
    args = {"teamId": TEAM, "contentLength": len(data),
            "requestBody": base64.b64encode(data).decode(),
            "xVercelDigest": hashlib.sha1(data).hexdigest()}
    res = call_tool("upload_file", args)
    if res.get("ok") is not True:
        print("UPLOAD FAIL:", rel, json.dumps(res)[:800])
        sys.exit(1)
    recs.append({"file": rel, "sha": hashlib.sha1(data).hexdigest(),
                 "size": len(data)})
    if (i + 1) % 50 == 0:
        print(f"uploaded {i+1}/{len(files)}")

args = {"teamId": TEAM, "skipAutoDetectionConfirmation": "1", "requestBody": {
    "name": PROJECT, "project": PROJECT, "target": "production",
    "projectSettings": {"framework": None},
    "files": recs}}
res = call_tool("create_deployment", args)
print("create_deployment ok:", res.get("ok"))
print(json.dumps(res.get("result") or res.get("data") or res, indent=1)[:4000])
json.dump(res, open("/home/hatch/workspace/okx-tapeout-hackathon/vercel-deploy-result.json", "w"), indent=1)
