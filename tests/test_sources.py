from __future__ import annotations

import json

from conftest import SENT

ACTIONS = "/comfyart/custom-actions"
WORKFLOWS = "/comfyart/custom-workflows"
URL = "/comfyart/sources"
PATH = "workflows/Poster.json"
OTHER = "workflows/sub/Other one.json"
ALICE = {"comfy-user": "alice"}
WORKFLOW = {
    "1": {"class_type": "LoadImage", "inputs": {"image": "a.png"}, "_meta": {"title": "Load Image"}},
    "2": {"class_type": "ImageInvert", "inputs": {"image": ["1", 0]}},
    "3": {"class_type": "SaveImage", "inputs": {"images": ["2", 0], "filename_prefix": "invert"}},
}


def action(action_id: str) -> dict:
    return {"version": 1, "id": action_id, "name": "反色", "workflow": WORKFLOW, "io": {"inputs": [], "outputs": [{"node": "3", "kind": "image", "label": "Result"}]}, "nodes": {}}


async def push(client, path=PATH, graph=WORKFLOW, **kw):
    return (await (await client.put(URL, params={"path": path}, json=graph, **kw)).json())["hash"]


async def listed(client, **kw):
    return await (await client.get(URL, **kw)).json()


async def actions(client, **kw):
    return (await (await client.get(ACTIONS, **kw)).json())["actions"]


async def link(client, action_id, path=PATH, digest="old", **kw):
    return await client.put(f"{ACTIONS}/{action_id}", json={**action(action_id), "source": {"path": path, "hash": digest}}, **kw)


async def test_actions_are_files_in_the_user_folder(bot_client, fresh_user_dir):
    assert await actions(bot_client) == []
    assert await (await bot_client.put(f"{ACTIONS}/a1", json=action("a1"))).json() == {"id": "a1"}
    path = fresh_user_dir / "user" / "default" / "comfyart" / "actions" / "a1.json"
    assert json.loads(path.read_text(encoding="utf-8")) == action("a1") and "反色" in path.read_text(encoding="utf-8")
    (path.parent / "broken.json").write_text("{", encoding="utf-8")
    assert await actions(bot_client) == [action("a1")]
    assert await actions(bot_client, headers=ALICE) == []
    for _ in range(2):
        assert await (await bot_client.delete(f"{ACTIONS}/a1")).json() == {"ok": True}
    assert not path.exists()


async def test_the_hash_follows_the_graph_and_not_its_key_order(bot_client):
    first = await push(bot_client)
    assert SENT == [("comfyart.sources", {})]
    assert await push(bot_client, graph=dict(reversed(WORKFLOW.items()))) == first
    assert len(SENT) == 1
    changed = {**WORKFLOW, "3": {**WORKFLOW["3"], "inputs": {"images": ["2", 0], "filename_prefix": "other"}}}
    second = await push(bot_client, graph=changed)
    assert second != first and len(SENT) == 2
    assert await listed(bot_client) == {"sources": [{"path": PATH, "hash": second}], "workflows": []}
    assert await (await bot_client.get(f"{URL}/graph", params={"path": PATH})).json() == changed
    assert (await bot_client.get(f"{URL}/graph", params={"path": OTHER})).status == 404


async def test_sources_belong_to_their_user(bot_client):
    await push(bot_client, headers=ALICE)
    assert await listed(bot_client) == {"sources": [], "workflows": []}
    assert (await bot_client.get(f"{URL}/graph", params={"path": PATH})).status == 404
    assert len((await listed(bot_client, headers=ALICE))["sources"]) == 1


async def test_a_source_goes_with_its_last_linked_item(bot_client):
    digest = await push(bot_client)
    await link(bot_client, "a1")
    await link(bot_client, "a2")
    await bot_client.put(f"{WORKFLOWS}/generate/mine.json", params={"path": PATH, "hash": digest}, json=WORKFLOW)
    assert (await listed(bot_client))["workflows"] == [{"action": "generate", "file": "mine.json", "path": PATH, "hash": digest}]
    await bot_client.put(f"{ACTIONS}/a1", json=action("a1"))
    await bot_client.delete(f"{ACTIONS}/a2")
    assert len((await listed(bot_client))["sources"]) == 1
    await bot_client.put(f"{WORKFLOWS}/generate/mine.json", json=WORKFLOW)
    assert await listed(bot_client) == {"sources": [], "workflows": []}


async def test_a_workflow_taken_out_of_the_folder_takes_its_link_along(bot_client, fresh_user_dir):
    digest = await push(bot_client)
    path = fresh_user_dir / "user" / "default" / "comfyart" / "workflows" / "cutout" / "mine.json"
    for remove in (lambda: bot_client.delete(f"{WORKFLOWS}/cutout/mine.json"), None):
        await bot_client.put(f"{WORKFLOWS}/cutout/mine.json", params={"path": PATH, "hash": digest}, json=WORKFLOW)
        assert json.loads(path.read_text(encoding="utf-8")) == WORKFLOW
        if remove:
            await remove()
        else:
            path.unlink()
        assert not path.exists()
        assert (await listed(bot_client))["workflows"] == []


async def test_pushing_a_source_drops_the_ones_nothing_is_linked_to(bot_client):
    await push(bot_client, OTHER)
    await push(bot_client)
    assert [s["path"] for s in (await listed(bot_client))["sources"]] == [PATH]


async def test_moving_a_source_takes_its_links_along(bot_client):
    digest = await push(bot_client)
    await link(bot_client, "a1", digest=digest)
    await link(bot_client, "a2", OTHER)
    await bot_client.put(f"{WORKFLOWS}/cutout/mine.json", params={"path": PATH, "hash": digest}, json=WORKFLOW)
    await link(bot_client, "a3", headers=ALICE)
    SENT.clear()
    assert (await bot_client.post(f"{URL}/move", json={"from": PATH, "to": "workflows/New.json"})).status == 200
    assert SENT == [("comfyart.sources", {})]
    assert {a["id"]: a["source"]["path"] for a in await actions(bot_client)} == {"a1": "workflows/New.json", "a2": OTHER}
    assert await listed(bot_client) == {
        "sources": [{"path": "workflows/New.json", "hash": digest}],
        "workflows": [{"action": "cutout", "file": "mine.json", "path": "workflows/New.json", "hash": digest}],
    }
    assert (await actions(bot_client, headers=ALICE))[0]["source"]["path"] == PATH


async def test_moving_onto_the_path_of_an_older_source_replaces_it(bot_client):
    await push(bot_client, OTHER, {"1": WORKFLOW["1"]})
    await link(bot_client, "a1", OTHER)
    digest = await push(bot_client)
    await bot_client.post(f"{URL}/move", json={"from": PATH, "to": OTHER})
    assert (await listed(bot_client))["sources"] == [{"path": OTHER, "hash": digest}]


async def test_bad_requests_are_rejected(bot_client):
    assert (await bot_client.put(URL, json=WORKFLOW)).status == 400
    assert (await bot_client.put(URL, params={"path": PATH}, json={})).status == 400
    assert (await bot_client.put(URL, params={"path": PATH}, json=[1])).status == 400
    assert (await bot_client.post(f"{URL}/move", json={"from": PATH})).status == 400
    assert (await bot_client.put(f"{WORKFLOWS}/generate/a.json", params={"path": PATH}, json=WORKFLOW)).status == 400
    for file in ("a.txt", "..%2F..%2Fa.json", "..%5Ca.json"):
        assert (await bot_client.put(f"{WORKFLOWS}/generate/{file}", json=WORKFLOW)).status == 400
    assert (await bot_client.put(f"{ACTIONS}/b1", json=action("a1"))).status == 400
    assert (await bot_client.put(f"{ACTIONS}/a1", json={**action("a1"), "workflow": {}})).status == 400
    for source in (None, PATH, {"path": PATH}, {"path": PATH, "hash": 1}, {"path": "", "hash": "x"}):
        assert (await bot_client.put(f"{ACTIONS}/a1", json={**action("a1"), "source": source})).status == 400
    for url in (ACTIONS, URL):
        assert (await bot_client.get(url, headers={"comfy-user": "mallory"})).status == 403
    assert await listed(bot_client) == {"sources": [], "workflows": []}
    assert await actions(bot_client) == []
