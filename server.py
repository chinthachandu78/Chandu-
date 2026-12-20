#!/usr/bin/env python3
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import time
from contextlib import contextmanager
from http.cookies import CookieError
from http.cookies import SimpleCookie
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse


ROOT = Path(__file__).resolve().parent
DATABASE = Path(os.environ.get("MOVIE_MAGIC_DB", ROOT / "accounts.sqlite3"))
SESSION_SECONDS = 7 * 24 * 60 * 60
PASSWORD_MIN_LENGTH = 10
MAX_REQUEST_BYTES = 8192
RATE_LIMIT_WINDOW = 15 * 60
RATE_LIMIT_MAX = 8
TRUST_PROXY = os.environ.get("TRUST_PROXY") == "1"
rate_limits = {}


def connect_db():
    connection = sqlite3.connect(DATABASE, timeout=10)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


@contextmanager
def db_connection():
    connection = connect_db()
    try:
        with connection:
            yield connection
    finally:
        connection.close()


def initialize_db():
    DATABASE.parent.mkdir(parents=True, exist_ok=True)
    with db_connection() as connection:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY,
                name TEXT NOT NULL,
                email TEXT NOT NULL COLLATE NOCASE UNIQUE,
                password_hash TEXT NOT NULL,
                created_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS sessions (
                token_hash TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                expires_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
            """
        )
    try:
        DATABASE.chmod(0o600)
    except OSError:
        pass


def password_digest(password, salt=None):
    salt = salt or secrets.token_bytes(16)
    result = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=2**14, r=8, p=1)
    return f"scrypt${salt.hex()}${result.hex()}"


def verify_password(password, encoded):
    try:
        algorithm, salt_hex, digest_hex = encoded.split("$")
        if algorithm != "scrypt":
            return False
        expected = bytes.fromhex(digest_hex)
        actual = hashlib.scrypt(
            password.encode("utf-8"), salt=bytes.fromhex(salt_hex), n=2**14, r=8, p=1
        )
        return hmac.compare_digest(actual, expected)
    except (ValueError, UnicodeError):
        return False


class MovieMagicHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; img-src 'self' data:; style-src 'self'; "
            "script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; "
            "frame-ancestors 'none'",
        )
        super().end_headers()

    def send_json(self, status, data, extra_headers=None):
        body = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if extra_headers:
            for name, value in extra_headers:
                self.send_header(name, value)
        self.end_headers()
        self.wfile.write(body)

    def read_json(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            raise ValueError("Invalid request body.")
        if length < 1 or length > MAX_REQUEST_BYTES:
            raise ValueError("Invalid request body.")
        try:
            payload = json.loads(self.rfile.read(length))
        except (json.JSONDecodeError, UnicodeDecodeError):
            raise ValueError("Invalid request body.")
        if not isinstance(payload, dict):
            raise ValueError("Invalid request body.")
        return payload

    def origin_is_same_site(self):
        origin = self.headers.get("Origin")
        if not origin:
            return False
        parsed = urlparse(origin)
        scheme = self.headers.get("X-Forwarded-Proto", "http").split(",", 1)[0].strip().lower()
        if not TRUST_PROXY:
            scheme = "http"
        return (
            parsed.scheme == scheme
            and parsed.netloc.lower() == self.headers.get("Host", "").lower()
        )

    def allow_auth_attempt(self):
        now = time.time()
        key = self.client_address[0]
        recent = [stamp for stamp in rate_limits.get(key, []) if now - stamp < RATE_LIMIT_WINDOW]
        if len(recent) >= RATE_LIMIT_MAX:
            rate_limits[key] = recent
            self.send_json(429, {"error": "Too many attempts. Please wait and try again."})
            return False
        recent.append(now)
        rate_limits[key] = recent
        return True

    def issue_session(self, user_id):
        token = secrets.token_urlsafe(32)
        token_hash = hashlib.sha256(token.encode("ascii")).hexdigest()
        expiry = int(time.time()) + SESSION_SECONDS
        with db_connection() as connection:
            connection.execute("DELETE FROM sessions WHERE expires_at <= ?", (int(time.time()),))
            connection.execute(
                "INSERT INTO sessions(token_hash, user_id, expires_at) VALUES (?, ?, ?)",
                (token_hash, user_id, expiry),
            )
        return (
            "session="
            + token
            + f"; Max-Age={SESSION_SECONDS}; Path=/; HttpOnly; Secure; SameSite=Lax"
        )

    def authenticated_user(self):
        cookie = SimpleCookie()
        try:
            cookie.load(self.headers.get("Cookie", ""))
        except (CookieError, ValueError):
            return None
        morsel = cookie.get("session")
        if not morsel:
            return None
        token_hash = hashlib.sha256(morsel.value.encode("ascii", "ignore")).hexdigest()
        with db_connection() as connection:
            return connection.execute(
                """
                SELECT users.id, users.name, users.email
                FROM sessions JOIN users ON users.id = sessions.user_id
                WHERE sessions.token_hash = ? AND sessions.expires_at > ?
                """,
                (token_hash, int(time.time())),
            ).fetchone()

    @staticmethod
    def public_user(user):
        return {"id": user["id"], "name": user["name"], "email": user["email"]}

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/api/me":
            user = self.authenticated_user()
            if user:
                self.send_json(200, {"user": self.public_user(user)})
            else:
                self.send_json(200, {"user": None})
            return
        if path.startswith("/api/"):
            self.send_json(404, {"error": "Not found."})
            return
        if path not in {
            "/",
            "/index.html",
            "/base.css",
            "/styles.css",
            "/script.js",
            "/movie-placeholder.svg",
            "/poster-avengers.svg",
            "/hero-avengers.svg",
        }:
            self.send_json(404, {"error": "Not found."})
            return
        super().do_GET()

    def do_POST(self):
        if self.path not in ("/api/register", "/api/login", "/api/logout"):
            self.send_json(404, {"error": "Not found."})
            return
        if not self.origin_is_same_site():
            self.send_json(403, {"error": "Request origin was rejected."})
            return
        if self.path in ("/api/register", "/api/login") and not self.allow_auth_attempt():
            return

        if self.path == "/api/logout":
            user = self.authenticated_user()
            if user:
                cookie = SimpleCookie()
                cookie.load(self.headers.get("Cookie", ""))
                token = cookie.get("session")
                if token:
                    token_hash = hashlib.sha256(token.value.encode("ascii", "ignore")).hexdigest()
                    with db_connection() as connection:
                        connection.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash,))
            self.send_json(
                200,
                {"ok": True},
                [("Set-Cookie", "session=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax")],
            )
            return

        try:
            payload = self.read_json()
        except ValueError as error:
            self.send_json(400, {"error": str(error)})
            return
        email = payload.get("email")
        password = payload.get("password")
        if not isinstance(email, str) or not isinstance(password, str):
            self.send_json(400, {"error": "Enter a valid email address and password."})
            return
        email = email.strip().lower()
        if (
            len(email) > 254
            or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email)
            or len(password) > 128
            or len(password.encode("utf-8")) > 1024
        ):
            self.send_json(400, {"error": "Enter a valid email address and password."})
            return

        if self.path == "/api/register":
            name = payload.get("name")
            if not isinstance(name, str) or not name.strip() or len(name.strip()) > 80:
                self.send_json(400, {"error": "Enter a name between 1 and 80 characters."})
                return
            if len(password) < PASSWORD_MIN_LENGTH:
                self.send_json(
                    400,
                    {"error": f"Use a password with at least {PASSWORD_MIN_LENGTH} characters."},
                )
                return
            try:
                with db_connection() as connection:
                    cursor = connection.execute(
                        "INSERT INTO users(name, email, password_hash, created_at) VALUES (?, ?, ?, ?)",
                        (name.strip(), email, password_digest(password), int(time.time())),
                    )
                    user = connection.execute(
                        "SELECT id, name, email FROM users WHERE id = ?", (cursor.lastrowid,)
                    ).fetchone()
            except sqlite3.IntegrityError:
                self.send_json(409, {"error": "An account with that email already exists."})
                return
            self.send_json(
                201,
                {"user": self.public_user(user)},
                [("Set-Cookie", self.issue_session(user["id"]))],
            )
            return

        with db_connection() as connection:
            user = connection.execute(
                "SELECT id, name, email, password_hash FROM users WHERE email = ?", (email,)
            ).fetchone()
        if not user or not verify_password(password, user["password_hash"]):
            self.send_json(401, {"error": "Email or password is incorrect."})
            return
        self.send_json(
            200,
            {"user": self.public_user(user)},
            [("Set-Cookie", self.issue_session(user["id"]))],
        )

    def do_HEAD(self):
        path = urlparse(self.path).path
        if path in {
            "/",
            "/index.html",
            "/base.css",
            "/styles.css",
            "/script.js",
            "/movie-placeholder.svg",
            "/poster-avengers.svg",
            "/hero-avengers.svg",
        }:
            super().do_HEAD()
        else:
            self.send_error(404)

    def log_message(self, format, *args):
        super().log_message(format, *args)


def main():
    initialize_db()
    host = os.environ.get("HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", "4173"))
    server = ThreadingHTTPServer((host, port), MovieMagicHandler)
    print(f"Movie Magic running at http://{host}:{port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
