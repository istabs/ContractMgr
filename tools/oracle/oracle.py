"""The oracle: runs the original ContractMgr's Python over chosen inputs and writes what it returns, so that the
JavaScript ports can be tested against it (PLAN.md, "Fidelity").

Run it with the original's virtual environment, from the root of this project:

    ../ContractMgr/code/.venv/bin/python tools/oracle/oracle.py        (or: npm run oracle)

It reads the original's code by path and never writes there (no bytecode either). It needs the original's
PostgreSQL server: it creates a database of its own (contractmgr2_oracle), loads tools/oracle/fixture.json, runs the
report builders and drops the database. It writes tests/vectors/*.json, which are committed; run it again only
when the inputs or the original change.
"""
# @relation(STO-0017, scope=file)
import sys

sys.dont_write_bytecode = True  # the original is read-only: no __pycache__ written there

import datetime as dt  # noqa: E402
import json  # noqa: E402
import os  # noqa: E402
from decimal import Decimal  # noqa: E402
from pathlib import Path  # noqa: E402
from types import SimpleNamespace  # noqa: E402

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
ORIGINAL = Path(os.environ.get("CONTRACTMGR", ROOT.parent / "ContractMgr")).resolve() / "code"
VECTORS = ROOT / "tests" / "vectors"
TODAY = dt.date(2026, 12, 10)  # the day the vectors are computed for; the fixture is drawn around it


def encode(value):
    """A value of the original as JSON the ports can read: days as YYYY-MM-DD, moments in UTC with Z, Decimal as
    its digits, tuples and sets as lists, a record as {"$model", "pk"}, other objects as their fields."""
    from django.db.models import Model, QuerySet
    from django.http import QueryDict

    if value is None or isinstance(value, (bool, int, str)):
        return value
    if isinstance(value, float):
        if value != value or value in (float("inf"), float("-inf")):
            return {"$float": repr(value)}
        return value
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, dt.datetime):
        if value.tzinfo is not None:
            value = value.astimezone(dt.timezone.utc)
        return value.strftime("%Y-%m-%dT%H:%M:%S") + (f".{value.microsecond:06d}" if value.microsecond else "") + ("Z" if value.tzinfo else "")
    if isinstance(value, dt.date):
        return value.isoformat()
    if isinstance(value, dt.time):
        return value.isoformat()
    if isinstance(value, Model):
        return {"$model": value._meta.label_lower, "pk": value.pk}
    if isinstance(value, QueryDict):
        return value.urlencode()
    if isinstance(value, QuerySet):
        return [encode(v) for v in value]
    if isinstance(value, dict):
        return {key_of(k): encode(v) for k, v in value.items()}
    if isinstance(value, (set, frozenset)):
        return sorted((encode(v) for v in value), key=lambda v: json.dumps(v, sort_keys=True))
    if isinstance(value, (list, tuple)):
        return [encode(v) for v in value]
    if isinstance(value, SimpleNamespace) or hasattr(value, "__dict__"):
        return {k: encode(v) for k, v in vars(value).items() if not k.startswith("_")}
    raise TypeError(f"Can't encode {type(value).__name__}")


def key_of(k):
    if isinstance(k, str):
        return k
    if isinstance(k, (dt.date, int, Decimal)):
        return str(encode(k))
    if isinstance(k, tuple):
        return "|".join(str(encode(x)) for x in k)
    if k is None:
        return "null"
    raise TypeError(f"Can't use {type(k).__name__} as a key")


class Recorder:
    """Collects the cases of one file: call(name, fn, *args, **kwargs) runs fn and records args and result."""

    def __init__(self, module, note=""):
        self.module, self.note, self.cases, self.constants = module, note, {}, {}

    def call(self, name, fn, *args, **kwargs):
        case = {"args": encode(list(args))}
        if kwargs:
            case["kwargs"] = encode(kwargs)
        try:
            case["result"] = encode(fn(*args, **kwargs))
        except Exception as e:  # noqa: BLE001 - the error is the result
            case["error"] = {"type": type(e).__name__, "message": str(e)}
        self.cases.setdefault(name, []).append(case)
        return case

    def record(self, name, args, result):
        """A case computed by the caller (several calls, or a database query). `result` may be a function without
        arguments, whose error is then recorded as the result."""
        case = {"args": encode(args)}
        try:
            case["result"] = encode(result() if callable(result) else result)
        except Exception as e:  # noqa: BLE001 - the error is the result
            case["error"] = {"type": type(e).__name__, "message": str(e)}
        self.cases.setdefault(name, []).append(case)

    def constant(self, name, value):
        self.constants[name] = encode(value)

    def write(self, filename):
        data = {"module": self.module, "today": TODAY.isoformat(), "generated_by": "tools/oracle/oracle.py", "note": self.note,
                "constants": self.constants, "cases": self.cases}
        # one case per line: small files, and a diff shows which cases changed
        dump = lambda v: json.dumps(v, ensure_ascii=False, separators=(",", ":"))  # noqa: E731
        head = {k: v for k, v in data.items() if k != "cases"}
        text = json.dumps(head, ensure_ascii=False, indent=1)[:-2] + ',\n "cases": {\n' + ",\n".join(
            f"  {dump(name)}: [\n" + ",\n".join("   " + dump(c) for c in cases) + "\n  ]" for name, cases in self.cases.items()) + "\n }\n}\n"
        (VECTORS / filename).write_text(text, encoding="utf-8")
        n = sum(len(v) for v in self.cases.values())
        print(f"  {filename}: {n} cases")


def setup():
    if not (ORIGINAL / "manage.py").exists():
        sys.exit(f"The original is not at {ORIGINAL}; set CONTRACTMGR to the folder of ContractMgr")
    sys.path[:0] = [str(HERE), str(ORIGINAL)]
    os.environ["DJANGO_SETTINGS_MODULE"] = "oracle_settings"
    os.environ.setdefault("DJANGO_DEBUG", "1")
    import django

    django.setup()


def main():
    setup()
    from django.core.management import call_command
    from django.db import connection

    import db_cases
    import pure_cases

    VECTORS.mkdir(parents=True, exist_ok=True)
    print("Pure modules")
    pure_cases.run(Recorder)
    name = connection.settings_dict["NAME"]
    print(f"Creating the database {connection.settings_dict['TEST']['NAME']} and loading the fixture")
    connection.creation.create_test_db(verbosity=0, autoclobber=True, serialize=False, keepdb=False)
    try:
        call_command("loaddata", str(HERE / "fixture.json"), verbosity=0)
        print("Reports and the database")
        db_cases.run(Recorder, TODAY)
    finally:
        connection.creation.destroy_test_db(name, verbosity=0)
    print("Done: tests/vectors/")


if __name__ == "__main__":
    main()
