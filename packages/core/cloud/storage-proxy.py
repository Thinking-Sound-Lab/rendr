"""rendr's storage proxy, the service rendr-storage-proxy in rendr's GPU image (src/cloud/storage-proxy.ts is the
contract). Machine programs get and put their files with plain HTTP at http://127.0.0.1:8091/<key>; this puts the
customer's id in each key (src/cloud/scope.ts) and signs the request to S3 with credentials rendr's server gives this
machine, which reach only that customer's folders. Standard library only: it runs on the image's system python3.
bootstrap.sh carries it, compressed, inside EC2's 16 KB of user data, so keep it short."""
import datetime
import hashlib
import hmac
import http.client
import http.server
import json
import os
import re
import sys
import threading
import time
import urllib.parse
import urllib.request

ENV_FILE = os.environ.get("RENDR_STORAGE_ENV", "/etc/rendr/storage.env")
ENDPOINT = os.environ.get("RENDR_S3_ENDPOINT")  # tests only: a path-style stand-in for S3
REFRESH = 600  # ask again this many seconds before credentials expire
UID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
FORWARD = ("If-None-Match", "If-Match", "Range", "Content-Type", "Content-Length")
RETURN = ("ETag", "Content-Length", "Content-Range", "Last-Modified", "Content-Type")
UNSIGNED = "UNSIGNED-PAYLOAD"
creds = None
# Straight to rendr's server, whatever proxy settings the system has.
opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def log(message):
    print(message, file=sys.stderr, flush=True)


def fetch():
    """New credentials from rendr's server. Its address and this machine's token are read each time: the startup
    script writes them after boot."""
    with open(ENV_FILE) as file:
        env = dict(line.strip().partition("=")[::2] for line in file)
    request = urllib.request.Request(
        env["RENDR_SERVER"] + "/v1/machine/credentials",
        data=b"{}",
        headers={"Authorization": "Bearer " + env["RENDR_MACHINE_TOKEN"], "Content-Type": "application/json"},
    )
    with opener.open(request, timeout=30) as response:
        got = json.load(response)
    expires = datetime.datetime.fromisoformat(got["expiration"].replace("Z", "+00:00"))
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=datetime.timezone.utc)
    names = ("accessKeyId", "secretAccessKey", "sessionToken")
    # The bucket and region go into the host name.
    if not (all(isinstance(got[name], str) and got[name] for name in names) and UID.fullmatch(got["uid"])
            and re.fullmatch(r"[a-z0-9.-]+", got["bucket"]) and re.fullmatch(r"[a-z0-9-]+", got["region"])):
        raise ValueError("the server's credentials aren't complete")
    return dict(got, expires=expires.timestamp())


def keep():
    """Holds credentials, asking for new ones before they expire, and retrying with backoff while the server won't
    give any or gives ones that expire soon."""
    global creds
    delay = 1
    while True:
        left = creds["expires"] - REFRESH - time.time() if creds else 0
        if left > 0:
            delay = 1
            time.sleep(min(left, 60))  # wakes now and then in case the clock is set forward
            continue
        try:
            creds = fetch()
            log(f"credentials for customer {creds['uid']} until {creds['expiration']}")
        except Exception as error:
            log(f"no new credentials: {error}")
        time.sleep(delay)
        delay = min(delay * 2, 30)


def valid():
    """The credentials, unless they expire within the minute: a request signed now could reach S3 after that."""
    held = creds
    return held if held and held["expires"] - time.time() > 60 else None


def scoped(path, uid):
    """The key in storage for a request's path, or None if it's outside the customer's folders (scope.ts's rule).
    The path is decoded once, as the programs encode it once."""
    if not path.startswith("/") or "?" in path:
        return None
    try:
        key = urllib.parse.unquote(path[1:], errors="strict")
    except UnicodeDecodeError:
        return None
    top, *rest = key.split("/")
    if top not in ("jobs", "projects") or not rest or re.search(r"[\x00-\x1f\\]", key):
        return None
    if any(part in ("", ".", "..") for part in rest):
        return None
    return "/".join([top, uid, *rest])


def sign(method, host, uri, held):
    """S3's Signature Version 4 headers for a request without a query, its body unsigned."""
    now = time.strftime("%Y%m%dT%H%M%SZ", time.gmtime())
    headers = {"host": host, "x-amz-content-sha256": UNSIGNED, "x-amz-date": now, "x-amz-security-token": held["sessionToken"]}
    names = ";".join(headers)
    canonical = "\n".join([method, uri, "", *(f"{name}:{value}" for name, value in headers.items()), "", names, UNSIGNED])
    scope = f"{now[:8]}/{held['region']}/s3/aws4_request"
    text = f"AWS4-HMAC-SHA256\n{now}\n{scope}\n{hashlib.sha256(canonical.encode()).hexdigest()}"
    key = ("AWS4" + held["secretAccessKey"]).encode()
    for part in scope.split("/"):
        key = hmac.new(key, part.encode(), hashlib.sha256).digest()
    signature = hmac.new(key, text.encode(), hashlib.sha256).hexdigest()
    headers["authorization"] = f"AWS4-HMAC-SHA256 Credential={held['accessKeyId']}/{scope}, SignedHeaders={names}, Signature={signature}"
    return headers


class Proxy(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def reply(self, code, text="", drain=True):
        # A small upload is read first, so the program gets this answer rather than a reset connection.
        length = self.headers.get("Content-Length") or ""
        if drain and self.command == "PUT" and length.isdecimal() and int(length) <= 1 << 20:
            self.rfile.read(int(length))
        self.send_response(code)
        self.send_header("Content-Length", str(len(text)))
        self.send_header("Connection", "close")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(text.encode())

    def do_GET(self):
        held = valid()
        if self.path == "/ready":
            return self.reply(200 if held else 503)
        # Never 403 or 404 without credentials: the programs take those for a file that isn't there yet.
        if not held:
            return self.reply(503, "no storage credentials yet\n")
        key = scoped(self.path, held["uid"])
        if key is None:
            return self.reply(400, "not a file in this machine's storage\n")
        length = self.headers.get("Content-Length") or ""
        if self.command == "PUT" and (not length.isdecimal() or self.headers.get("Transfer-Encoding")):
            return self.reply(411, "an upload needs its Content-Length\n")
        quoted = urllib.parse.quote(key, safe="/")  # leaves only A-Za-z0-9-._~ and the slashes as they are
        if ENDPOINT:
            host, uri = urllib.parse.urlsplit(ENDPOINT).netloc, f"/{held['bucket']}/{quoted}"
            connection = http.client.HTTPConnection(host, timeout=300)
        else:
            host, uri = f"{held['bucket']}.s3.{held['region']}.amazonaws.com", "/" + quoted
            connection = http.client.HTTPSConnection(host, timeout=300)
        try:
            connection.putrequest(self.command, uri, skip_host=True, skip_accept_encoding=True)
            for name, value in sign(self.command, host, uri, held).items():
                connection.putheader(name, value)
            for name in FORWARD:
                if self.headers.get(name) is not None:
                    connection.putheader(name, self.headers[name])
            connection.endheaders()
            # Streamed with the program's Content-Length: S3 refuses a chunked upload.
            left = int(length) if self.command == "PUT" else 0
            while left > 0:
                chunk = self.rfile.read(min(left, 1 << 16))
                if not chunk:
                    raise ConnectionError("the upload stopped short")
                connection.send(chunk)
                left -= len(chunk)
            response = connection.getresponse()
        except Exception as error:
            log(f"{self.command} {key}: {error}")
            connection.close()
            return self.reply(502, "storage didn't answer\n", drain=False)
        with response:
            self.send_response(response.status)
            for name in RETURN:
                if response.getheader(name) is not None:
                    self.send_header(name, response.getheader(name))
            self.send_header("Connection", "close")
            self.end_headers()
            while self.command != "HEAD" and (chunk := response.read(1 << 16)):
                self.wfile.write(chunk)
        connection.close()

    do_HEAD = do_PUT = do_GET

    def log_request(self, code="-", size="-"):
        # Uploads and anything unusual. Downloads and polls that went well would flood the journal.
        if self.command == "PUT" or code not in (200, 206, 304):
            log(f"{self.command} {self.path} {code}")

    def log_message(self, format, *args):
        log(format % args)


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 64  # project-machine.py fetches 8 files at once


if __name__ == "__main__":
    server = Server(("127.0.0.1", int(os.environ.get("RENDR_PROXY_PORT", "8091"))), Proxy)
    log(f"listening on 127.0.0.1:{server.server_address[1]}")
    threading.Thread(target=keep, daemon=True).start()
    server.serve_forever()
