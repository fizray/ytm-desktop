"""Target only a uniquely named QA fixture through Windows SMTC, never the current global session."""
import asyncio
import json
import sys

from winrt.windows.media.control import GlobalSystemMediaTransportControlsSessionManager


async def main():
    title, action = sys.argv[1:]
    if not title.startswith("YTM QA ") or action not in ("pause", "play", "next", "previous", "key-next", "key-toggle", "key-stop", "key-previous"):
        raise ValueError("Unique QA fixture title and known action required")
    manager = await GlobalSystemMediaTransportControlsSessionManager.request_async()
    for _ in range(100):
        matches = []
        for session in manager.get_sessions():
            props = await session.try_get_media_properties_async()
            if props.title == title and props.artist == "Local silence fixture":
                matches.append(session)
        if len(matches) > 1:
            raise RuntimeError("Duplicate QA media sessions exposed by Windows")
        for session in matches:
            if action.startswith("key-"):
                # Verify the system's routed session before emitting a multimedia key.
                current = manager.get_current_session()
                if current is None:
                    raise RuntimeError("No current QA media session")
                active = await current.try_get_media_properties_async()
                if active.title != title or active.artist != "Local silence fixture":
                    raise RuntimeError("Current media session is not the requested QA session")
                import ctypes
                key = {"key-next":0xB0,"key-previous":0xB1,"key-stop":0xB2,"key-toggle":0xB3}[action]
                ctypes.windll.user32.keybd_event(key,0,0,0)
                ctypes.windll.user32.keybd_event(key,0,2,0)
                print(json.dumps({"action":action,"accepted":True,"qaTitle":title,"route":"verified current QA session"}))
                return
            method = {"pause": session.try_pause_async, "play": session.try_play_async,
                      "next": session.try_skip_next_async, "previous": session.try_skip_previous_async}[action]
            accepted = await method()
            print(json.dumps({"action": action, "accepted": accepted, "qaTitle": title}))
            if not accepted:
                raise RuntimeError("Windows media session refused QA action")
            return
        await asyncio.sleep(0.1)
    raise RuntimeError("QA media session not exposed by Windows SMTC")


asyncio.run(main())
