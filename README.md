# Movie Magic

A movie-ticket booking interface for Tirupati cinemas. The movie lineups and showtimes are illustrative demo data, not verified schedules.

Run the app with Python 3:

```bash
python3 server.py
```

Then visit `http://localhost:4173`. Accounts are stored in the local `accounts.sqlite3` database. Passwords are hashed with scrypt; session cookies are HttpOnly, Secure, and SameSite. If hosting behind a trusted HTTPS reverse proxy that sets `X-Forwarded-Proto`, start with `TRUST_PROXY=1`; otherwise leave proxy trust disabled. Use HTTPS and production-grade hosting before exposing this demo publicly. Email verification, password reset, and live ticket/payment processing are not configured.
