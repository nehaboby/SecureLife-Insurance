"""Uploads policy documents to the policy-knowledge Blob container, then you run ingest.py.

Examples (run inside ai-server with the virtual environment active):
    python upload_knowledge.py "C:\\Docs\\CareShield Policy Wording.pdf" --category HEALTH
    python upload_knowledge.py --list
"""
import argparse
import glob
import sys
from pathlib import Path

from app import config, storage

parser = argparse.ArgumentParser(description="Upload knowledge documents to Azure Blob Storage")
parser.add_argument("files", nargs="*", help="PDF, Markdown or TXT files (wildcards allowed)")
parser.add_argument("--category", choices=["LIFE", "HEALTH", "VEHICLE", "HOME", "TRAVEL"], type=str.upper)
parser.add_argument("--title", help="Title shown in the AI's sources (default: file name)")
parser.add_argument("--list", action="store_true", help="List what is in the container")
args = parser.parse_args()

if not storage.is_configured():
    sys.exit("AZURE_STORAGE_CONNECTION_STRING is missing in .env")

if args.list:
    items = storage.list_knowledge()
    for i in items:
        print(f"  {i['name']}  ({round(i['size'] / 1024)} KB)")
    print(f"{len(items)} file(s) in {config.BLOB_KNOWLEDGE_CONTAINER}")
    sys.exit()

paths = [Path(p) for pattern in args.files for p in (glob.glob(pattern) or [pattern])]
if not paths:
    parser.print_help()
    sys.exit(1)
for path in paths:
    if not path.is_file() or path.suffix.lower() not in (".pdf", ".md", ".txt"):
        print(f"  skipped {path} (needs to be an existing .pdf, .md or .txt file)")
        continue
    print(f"  uploaded {storage.upload_knowledge(path, args.category, args.title)}")
print("Now run: python ingest.py")