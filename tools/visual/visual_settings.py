"""The original's settings for the side-by-side comparison (tools/visual/): a database of the tool's own, created for a
run and dropped after it, as a production server would show the pages (DEBUG off, so a missing page is Django's 404
page and not its debugging page) but over plain HTTP on 127.0.0.1, and a fixed "today".

original.py sets DJANGO_DEBUG=0, a random DJANGO_SECRET_KEY, DJANGO_SSL_REDIRECT=0 and DJANGO_HSTS_SECONDS=0 before
Django reads this module.
"""
import datetime as dt
import os
import time

from config.settings import *  # noqa: F401,F403 - the original's settings, read from ../ContractMgr/code
from config.settings import DATABASES, MIDDLEWARE

DATABASES["default"]["TEST"] = {"NAME": os.environ.get("VISUAL_DB", "contractmgr2_visual")}

# plain HTTP on the local host: the cookies must travel without TLS
SESSION_COOKIE_SECURE = False
CSRF_COOKIE_SECURE = False
SECURE_SSL_REDIRECT = False
SECURE_HSTS_SECONDS = 0
# the static files straight from the original's static/ (runserver --insecure), not WhiteNoise's collected copy
if "whitenoise.middleware.WhiteNoiseMiddleware" in MIDDLEWARE:
    MIDDLEWARE.remove("whitenoise.middleware.WhiteNoiseMiddleware")
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
}

# A fixed "today" (the oracle's TODAY), at noon in Lisbon, moving on with the real clock from the start of the run: the
# original reads timezone.localdate() (the price chart, the Todos badge), which calls timezone.now(). The pages of
# ContractMgr2 get the same moment (run.js replaces the page's Date).
_FIXED = dt.datetime.fromisoformat(os.environ.get("VISUAL_NOW", "2026-12-10T12:00:00+00:00"))
_START = time.monotonic()


def _now():
    from django.conf import settings as s

    moment = _FIXED + dt.timedelta(seconds=time.monotonic() - _START)
    return moment if s.USE_TZ else moment.replace(tzinfo=None)


import django.utils.timezone  # noqa: E402

django.utils.timezone.now = _now
