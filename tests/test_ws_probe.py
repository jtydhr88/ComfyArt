from __future__ import annotations

from conftest import SENT


async def test_the_probe_event_goes_to_the_asking_page_only(bot_client):
    res = await bot_client.post("/comfyart/ws_probe", json={"client_id": "tab-1"})
    assert res.status == 200
    assert SENT == [("comfyart-ws-probe", {"_sid": "tab-1"})]


async def test_a_probe_without_a_client_id_is_refused(bot_client):
    res = await bot_client.post("/comfyart/ws_probe", json={})
    assert res.status == 400
    assert SENT == []
