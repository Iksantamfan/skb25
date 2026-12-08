#!/usr/bin/env python3
"""Patch verify_jwt satu Edge Function via Management API (sekali pakai).

Dipakai karena deploy-function.py hardcode verify_jwt true, sementara
tugas-reminder dipanggil pg_cron tanpa JWT user sehingga harus false.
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


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--ref", required=True)
    p.add_argument("--slug", required=True)
    p.add_argument("--verify-jwt", required=True, choices=["true", "false"])
    args = p.parse_args()
    url = f"{BASE}/v1/projects/{args.ref}/functions/{args.slug}"
    payload = json.dumps(
        {"name": args.slug, "verify_jwt": args.verify_jwt == "true"}
    ).encode()
    req = urllib.request.Request(
        url,
        data=payload,
        headers={"User-Agent": "Muse-custom-supabase-mgmt", "Content-Type": "application/json"},
        method="PATCH",
    )
    add_surrogate_to_request(req, PROVIDER, allowed_hosts=ALLOWED_HOSTS)
    try:
        with urllib.request.build_opener(NoRedirect()).open(req, timeout=120) as resp:
            body = resp.read().decode("utf-8", errors="replace")
            print(json.dumps({"status": resp.status, "result": json.loads(body) if body else {}}, indent=2))
            sys.exit(0 if resp.status == 200 else 1)
    except urllib.error.HTTPError as e:
        print(json.dumps({"status": e.code, "error": e.read().decode("utf-8", errors="replace")}, indent=2))
        sys.exit(1)


if __name__ == "__main__":
    main()
