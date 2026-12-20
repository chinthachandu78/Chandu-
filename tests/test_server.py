import json
import sqlite3
import tempfile
import threading
import unittest
from http.cookies import SimpleCookie
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import server


class AuthenticationTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.original_database = server.DATABASE
        server.DATABASE = Path(self.temp_dir.name) / "accounts.sqlite3"
        server.rate_limits.clear()
        server.initialize_db()
        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.MovieMagicHandler)
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self.thread.start()
        self.base_url = f"http://127.0.0.1:{self.httpd.server_port}"
        self.origin = self.base_url

    def tearDown(self):
        self.httpd.shutdown()
        self.httpd.server_close()
        self.thread.join()
        server.DATABASE = self.original_database
        server.rate_limits.clear()
        self.temp_dir.cleanup()

    def request(
        self, path, method="GET", payload=None, cookie=None, origin=None, extra_headers=None
    ):
        body = json.dumps(payload).encode("utf-8") if payload is not None else None
        headers = {}
        if origin is not None:
            headers["Origin"] = origin
        elif method == "POST":
            headers["Origin"] = self.origin
        if body is not None:
            headers["Content-Type"] = "application/json"
        if cookie:
            headers["Cookie"] = cookie
        if extra_headers:
            headers.update(extra_headers)
        request = Request(self.base_url + path, data=body, headers=headers, method=method)
        try:
            response = urlopen(request)
        except HTTPError as error:
            response = error
        body = response.read()
        if response.headers.get_content_type() == "application/json":
            body = json.loads(body)
        return response.status, response.headers, body

    @staticmethod
    def session_cookie(headers):
        cookie = SimpleCookie()
        cookie.load(headers["Set-Cookie"])
        return f"session={cookie['session'].value}"

    def register(self, email="movie@example.com", password="correct-horse-42"):
        return self.request(
            "/api/register",
            "POST",
            {"name": "Movie Fan", "email": email, "password": password},
        )

    def test_registration_hashes_password_and_sets_secure_session(self):
        status, headers, body = self.register()
        self.assertEqual(status, 201)
        self.assertEqual(body["user"]["email"], "movie@example.com")
        self.assertIn("HttpOnly", headers["Set-Cookie"])
        self.assertIn("Secure", headers["Set-Cookie"])
        self.assertIn("SameSite=Lax", headers["Set-Cookie"])
        with sqlite3.connect(server.DATABASE) as connection:
            stored = connection.execute("SELECT password_hash FROM users").fetchone()[0]
        self.assertTrue(stored.startswith("scrypt$"))
        self.assertNotEqual(stored, "correct-horse-42")
        session = self.session_cookie(headers)
        self.assertEqual(self.request("/api/me", cookie=session)[2]["user"]["name"], "Movie Fan")

    def test_duplicate_email_is_case_insensitive(self):
        self.assertEqual(self.register()[0], 201)
        status, _, body = self.register(email="MOVIE@example.com")
        self.assertEqual(status, 409)
        self.assertIn("already exists", body["error"])

    def test_login_and_logout_revoke_session(self):
        self.register()
        status, headers, _ = self.request(
            "/api/login",
            "POST",
            {"email": "MOVIE@example.com", "password": "correct-horse-42"},
        )
        self.assertEqual(status, 200)
        session = self.session_cookie(headers)
        self.assertEqual(
            self.request(
                "/api/login",
                "POST",
                {"email": "movie@example.com", "password": "wrong-password"},
            )[0],
            401,
        )
        self.assertEqual(self.request("/api/me", cookie=session)[2]["user"]["email"], "movie@example.com")
        self.request("/api/logout", "POST", {}, cookie=session)
        self.assertIsNone(self.request("/api/me", cookie=session)[2]["user"])

    def test_rejects_cross_origin_and_weak_password(self):
        body = {"name": "Movie Fan", "email": "movie@example.com", "password": "long-password"}
        status, _, _ = self.request(
            "/api/register",
            "POST",
            body,
            origin="https://attacker.example",
        )
        self.assertEqual(status, 403)
        status, _, _ = self.request(
            "/api/register", "POST", body, origin=self.base_url.replace("http://", "https://")
        )
        self.assertEqual(status, 403)
        status, _, body = self.register(password="short")
        self.assertEqual(status, 400)
        self.assertIn("at least 10", body["error"])

    def test_only_serves_public_site_files(self):
        self.assertEqual(self.request("/script.js")[0], 200)
        self.assertEqual(self.request("/movie-placeholder.svg")[0], 200)
        self.assertEqual(self.request("/accounts.sqlite3")[0], 404)
        self.assertEqual(self.request("/.git/config")[0], 404)

    def test_https_reverse_proxy_origin_check(self):
        server.TRUST_PROXY = True
        try:
            status, _, _ = self.request(
                "/api/register",
                "POST",
                {"name": "Movie Fan", "email": "movie@example.com", "password": "long-password"},
                origin=self.base_url.replace("http://", "https://"),
                extra_headers={"X-Forwarded-Proto": "https"},
            )
            self.assertEqual(status, 201)
        finally:
            server.TRUST_PROXY = False


if __name__ == "__main__":
    unittest.main()
