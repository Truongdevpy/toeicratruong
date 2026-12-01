"""Keep legacy synchronous upstream clients off the API worker pool."""

import asyncio
from concurrent.futures import ThreadPoolExecutor
from functools import partial


HTTP_TIMEOUT_SECONDS = 8.0
_workers = ThreadPoolExecutor(max_workers=8, thread_name_prefix="toeic-upstream")


async def run_external_operation(operation, *args):
    loop = asyncio.get_running_loop()
    future = loop.run_in_executor(_workers, partial(operation, *args))
    return await asyncio.wait_for(future, timeout=10)
