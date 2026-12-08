#!/usr/bin/env python3
"""Hapus satu Edge Function dari proyek Supabase lewat Management API.

Dipakai karena Supabase CLI menolak token surrogate (format hsurr:),
sementara Management API menerima surrogate di header Bearer, sama
seperti helper custom.supabase-mgmt dan supabase/deploy-function.py.

Pemakaian (dari root repo):
  python3 supabase/delete-function.py --ref skb25-new-project-ref \
      --slug spotify-search

Endpoint: DELETE /v1/projects/{ref}/functions/{slug}.
"""
import argparse
import json
import sys
import urllib.error
import urllib.request

sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
from dynamic_credentials import add_surrogate_to_request

PROVIDER = "custom.supabase-mgmt"
BASE = "https://api.supabase.com"
ALLOWED_HOSTS = ["api.supabase.com"]


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        raise RuntimeError("redirect refused, verify the endpoint")


def call(method, path, data=None):
    url = BASE + path
    headers = {"User-Agent": "Muse-custom-supabase-mgmt"}
    payload = None
    if data is not None:
        payload = json.dumps(data).encode()
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=payload, headers=headers, method=method)
    add_surrogate_to_request(req, PROVIDER, allowed_hosts=ALLOWED_HOSTS)
    try:
        with urllib.request.build_opener(NoRedirect()).open(req, timeout=120) as resp:
            body = resp.read().decode("utf-8", errors="replace")
            return resp.status, json.loads(body) if body else {}
    except urllib.error.HTTPError as e:
        return e.code, {"error": e.read().decode("utf-8", errors="replace")}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--ref", required=True, help="project ref, e.g. skb25-new-project-ref")
    p.add_argument("--slug", required=True, help="function slug, e.g. spotify-search")
    args = p.parse_args()

    status, daftar = call("GET", f"/v1/projects/{args.ref}/functions")
    if status != 200:
        print(json.dumps({"status": status, "result": daftar}, indent=2))
        sys.exit(1)
    ada = any(
        isinstance(fn, dict) and fn.get("slug") == args.slug for fn in daftar
    )
    if not ada:
        print(json.dumps({"action": "none", "status": 200, "result": "not_found"}, indent=2))
        sys.exit(0)

    status, out = call("DELETE", f"/v1/projects/{args.ref}/functions/{args.slug}")
    print(json.dumps({"action": "delete", "status": status, "result": out}, indent=2))
    sys.exit(0 if status in (200, 204) else 1)


if __name__ == "__main__":
    main()
