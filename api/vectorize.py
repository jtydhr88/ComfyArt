import asyncio
import re

import vtracer
from aiohttp import web

from ._common import error, routes

SIZE = re.compile(r'(<svg\b[^>]*?)width="([\d.]+)" height="([\d.]+)"')


def trace(data: bytes) -> str:
    return SIZE.sub(r'\1viewBox="0 0 \2 \3" width="\2" height="\3"', vtracer.convert_bytes(data), count=1)


@routes.post("/comfyart/vectorize")
async def vectorize(request: web.Request) -> web.Response:
    try:
        svg = await asyncio.to_thread(trace, await request.read())
    except ValueError as e:
        return error(str(e), 400)
    return web.Response(text=svg, content_type="image/svg+xml")
