"""Private Mikiri service. Put behind a TLS proxy with request limits."""
from collections import OrderedDict
import hmac
import json
import os
import re
from http.server import BaseHTTPRequestHandler, HTTPServer

VERSION = "miai-4p-east-B-v1"


# Single-threaded server. Reuse KV history only for an exact private prefix.
sessions = OrderedDict()


def decide(model, seat, events, bot="B", hanchan=False):
    if type(seat) is not int or seat not in range(4) or not 3 <= len(events) <= 512:
        raise ValueError("invalid observation")
    if bot not in ("A", "B"):
        raise ValueError("invalid bot")
    if type(hanchan) is not bool:
        raise ValueError("invalid length")
    if events[0]["type"] != "start_game" or events[1]["type"] != "start_kyoku":
        raise ValueError("invalid prefix")
    history = [{k: v for k, v in e.items() if k != "can_act"} for e in events]
    key = (bot, hanchan, seat, json.dumps(history[1], sort_keys=True))
    old, session, moves = sessions.pop(key, ([], None, None))
    if session and history == old:
        sessions[key] = old, session, moves
        return moves
    if session and history[:len(old)] != old:
        session.close()
        session, old = None, []
    if session is None:
        session = model.new_mjai_session(seat=seat, bot=bot, east_only=not hanchan, top_k=32)
    try:
        result = session.feed(history[len(old):])
        if not result["acted"]:
            raise ValueError("no decision")
        moves = [{"mjai": option["mjai"], "p": option["prob"]} for option in result["top_k"] if option["mjai"]]
        if not moves:
            raise ValueError("missing moves")
    except Exception:
        session.close()
        raise
    sessions[key] = history, session, moves
    while len(sessions) > 6:
        sessions.popitem(last=False)[1][1].close()
    return moves


class Handler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(10)

    def reply(self, status, **data):
        body = json.dumps(dict(version=VERSION, **data)).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def handle_request(self):
        if not hmac.compare_digest(self.headers.get("Authorization", ""), "Bearer " + token):
            return self.reply(403)
        if self.command == "GET" and self.path == "/health":
            return self.reply(200, ready=True)
        if self.command != "POST" or self.path != "/infer":
            return self.reply(404)
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 131072:
                return self.reply(413)
            data = json.loads(self.rfile.read(size))
            moves = decide(model, data["seat"], data["events"], data.get("bot", "B"), data.get("hanchan", False))
            # A caller from before the characters expects plain moves, best first.
            if data.get("detail") is not True:
                moves = [move["mjai"] for move in moves]
        except Exception:
            return self.reply(503)
        self.reply(200, result=moves)

    do_GET = do_POST = handle_request


if __name__ == "__main__":
    from mikiri import MikiriLibrary
    token = os.environ["MAHJONG_C3_SERVICE_TOKEN"]
    if not re.fullmatch(r"[-_a-zA-Z0-9]{32,128}", token):
        raise ValueError("invalid service token")
    lib = MikiriLibrary(os.environ["MIKIRI_LIBRARY"])
    model = lib.load_file(os.environ["MIAI_MODEL"])
    decide(model, 0, [
        {"type": "start_game"},
        {"type": "start_kyoku", "bakaze": "E", "kyoku": 1, "oya": 0,
         "honba": 0, "kyotaku": 0, "scores": [25000]*4, "dora_marker": "9s",
         "tehais": ["1m 2m 4m 6m 8m 2p 3p 7p 8p 3s 4s E N".split()] + [["?"]*13]*3},
        {"type": "tsumo", "actor": 0, "pai": "6s"},
    ])
    HTTPServer((os.getenv("HOST", "127.0.0.1"), int(os.getenv("PORT", "8788"))),
               Handler).serve_forever()
