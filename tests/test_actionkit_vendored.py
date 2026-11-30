import hashlib
import json
from pathlib import Path

KIT_COPY = Path(__file__).resolve().parents[1] / "src/actionkit"


def test_actionkit_copies_match_the_lock():
    lock = json.loads((KIT_COPY / "actionkit.lock").read_text(encoding="utf-8"))
    edited = [name for name, expected in lock["files"].items()
              if not (KIT_COPY / name).is_file()
              or hashlib.sha256((KIT_COPY / name).read_bytes().replace(b"\r\n", b"\n")).hexdigest() != expected]
    assert not edited, f"{edited} are copies from comfy-action-kit: change them there and run its sync.py"
