#!/usr/bin/env python3
"""Deploy satu Edge Function ke proyek Supabase lewat Management API.

Dipakai karena Supabase CLI menolak token surrogate (format hsurr:),
sementara Management API menerima surrogate di header Bearer, sama
seperti helper custom.supabase-mgmt.

Pemakaian (dari root repo):
  python3 supabase/deploy-function.py --ref skb25-new-project-ref \
      --slug spotify-search \
      --file supabase/functions/spotify-search/index.ts

Fungsi dibuat (POST) bila belum ada, atau diperbarui (PATCH) bila sudah
ada. verify_jwt selalu true: frontend memanggil lewat
supabase.functions.invoke yang otomatis menyertakan anon key.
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
    p.add_argument("--file", required=True, help="path ke file index.ts fungsi")
    args = p.parse_args()

    with open(args.file, "r", encoding="utf-8") as f:
        source = f.read()

    status, daftar = call("GET", f"/v1/projects/{args.ref}/functions")
    if status != 200:
        print(json.dumps({"status": status, "result": daftar}, indent=2))
        sys.exit(1)
    ada = any(
        isinstance(fn, dict) and fn.get("slug") == args.slug for fn in daftar
    )

    if ada:
        status, out = call(
            "PATCH",
            f"/v1/projects/{args.ref}/functions/{args.slug}",
            data={"name": args.slug, "body": source, "verify_jwt": True},
        )
        aksi = "update"
    else:
        status, out = call(
            "POST",
            f"/v1/projects/{args.ref}/functions",
            data={
                "slug": args.slug,
                "name": args.slug,
                "body": source,
                "verify_jwt": True,
            },
        )
        aksi = "create"
    print(json.dumps({"action": aksi, "status": status, "result": out}, indent=2))
    sys.exit(0 if status in (200, 201) else 1)


if __name__ == "__main__":
    main()
