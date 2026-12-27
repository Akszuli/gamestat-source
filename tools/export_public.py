"""Export tracked working files into an empty directory for public review."""
from pathlib import Path
import re
import subprocess
import sys

root = Path(__file__).resolve().parents[1]
if len(sys.argv) != 2:
    raise SystemExit("Usage: python tools/export_public.py EMPTY_DIRECTORY")
destination = Path(sys.argv[1]).resolve()
if destination == root or root in destination.parents:
    raise SystemExit("Export outside the source repository.")
if destination.exists() and any(destination.iterdir()):
    raise SystemExit("Destination must be empty.")
excluded = {
    ".github/workflows/deploy-supabase.yml", "SUPABASE_SETUP.md",
    "docs/premium-stripe-setup.md", "render.yaml", "RESEARCH.md", "setup.bat",
}
secret = re.compile(rb"(?:sk_(?:live|test)_[A-Za-z0-9]{12,}|whsec_[A-Za-z0-9]{15,}|gh[pousr]_[A-Za-z0-9]{20,}|sb_secret_[A-Za-z0-9_-]{15,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----)")
names = subprocess.check_output(["git", "ls-files", "-z"], cwd=root).decode().split("\0")
files = {}
for name in filter(None, names):
    if name in excluded:
        continue
    path = root / name
    if not path.is_file():
        continue
    data = path.read_bytes()
    if name == "supabase/migrations/202612270001_bootstrap_initial_owner.sql":
        data = b"-- Owner assignment is performed manually by the deployment operator.\nselect 1;\n"
    if secret.search(data):
        raise SystemExit(f"Potential secret in {name}; review before export.")
    files[name] = data
destination.mkdir(parents=True, exist_ok=True)
for name, data in files.items():
    path = destination / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
print(f"Exported {len(files)} tracked files to {destination}")
