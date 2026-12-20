"""The original ContractMgr for the side-by-side comparison (tools/visual/run.js starts it; see
documentation/Visual Comparison.md).

    <the original's venv>/bin/python -I -B tools/visual/original.py --port 8765     serve the fixture
    <the original's venv>/bin/python -I -B tools/visual/original.py --drop          only drop the tool's database

It reads the original's code by path and never writes there (no bytecode: -B and sys.dont_write_bytecode). It creates
a database of its own (contractmgr2_visual, or $VISUAL_DB), loads tools/oracle/fixture.json, opens a session for the
fixture's administrator (csa) and prints one line of JSON, {"session": <key>, "cookie": <name>}, then serves the
original with Django's development server (no reloader, static files from the original's static/) on 127.0.0.1 and
the port given, never 8000. SIGTERM, SIGINT or SIGHUP stop the server; the database is dropped in every case.
"""
import sys

sys.dont_write_bytecode = True  # the original is read-only: no __pycache__ written there

import json  # noqa: E402
import os  # noqa: E402
import secrets  # noqa: E402
import signal  # noqa: E402
from pathlib import Path  # noqa: E402

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
ORIGINAL = Path(os.environ.get("CONTRACTMGR", ROOT.parent / "ContractMgr")).resolve() / "code"
FIXTURE = ROOT / "tools" / "oracle" / "fixture.json"
ADMIN = "csa"  # the fixture's administrator (membership role "admin"); the demo's person 1, CSA


def setup():
    if not (ORIGINAL / "manage.py").exists():
        sys.exit(f"The original is not at {ORIGINAL}; set CONTRACTMGR to the folder of ContractMgr")
    sys.path[:0] = [str(HERE), str(ORIGINAL)]
    os.environ["DJANGO_SETTINGS_MODULE"] = "visual_settings"
    os.environ["DJANGO_DEBUG"] = "0"
    os.environ["DJANGO_SECRET_KEY"] = secrets.token_urlsafe(40)
    os.environ["DJANGO_SSL_REDIRECT"] = "0"
    os.environ["DJANGO_HSTS_SECONDS"] = "0"
    import django

    django.setup()


def stop(signum, frame):  # noqa: ARG001
    raise KeyboardInterrupt  # runserver ends on it with SystemExit; the finally below drops the database


def session_for(username):
    """A signed-in session of `username`, as django.contrib.auth.login makes it."""
    from django.conf import settings
    from django.contrib.auth import BACKEND_SESSION_KEY, HASH_SESSION_KEY, SESSION_KEY, get_user_model
    from django.contrib.sessions.backends.db import SessionStore

    user = get_user_model().objects.get(username=username)
    s = SessionStore()
    s[SESSION_KEY] = user._meta.pk.value_to_string(user)
    s[BACKEND_SESSION_KEY] = settings.AUTHENTICATION_BACKENDS[0]
    s[HASH_SESSION_KEY] = user.get_session_auth_hash()
    s.create()
    return s.session_key, settings.SESSION_COOKIE_NAME


def drop_only(connection):
    """Drops the tool's database if a run left it behind (the server was killed before its finally ran)."""
    test_name = connection.settings_dict["TEST"]["NAME"]
    with connection._nodb_cursor() as cursor:
        cursor.execute("SELECT 1 FROM pg_database WHERE datname = %s", [test_name])
        if cursor.fetchone():
            # FORCE (PostgreSQL 13+): a request thread of the server may still hold a connection
            cursor.execute(f'DROP DATABASE "{test_name}" WITH (FORCE)')
            print(f"database {test_name} dropped", file=sys.stderr, flush=True)


def main(argv):
    port = None
    if "--port" in argv:
        port = int(argv[argv.index("--port") + 1])
        if port == 8000 or not 1024 <= port <= 65535:
            sys.exit("--port: a free port from 1024 to 65535 other than 8000")
    setup()
    from django.core.management import call_command
    from django.db import connection

    if "--drop" in argv:
        drop_only(connection)
        return
    if port is None:
        sys.exit("usage: original.py --port <port> | --drop")
    for sig in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP):
        signal.signal(sig, stop)
    name = connection.settings_dict["NAME"]
    try:
        connection.creation.create_test_db(verbosity=0, autoclobber=True, serialize=False, keepdb=False)
        call_command("loaddata", str(FIXTURE), verbosity=0)
        key, cookie = session_for(ADMIN)
        print(json.dumps({"session": key, "cookie": cookie, "database": connection.settings_dict["NAME"]}), flush=True)
        call_command("runserver", f"127.0.0.1:{port}", use_reloader=False, insecure_serving=True, use_threading=True,
                     skip_checks=True)
    except KeyboardInterrupt:
        pass
    finally:
        for sig in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP):
            signal.signal(sig, signal.SIG_IGN)  # a second signal must not cut the cleanup short
        from django.db import connections

        connections.close_all()
        connection.settings_dict["NAME"] = name
        drop_only(connection)


if __name__ == "__main__":
    main(sys.argv[1:])
