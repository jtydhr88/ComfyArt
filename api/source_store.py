import hashlib
import json
import time
from typing import Optional

from sqlalchemy import delete, select, update

from . import db
from .db import WorkflowLink, WorkflowSource


def list_sources(user: str) -> list[dict]:
    with db.session() as s:
        rows = s.execute(select(WorkflowSource.path, WorkflowSource.hash).where(WorkflowSource.user == user).order_by(WorkflowSource.path))
        return [{"path": path, "hash": digest} for path, digest in rows]


def list_links(user: str) -> list[dict]:
    w = WorkflowLink
    with db.session() as s:
        rows = s.execute(select(w.action, w.file, w.path, w.hash).where(w.user == user).order_by(w.action, w.file))
        return [{"action": action, "file": file, "path": path, "hash": digest} for action, file, path, digest in rows]


def get_graph(user: str, path: str) -> Optional[str]:
    with db.session() as s:
        return s.scalars(select(WorkflowSource.graph).where(WorkflowSource.user == user, WorkflowSource.path == path)).first()


def save_source(user: str, path: str, graph: dict) -> tuple[str, bool]:
    digest = hashlib.sha256(json.dumps(graph, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    with db.session() as s:
        row = s.get(WorkflowSource, (user, path))
        changed = row is None or row.hash != digest
        if changed:
            s.merge(WorkflowSource(user=user, path=path, graph=json.dumps(graph, ensure_ascii=False), hash=digest, updated=time.time()))
            s.commit()
        return digest, changed


def set_link(user: str, action: str, file: str, source: Optional[dict]) -> None:
    with db.session() as s:
        if source:
            s.merge(WorkflowLink(user=user, action=action, file=file, path=source["path"], hash=source["hash"]))
        else:
            s.execute(delete(WorkflowLink).where(WorkflowLink.user == user, WorkflowLink.action == action, WorkflowLink.file == file))
        s.commit()


def move_source(user: str, old: str, new: str) -> None:
    with db.session() as s:
        row = s.get(WorkflowSource, (user, old))
        if row is not None:
            s.merge(WorkflowSource(user=user, path=new, graph=row.graph, hash=row.hash, updated=time.time()))
            s.delete(row)
        s.execute(update(WorkflowLink).where(WorkflowLink.user == user, WorkflowLink.path == old).values(path=new))
        s.commit()


def drop_unused(user: str, used: set[str]) -> None:
    with db.session() as s:
        s.execute(delete(WorkflowSource).where(WorkflowSource.user == user, WorkflowSource.path.not_in(used)))
        s.commit()
