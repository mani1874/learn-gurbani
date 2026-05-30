#!/usr/bin/env python3
"""
Imports a dictionary_[letter].json file into Supabase.
Usage:
    python import_to_supabase.py --file dictionary_ਉ.json
"""

import argparse
import json
import os
import sys
import requests

# Force UTF-8 output so Gurmukhi prints correctly on Windows consoles
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')
    sys.stderr.reconfigure(encoding='utf-8')

# Load .env in the script's directory if present (no python-dotenv dependency)
_env_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), '.env')
if os.path.exists(_env_path):
    with open(_env_path, 'r', encoding='utf-8') as _f:
        for _line in _f:
            _line = _line.strip()
            if not _line or _line.startswith('#') or '=' not in _line:
                continue
            _k, _v = _line.split('=', 1)
            os.environ.setdefault(_k.strip(), _v.strip().strip('"').strip("'"))

# ── Supabase config ────────────────────────────────────────────────────────────
SUPABASE_URL = os.environ.get("SUPABASE_URL")
SUPABASE_KEY = os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
if not SUPABASE_URL or not SUPABASE_KEY:
    raise SystemExit(
        "Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY. "
        "Copy scripts/.env.example to scripts/.env and fill in the values, "
        "then load them (e.g. via a dotenv loader or `set`/`$env:`)."
    )
TABLE = "dictionary"
BATCH_SIZE = 100  # rows per insert
# ──────────────────────────────────────────────────────────────────────────────

HEADERS = {
    "apikey": SUPABASE_KEY,
    "Authorization": f"Bearer {SUPABASE_KEY}",
    "Content-Type": "application/json",
    "Prefer": "return=minimal",
}


def insert_batch(rows):
    url = f"{SUPABASE_URL}/rest/v1/{TABLE}"
    response = requests.post(url, headers=HEADERS, json=rows, timeout=30)
    if response.status_code not in (200, 201):
        print(f"\n  ERROR {response.status_code}: {response.text}")
        return False
    return True


def main():
    os.chdir(os.path.dirname(os.path.abspath(__file__)))

    parser = argparse.ArgumentParser(description="Import dictionary JSON into Supabase")
    parser.add_argument("--file", type=str, required=True,
                        help="Path to the dictionary JSON file (e.g. dictionary_ਉ.json)")
    args = parser.parse_args()

    if not os.path.exists(args.file):
        print(f"File not found: {args.file}")
        sys.exit(1)

    with open(args.file, "r", encoding="utf-8") as f:
        entries = json.load(f)

    total = len(entries)
    print(f"Importing {total} entries from {args.file}...")

    # Strip the local 'id' field — Supabase generates its own
    rows = [
        {k: v for k, v in entry.items() if k != 'id'}
        for entry in entries
    ]

    imported = 0
    for i in range(0, total, BATCH_SIZE):
        batch = rows[i:i + BATCH_SIZE]
        success = insert_batch(batch)
        if not success:
            print(f"Failed on batch starting at row {i}. Stopping.")
            sys.exit(1)
        imported += len(batch)
        print(f"  {imported}/{total} imported...", end='\r')

    print(f"\nDone! {imported} entries imported into Supabase.")


if __name__ == "__main__":
    main()
