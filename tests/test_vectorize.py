from __future__ import annotations

import io
from xml.etree import ElementTree

from PIL import Image, ImageDraw


def _disc() -> bytes:
    im = Image.new("RGBA", (200, 120), (0, 0, 0, 0))
    ImageDraw.Draw(im).ellipse((40, 20, 160, 100), fill=(255, 0, 0, 255))
    out = io.BytesIO()
    im.save(out, "PNG")
    return out.getvalue()


async def test_vectorize_traces_an_image_into_a_scalable_svg(bot_client):
    res = await bot_client.post("/comfyart/vectorize", data=_disc())
    assert res.status == 200
    root = ElementTree.fromstring(await res.text())
    assert root.get("viewBox") == "0 0 200 120"
    assert [p.get("fill") for p in root.iter("{http://www.w3.org/2000/svg}path")] == ["#FF0000"]


async def test_vectorize_rejects_data_that_is_not_an_image(bot_client):
    assert (await bot_client.post("/comfyart/vectorize", data=b"not an image")).status == 400
