import os

from aiohttp import web

from ._common import routes, user_file


@routes.get("/comfyart/userdata/{file}")
async def read_userdata(request: web.Request) -> web.StreamResponse:
    path = user_file(request, request.match_info["file"])
    if not os.path.isfile(path):
        return web.Response(status=204)
    return web.FileResponse(path, headers={"Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff", "Content-Disposition": "attachment"})
