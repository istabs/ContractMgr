"""Cases that drive the original's pages with its test client: sequences of interactions with the budgeting area of a
contract (contracts/views.py contract_budget, contract_budget_periods, contract_budget_distribute and _budget.html),
each step posted as a browser posts the area it was shown (every box of the form, with what the person typed), and
after each step what the area shows, the message and the charges stored (tests/vectors/budget-views.json); and the
same for editing a tender's plan on its workflow Gantt and replanning it (tenders/views.py tender_plan_preview,
tender_plan_apply, tender_replan, _plan_review.html; tests/vectors/plan-views.json)."""
# @relation(CTR-0014, scope=file)
# @relation(CTR-0015, scope=file)
# @relation(CTR-0016, scope=file)
# @relation(CTR-0034, scope=file)
# @relation(TND-0007, scope=file)
# @relation(TND-0016, scope=file)
# @relation(TND-0017, scope=file)
# @relation(TND-0018, scope=file)
import datetime as dt
from decimal import Decimal
from html.parser import HTMLParser

D = dt.date

# A contract (value, days, forecast mode, charges [key, forecast, plan, real]) and the steps done on its area. A step:
#   {"form": "budget" | "periods", "type": {box: text}}       the boxes of that form as shown, with these typed over
#   {"form": "periods", "type": {...}, "press": "<key>"}      the same, pressing the Delete of that period
#   {"form": "distribute", "press": "<mode>"}                 a button of the forecast distribution
#   {"form": ..., "raw": {name: text}}                        posted as given, not as a browser would (hand-made)
#   {"role": "viewer", ...}                                   posted by a viewer
#   {"view": "viewer"}                                        the contract's page as a viewer reads it
SEQUENCES = {
    "balance": dict(contract=dict(value="10000.00", starts_on=D(2025, 7, 1), ends_on=D(2027, 6, 30)), steps=[
        {"form": "budget", "type": {"forecast-2025": "3000"}},
        {"form": "budget", "type": {"plan-2025": "1.000,00"}},
        {"form": "budget", "type": {"forecast-2026": "5000"}},
        {"form": "budget", "type": {}},
        {"form": "budget", "type": {"real-2026": "123,45", "plan-2026": "9000"}},
        {"form": "budget", "type": {"forecast-2025": ""}},
        {"form": "budget", "type": {"forecast-2025": "20000"}},
        {"form": "budget", "type": {"forecast-2025": "100", "plan-2025": "20000"}},
        {"form": "budget", "type": {"forecast-2027": "1,234"}},
        {"form": "budget", "type": {"plan-2026": "-5"}},
        {"form": "budget", "type": {"real-2025": "999999999999,99"}},
        {"form": "budget", "type": {"real-2025": "1000000000000"}},
        {"form": "budget", "type": {"forecast-2026": "abc", "real-2027": "1"}},
        {"form": "budget", "type": {"forecast-2026": "0"}},
        {"form": "budget", "type": {"plan-2025": "10.000", "real-2025": ""}},
        {"form": "budget", "type": {"forecast-2027": " 2.500,5 € "}},
        {"form": "budget", "raw": {"forecast-2024": "5"}},
        {"form": "budget", "raw": {"nonsense": "1", "forecast-abc": "1", "other-2026": "1", "forecast-": "1"}},
        {"role": "viewer", "form": "budget", "raw": {"forecast-2025": "1"}},
        {"view": "viewer"},
    ]),
    "thirteen months": dict(contract=dict(value="1000.00", starts_on=D(2026, 1, 15), ends_on=D(2027, 2, 14)), steps=[
        {"form": "budget", "type": {"plan-2026": "400"}},
        {"form": "distribute", "press": "monthly"},
        {"form": "distribute", "press": "9x5"},
        {"form": "distribute", "press": "24x7"},
        {"form": "distribute", "press": "annual"},
        {"form": "distribute", "press": "manual"},
        {"form": "budget", "type": {"forecast-2026": "100"}},
        {"form": "distribute", "raw": {"mode": "weekly"}},
        {"form": "distribute", "raw": {}},
        {"role": "viewer", "form": "distribute", "press": "monthly"},
        {"view": "viewer"},
    ]),
    "half to even": dict(contract=dict(value="0.10", starts_on=D(2026, 1, 1), ends_on=D(2029, 12, 31)), steps=[
        {"form": "distribute", "press": "annual"},
        {"form": "distribute", "press": "monthly"},
        {"form": "distribute", "press": "24x7"},
        {"form": "distribute", "press": "9x5"},
    ]),
    "half to even, two years": dict(contract=dict(value="0.05", starts_on=D(2026, 1, 1), ends_on=D(2027, 12, 31)), steps=[
        {"form": "distribute", "press": "annual"},
        {"form": "distribute", "press": "monthly"},
    ]),
    "odd cents": dict(contract=dict(value="10.01", starts_on=D(2026, 3, 10), ends_on=D(2029, 3, 9)), steps=[
        {"form": "distribute", "press": "annual"},
        {"form": "distribute", "press": "monthly"},
        {"form": "distribute", "press": "24x7"},
        {"form": "distribute", "press": "9x5"},
    ]),
    "periods": dict(contract=dict(value="5000.00", starts_on=D(2026, 1, 1), ends_on=D(2026, 12, 31)), steps=[
        {"form": "periods", "type": {"new_key": "2026-q2", "new_plan": "100"}},
        {"form": "periods", "type": {"new_key": "2026-M4", "new_forecast": "50,5"}},
        {"form": "periods", "type": {"new_key": "2026-M04-e", "new_real": "3"}},
        {"form": "periods", "type": {"new_key": "2026-e", "new_plan": "7"}},
        {"form": "periods", "type": {"new_key": "2026-q3-E", "new_forecast": "6"}},
        {"form": "periods", "type": {"new_key": "2026-Q2", "new_forecast": "1"}},
        {"form": "periods", "type": {"p:2026-M04:plan": "8"}},
        {"form": "periods", "type": {"p:2026-e:real": "2"}, "press": "2026-M04-e"},
        {"form": "periods", "type": {"p:2026-e:forecast": "", "p:2026-e:plan": "", "p:2026-e:real": ""}},
        {"form": "periods", "type": {"p:2026-Q2:real": "4", "new_key": "2026-Q5", "new_plan": "1"}},
        {"form": "periods", "type": {"new_key": "2026", "new_plan": "1"}},
        {"form": "periods", "type": {"new_key": "2026-Q3", "new_plan": "-1"}},
        {"form": "periods", "type": {"new_key": "2026-Q4", "new_plan": "0,001"}},
        {"form": "periods", "type": {"new_key": "2027-Q1", "new_plan": "10"}},
        {"form": "periods", "type": {}},
        {"form": "periods", "type": {"new_plan": "5"}},
        {"form": "periods", "type": {"new_key": "2026-M12", "new_plan": "999999999999,99"}},
        {"form": "periods", "type": {"new_key": "2026-M11", "new_plan": "1000000000000"}},
        {"form": "periods", "type": {"p:2026-M04:plan": "9"}, "press": "2026-M04"},
        {"form": "periods", "raw": {"delete": "2026-Q4"}},
        {"form": "periods", "raw": {"delete": "2026"}},
        {"form": "budget", "type": {"forecast-2026": "1000"}},
        {"role": "viewer", "form": "periods", "raw": {"new_key": "2026-Q1", "new_plan": "1"}},
        {"view": "viewer"},
    ]),
    "no term": dict(contract=dict(value="1000.00"), steps=[
        {"form": "distribute", "press": "monthly"},
        {"form": "distribute", "press": "manual"},
        {"form": "periods", "type": {"new_key": "2026-Q1", "new_plan": "1"}},
        {"form": "budget", "raw": {"forecast-2026": "5"}},
        {"view": "viewer"},
    ]),
    "no value": dict(contract=dict(starts_on=D(2026, 1, 1), ends_on=D(2027, 12, 31)), steps=[
        {"form": "budget", "type": {"forecast-2026": "5", "plan-2026": "6"}},
        {"form": "distribute", "press": "monthly"},
        {"view": "viewer"},
    ]),
    "zero value": dict(contract=dict(value="0.00", starts_on=D(2026, 1, 1), ends_on=D(2027, 12, 31)), steps=[
        {"form": "budget", "type": {"forecast-2026": "0"}},
        {"form": "budget", "type": {"plan-2026": "0,01"}},
        {"form": "distribute", "press": "monthly"},
    ]),
    "one day": dict(contract=dict(value="0.01", starts_on=D(2026, 12, 31), ends_on=D(2026, 12, 31)), steps=[
        {"form": "distribute", "press": "9x5"},
        {"form": "distribute", "press": "24x7"},
        {"form": "budget", "type": {"forecast-2026": "0,02"}},
    ]),
    "over ten years": dict(contract=dict(value="999999999999.99", starts_on=D(2026, 1, 1), ends_on=D(2037, 6, 30)), steps=[
        {"form": "distribute", "press": "monthly"},
        {"form": "budget", "type": {"forecast-2030": "1"}},
        {"form": "distribute", "press": "9x5"},
        {"form": "budget", "type": {"plan-2036": "999999999999,99"}},
    ]),
    "outside years": dict(contract=dict(value="1000.00", starts_on=D(2026, 1, 1), ends_on=D(2027, 12, 31), forecast_dist="monthly",
                                        charges=[["2024", "10.00", None, None], ["2030", None, None, "5.00"], ["2025-Q4", "1.00", None, None]]), steps=[
        {"form": "budget", "type": {"forecast-2024": "20"}},
        {"form": "budget", "type": {"real-2030": ""}},
        {"form": "budget", "type": {"forecast-2025": "1"}},
        {"form": "budget", "type": {"forecast-2027": "1500"}},
        {"form": "distribute", "press": "annual"},
        {"view": "viewer"},
    ]),
    "real dates": dict(contract=dict(value="1234.56", starts_on=D(2025, 1, 1), ends_on=D(2025, 12, 31), real_starts_on=D(2025, 3, 1),
                                     real_ends_on=D(2026, 2, 28)), steps=[
        {"form": "distribute", "press": "monthly"},
        {"form": "budget", "type": {"plan-2025": "1000"}},
    ]),
    "contract date": dict(contract=dict(value="999.99", contract_date=D(2026, 11, 15), ends_on=D(2027, 1, 31)), steps=[
        {"form": "distribute", "press": "annual"},
        {"form": "distribute", "press": "9x5"},
    ]),
}


class Area(HTMLParser):
    """The budgeting area as tokens that do not depend on how the markup is written: each form (with its kind and
    whether it asks before sending), cell, end of a row, box (name=value), button (name=value, pressed) and piece of
    text, in order; the message apart. `inputs[form]` are the boxes of each form as a browser would send them."""

    def __init__(self, html):
        super().__init__(convert_charrefs=True)
        self.tokens, self.inputs, self.message = [], {}, None
        self.depth, self.form, self.msg = 0, None, None
        self.feed(html)
        self.close()

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "section" and a.get("id") == "budget":
            self.depth = 1
            return
        if not self.depth:
            return
        if tag == "section":
            self.depth += 1
        if tag == "form":
            action = a.get("action", "")
            self.form = "distribute" if action.endswith("/distribute/") else "periods" if action.endswith("/periods/") else "budget"
            self.inputs.setdefault(self.form, {})
            self.tokens.append("form " + self.form + (" confirm" if "confirm(" in (a.get("onsubmit") or "") else ""))
        elif tag == "p" and "msg" in (a.get("class") or "").split():
            self.msg = [c for c in a["class"].split() if c != "msg"][0]
            self.message = [self.msg, ""]
        elif tag in ("td", "th"):
            self.tokens.append("|")
        elif tag == "input":
            if a.get("name") == "csrfmiddlewaretoken":
                return
            self.tokens.append("input " + a.get("name", "") + "=" + (a.get("value") or ""))
            if self.form:
                self.inputs[self.form][a.get("name", "")] = a.get("value") or ""
        elif tag == "button":
            on = " pressed" if a.get("aria-pressed") == "true" else ""
            self.tokens.append("button " + (a["name"] + "=" + a.get("value", "") if a.get("name") else "") + on)

    def handle_endtag(self, tag):
        if not self.depth:
            return
        if tag == "section":
            self.depth -= 1
        elif tag == "tr":
            self.tokens.append("/tr")
        elif tag == "form":
            self.tokens.append("/form")
            self.form = None
        elif tag == "p" and self.msg:
            self.msg = None

    def handle_data(self, data):
        if not self.depth:
            return
        text = " ".join(data.split())
        if not text:
            return
        if self.msg:
            self.message[1] = (self.message[1] + " " + text).strip()
        else:
            self.tokens.append(text)


def budget_views(R):
    """Each sequence over a fresh contract of a tenant of its own: the step as posted, the answer of the area (HTMX, as
    the page sends it), the charges stored after it sorted by key, and the mode."""
    from django.test import Client
    from django.test.utils import setup_test_environment, teardown_test_environment

    from contracts.models import Contract, ContractCharge
    from tenants.context import use_tenant
    from tenants.models import Role
    from tenants.tests.helpers import make_tenant, make_user

    r = R("contracts/views.py (budgeting area)", "contract_budget, contract_budget_periods and contract_budget_distribute driven "
          "by the test client as the page drives them (HX-Request), over the sequences of the constants; a step records what "
          "was posted, the status, the message, the area's tokens (Area in tools/oracle/view_cases.py), the charges [key, "
          "forecast, plan, real] sorted by key and the mode after it")
    r.constant("sequences", SEQUENCES)
    setup_test_environment()
    try:
        tenant = make_tenant("budgetviews")
        editor, viewer = Client(), Client()
        editor.force_login(make_user("bv-editor", tenant, Role.EDITOR))
        viewer.force_login(make_user("bv-viewer", tenant, Role.VIEWER))
        dec = lambda v: None if v is None else Decimal(v)  # noqa: E731
        hx = {"HX-Request": "true"}
        for name, seq in SEQUENCES.items():
            spec = dict(seq["contract"])
            charges = spec.pop("charges", [])
            with use_tenant(tenant):
                c = Contract(number="V-" + name, **{k: (dec(v) if k == "value" else v) for k, v in spec.items()})
                c.save()
                for key, f, p, rl in charges:
                    ContractCharge.objects.create(contract=c, key=key, forecast=dec(f), plan=dec(p), real=dec(rl))
            base = f"/t/{tenant.slug}/contracts/{c.pk}/"
            urls = {"budget": base + "budget/", "periods": base + "budget/periods/", "distribute": base + "budget/distribute/"}

            def page(client):
                return Area(client.get(base).content.decode())

            shown = page(editor)
            steps = [{"area": shown.tokens}]
            for step in seq["steps"]:
                out = {}
                if "view" in step:
                    out["area"] = page(viewer).tokens
                else:
                    form = step["form"]
                    if "raw" in step:
                        data = dict(step["raw"])
                    elif form == "distribute":
                        data = {"mode": step["press"]}
                    else:
                        data = dict(shown.inputs.get(form, {}))
                        data.update(step["type"])
                        if "press" in step:
                            data["delete"] = step["press"]
                    out["posted"] = data
                    response = (viewer if step.get("role") == "viewer" else editor).post(urls[form], data, headers=hx)
                    out["status"] = response.status_code
                    if response.status_code == 200:
                        area = Area(response.content.decode())
                        out["message"] = area.message
                        out["area"] = area.tokens
                    shown = page(editor)
                with use_tenant(tenant):
                    after = Contract.objects.get(pk=c.pk)
                    out["charges"] = [[x.key, x.forecast, x.plan, x.real] for x in sorted(after.charges.all(), key=lambda x: x.key)]
                    out["forecast_dist"] = after.forecast_dist
                steps.append(out)
            r.record("sequence", [name], steps)
    finally:
        teardown_test_environment()
    r.write("budget-views.json")


# ---- editing a tender's plan (tenders/views.py tender_plan_preview, tender_plan_apply, tender_replan; _detail.html's
# workflow Gantt and _plan_review.html), M7

OFFSETS_CPUB = {"start": 0, "reqs": 14, "ismn": 32, "prep": 72, "tramit": 100, "contr": 150, "done": 180, "handover": 181}
PLANNED = {"go": [None, D(2026, 1, 1)], "start": [D(2026, 1, 11), None], "reqs": [D(2026, 1, 21), None], "ismn": [D(2026, 2, 10), None],
           "prep": [D(2026, 3, 12), None]}
ALL_NINE = {"go": [None, D(2026, 1, 1)], "start": [D(2026, 1, 11), None], "reqs": [D(2026, 1, 21), None], "ismn": [D(2026, 2, 10), None],
            "prep": [D(2026, 3, 12), None], "tramit": [D(2026, 4, 30), None], "contr": [D(2026, 6, 1), None], "done": [D(2026, 6, 30), None],
            "handover": [D(2026, 7, 15), None]}

# A tender (its phases {key: [due, real]}, state, procedure type {code, offsets}), the day the page is drawn on, and the
# steps done on its page. A step:
#   {"preview": [mode, phase, end]}       a bar's end dropped: the page asks for the review, with the plan's base as drawn
#   {"apply": true}                       Apply in the review window last shown: its hidden boxes, as the browser posts them
#   {"replan": true}                      Replan due dates, confirmed (HTMX, in place)
#   {"raw": "preview" | "apply", "data": {...}}   posted as given, not as the page would (hand-made)
#   {"elsewhere": {"phase": [key, due, real]} | {"aka": text}}   a change made by someone else meanwhile
#   {"role": "viewer", ...}               posted by a viewer
#   {"view": "viewer"}                    the page as a viewer reads it
PLAN_SEQUENCES = {
    "push": dict(today=D(2026, 1, 15), phases=PLANNED, steps=[
        {"preview": ["push", "reqs", "2026-01-28"]},
        {"apply": True},
        {"preview": ["push", "reqs", "2026-01-28"]},
        {"raw": "apply", "data": {"mode": "push", "phase": "reqs", "end": "2026-01-28"}},
        {"preview": ["push", "reqs", "2026-01-11"]},
        {"preview": ["push", "reqs", "2026-01-12"]},
        {"apply": True},
        {"preview": ["push", "prep", "2026-03-01"]},
        {"apply": True},
        {"preview": ["push", "start", "2026-01-02"]},
        {"apply": True},
        {"preview": ["push", "start", "2026-01-01"]},
    ]),
    "squeeze": dict(today=D(2026, 1, 15), phases=PLANNED, steps=[
        {"preview": ["squeeze", "reqs", "2026-04-01"]},
        {"apply": True},
        {"preview": ["squeeze", "start", "2026-05-17"]},
        {"apply": True},
        {"preview": ["squeeze", "reqs", "2026-01-18"]},
        {"preview": ["squeeze", "reqs", "2026-01-19"]},
        {"apply": True},
        {"preview": ["squeeze", "start", "2026-01-05"]},
        {"apply": True},
        {"preview": ["squeeze", "start", "2026-01-05"]},
        {"preview": ["squeeze", "start", "2026-01-04"]},
    ]),
    "out of order": dict(today=D(2026, 1, 15), phases={**PLANNED, "reqs": [D(2026, 2, 15), None]}, steps=[
        {"preview": ["squeeze", "start", "2026-04-01"]},
        {"preview": ["push", "ismn", "2026-02-20"]},
        {"preview": ["push", "start", "2026-01-14"]},
        {"apply": True},
    ]),
    "year end": dict(today=D(2026, 12, 15), phases={"go": [None, D(2026, 12, 1)], "start": [D(2026, 12, 20), None],
                                                    "reqs": [D(2026, 12, 30), None], "ismn": [D(2027, 1, 10), None]}, steps=[
        {"preview": ["push", "start", "2027-01-03"]},
        {"apply": True},
        {"preview": ["squeeze", "start", "2027-02-28"]},
        {"apply": True},
        {"preview": ["push", "reqs", "2028-02-29"]},
        {"apply": True},
        {"raw": "preview", "data": {"mode": "push", "phase": "reqs", "end": "2027-02-29"}},
    ]),
    "year 9999": dict(today=D(9999, 1, 15), phases={"go": [None, D(9999, 1, 1)], "start": [D(9999, 1, 20), None],
                                                    "reqs": [D(9999, 2, 20), None], "ismn": [D(9999, 3, 20), None]}, steps=[
        {"preview": ["push", "start", "9999-10-15"]},
        {"preview": ["push", "reqs", "9999-12-31"]},
        {"raw": "apply", "data": {"mode": "push", "phase": "reqs", "end": "9999-12-31"}},
        {"raw": "preview", "data": {"mode": "push", "phase": "reqs", "end": "10000-01-01"}},
        {"preview": ["squeeze", "start", "9999-12-31"]},
        {"preview": ["push", "ismn", "9999-12-31"]},
        {"apply": True},
    ]),
    "changed meanwhile": dict(today=D(2026, 1, 15), phases=PLANNED, steps=[
        {"preview": ["push", "reqs", "2026-01-28"]},
        {"elsewhere": {"phase": ["reqs", D(2026, 1, 22), None]}},
        {"apply": True},
        {"preview": ["push", "reqs", "2026-01-28"]},
        {"elsewhere": {"aka": "Renamed elsewhere"}},
        {"apply": True},
        {"preview": ["push", "ismn", "2026-02-20"]},
        {"elsewhere": {"phase": ["start", D(2026, 1, 11), D(2026, 1, 10)]}},
        {"apply": True},
    ]),
    "no real go": dict(today=D(2026, 1, 15), phases={**PLANNED, "go": [D(2026, 1, 1), None]}, steps=[
        {"raw": "preview", "data": {"mode": "push", "phase": "reqs", "end": "2026-01-28"}},
        {"raw": "apply", "data": {"mode": "push", "phase": "reqs", "end": "2026-01-28"}},
    ]),
    "a phase done": dict(today=D(2026, 2, 15), phases={**PLANNED, "ismn": [D(2026, 2, 10), D(2026, 2, 9)]}, steps=[
        {"preview": ["push", "reqs", "2026-01-28"]},
        {"preview": ["squeeze", "start", "2026-04-01"]},
        {"preview": ["push", "prep", "2026-03-20"]},
        {"apply": True},
    ]),
    "closed": dict(today=D(2026, 8, 1), state="sucesso", phases={k: [v[0] or D(2026, 1, 1), v[0] or D(2026, 1, 1)] for k, v in ALL_NINE.items()},
                   steps=[
        {"raw": "preview", "data": {"mode": "push", "phase": "start", "end": "2026-01-20"}},
        {"raw": "apply", "data": {"mode": "squeeze", "phase": "handover", "end": "2026-09-01"}},
    ]),
    "all nine": dict(today=D(2026, 3, 1), phases=ALL_NINE, steps=[
        {"preview": ["push", "start", "2026-01-14"]},
        {"apply": True},
        {"preview": ["squeeze", "start", "2026-12-31"]},
        {"apply": True},
        {"preview": ["squeeze", "start", "2026-01-09"]},
        {"preview": ["squeeze", "start", "2026-01-10"]},
        {"apply": True},
        {"preview": ["push", "handover", "2026-01-11"]},
        {"apply": True},
    ]),
    "no phases": dict(today=D(2026, 1, 15), phases={"go": [None, D(2026, 1, 1)]}, steps=[
        {"raw": "preview", "data": {"mode": "push", "phase": "start", "end": "2026-01-20"}},
        {"raw": "preview", "data": {"mode": "squeeze", "phase": "start", "end": "2026-01-20"}},
    ]),
    "one phase": dict(today=D(2026, 1, 15), phases={"go": [None, D(2026, 1, 1)], "start": [D(2026, 1, 11), None]}, steps=[
        {"preview": ["push", "start", "2026-01-02"]},
        {"apply": True},
        {"preview": ["squeeze", "start", "2026-01-01"]},
        {"preview": ["squeeze", "start", "2026-03-01"]},
        {"apply": True},
    ]),
    "a gap": dict(today=D(2026, 1, 15), phases={**PLANNED, "ismn": [None, None]}, steps=[
        {"raw": "preview", "data": {"mode": "push", "phase": "prep", "end": "2026-03-20"}},
        {"preview": ["push", "start", "2026-01-15"]},
        {"apply": True},
        {"preview": ["squeeze", "start", "2026-02-01"]},
        {"apply": True},
    ]),
    "hand-made": dict(today=D(2026, 1, 15), phases=PLANNED, steps=[
        {"raw": "preview", "data": {}},
        {"raw": "apply", "data": {}},
        {"raw": "preview", "data": {"mode": "pull", "phase": "reqs", "end": "2026-01-28"}},
        {"raw": "preview", "data": {"mode": "push", "phase": "go", "end": "2026-01-28"}},
        {"raw": "preview", "data": {"mode": "push", "phase": "nope", "end": "2026-01-28"}},
        {"raw": "preview", "data": {"mode": "push", "phase": "reqs", "end": "2026-02-30"}},
        {"raw": "preview", "data": {"mode": "push", "phase": "reqs", "end": "26/01/2026"}},
        {"raw": "preview", "data": {"mode": "push", "phase": "reqs", "end": "2026-01-28\n"}},
        {"raw": "preview", "data": {"mode": "push", "phase": "reqs", "end": "\"><script>x</script>"}},
        {"raw": "preview", "data": {"mode": "push", "phase": "reqs", "end": "2026-01-28", "base": "<b>\"x\"</b>"}},
        {"raw": "preview", "data": {"mode": "push", "phase": "reqs", "end": "2026-01-28", "base": ""}},
        {"raw": "apply", "data": {"mode": "push", "phase": "reqs", "end": "2026-01-28", "base": ""}},
        {"raw": "apply", "data": {"mode": "push", "phase": "reqs", "end": "2026-01-28", "base": "2026-01-11,2026-01-21,2026-02-10,2026-03-12,,,,"}},
    ]),
    "viewer": dict(today=D(2026, 1, 15), phases=PLANNED, steps=[
        {"role": "viewer", "preview": ["push", "reqs", "2026-01-28"]},
        {"role": "viewer", "raw": "apply", "data": {"mode": "push", "phase": "reqs", "end": "2026-01-28"}},
        {"role": "viewer", "replan": True},
        {"view": "viewer"},
    ]),
    "replan": dict(today=D(2026, 1, 15), type={"code": "cPub", "offsets": OFFSETS_CPUB}, phases={"go": [None, D(2026, 1, 1)]}, steps=[
        {"replan": True},
        {"replan": True},
        {"preview": ["push", "ismn", "2026-02-10"]},
        {"apply": True},
        {"replan": True},
        {"elsewhere": {"phase": ["go", None, D(2026, 3, 1)]}},
        {"replan": True},
    ]),
    "replan, some offsets": dict(today=D(2026, 1, 15), type={"code": "ajD", "offsets": {"start": 7, "reqs": 34}},
                                 phases={**PLANNED, "prep": [D(2026, 5, 1), D(2026, 4, 1)]}, steps=[
        {"replan": True},
        {"preview": ["push", "reqs", "2026-02-07"]},
    ]),
    "replan, an offset for go": dict(today=D(2026, 1, 15), type={"code": "G", "offsets": {"go": 5, "start": 10}},
                                     phases={"go": [None, D(2026, 1, 1)]}, steps=[{"replan": True}]),
    "replan, no type": dict(today=D(2026, 1, 15), phases=PLANNED, steps=[{"replan": True}]),
    "replan, a type without offsets": dict(today=D(2026, 1, 15), type={"code": "none", "offsets": {}}, phases=PLANNED, steps=[{"replan": True}]),
    "replan, no real go": dict(today=D(2026, 1, 15), type={"code": "cPub", "offsets": OFFSETS_CPUB}, phases={**PLANNED, "go": [D(2026, 1, 1), None]},
                               steps=[{"replan": True}]),
    "replan past 9999": dict(today=D(2026, 1, 15), type={"code": "far", "offsets": {"start": 0, "reqs": 400}},
                             phases={"go": [None, D(9999, 6, 1)]}, steps=[{"replan": True}]),
    "replan, closed": dict(today=D(2026, 8, 1), state="cancelado", type={"code": "cPub", "offsets": OFFSETS_CPUB},
                           phases={"go": [None, D(2026, 1, 1)], "start": [None, D(2026, 2, 1)]}, steps=[{"replan": True}]),
}


class Workflow(HTMLParser):
    """The Workflow section of a tender's page (from <h2>Workflow</h2> to the end of "Due and real dates"), or the
    review of _plan_review.html, as tokens that do not depend on how the markup is written: each element with the
    attributes that change what is shown (not the addresses, the methods or the CSRF box), its end, and each piece of
    text; the message apart. `inputs` are the boxes of the review's form, as a browser would send them."""

    SKIP = {"href", "action", "method", "data-preview-url", "data-form"}

    def __init__(self, html, whole=False):
        super().__init__(convert_charrefs=True)
        self.tokens, self.inputs, self.message, self.msg = [], {}, None, None
        start = 0 if whole else html.find("<h2>Workflow</h2>")
        end = len(html) if whole else html.find("</details>", start) + len("</details>")
        for m in __import__("re").finditer(r'<p class="msg ([a-z]+)"[^>]*>(.*?)</p>', html):
            if not whole and self.message is None:
                self.message = [m.group(1), " ".join(__import__("html").unescape(m.group(2)).split())]
        self.feed(html[start:end] if start >= 0 else "")
        self.close()

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "input" and a.get("name") == "csrfmiddlewaretoken":
            return
        if tag == "p" and "msg" in (a.get("class") or "").split():
            self.msg = True
            self.message = [[c for c in a["class"].split() if c != "msg"][0], ""]
        if tag == "input" and a.get("type") == "hidden":
            self.inputs[a.get("name", "")] = a.get("value") or ""
        kept = sorted((k, "" if v is None else v) for k, v in attrs if k not in self.SKIP and not k.startswith("hx-"))
        self.tokens.append(tag + "".join(" " + k + "=" + v for k, v in kept))

    def handle_endtag(self, tag):
        if tag == "p" and self.msg:
            self.msg = None
        self.tokens.append("/" + tag)

    def handle_data(self, data):
        text = " ".join(data.split())
        if not text:
            return
        if self.msg:
            self.message[1] = (self.message[1] + " " + text).strip()
        self.tokens.append(text)


def plan_views(R):
    """Each sequence over a fresh tender of a tenant of its own, on the day of the sequence: the step as posted, the
    status (or the exception the original raised), the review (preview) or the message, the Workflow section of the
    page as the editor sees it after the step, and the phases stored [key, due, real]."""
    from unittest import mock

    from django.test import Client
    from django.test.utils import setup_test_environment, teardown_test_environment
    from django.utils import timezone

    from tenants.context import use_tenant
    from tenants.models import Role
    from tenants.tests.helpers import make_tenant, make_user
    from tenders import services
    from tenders.models import Tender, TenderType

    r = R("tenders/views.py (editing the plan)", "tender_plan_preview, tender_plan_apply and tender_replan driven by the test "
          "client as the page drives them, over the sequences of the constants: the preview and the replan with HX-Request, "
          "Apply as the review's form posts it (then the page it goes back to); a step records what was posted, the status "
          "or the exception, the review's tokens and boxes, the message, the Workflow section's tokens (Workflow in "
          "tools/oracle/view_cases.py) and the phases [key, due, real] after it")
    r.constant("sequences", PLAN_SEQUENCES)
    setup_test_environment()
    try:
        tenant = make_tenant("planviews")
        users = make_user("pv-editor", tenant, Role.EDITOR), make_user("pv-viewer", tenant, Role.VIEWER)
        hx = {"HX-Request": "true"}
        types = {}
        for name, seq in PLAN_SEQUENCES.items():
            editor, viewer = Client(raise_request_exception=False), Client(raise_request_exception=False)  # no message left over
            editor.force_login(users[0])
            viewer.force_login(users[1])
            with use_tenant(tenant):
                ttype = None
                if seq.get("type"):
                    code = seq["type"]["code"]
                    if code not in types:
                        types[code] = TenderType.objects.create(code=code, phase_offsets=dict(seq["type"]["offsets"]))
                    ttype = types[code]
                t = services.create_tender(aka="Plan " + name, state=seq.get("state", "go"), tender_type=ttype)
                for key, (due, real) in seq["phases"].items():
                    p = t.phases.get(phase=key)
                    p.due_on, p.real_on = due, real
                    p.save()
            base = f"/t/{tenant.slug}/tenders/{t.pk}/"
            urls = {"preview": base + "plan/", "apply": base + "plan/apply/", "replan": base + "replan/"}

            def stored():
                with use_tenant(tenant):
                    found = {p.phase: p for p in Tender.objects.get(pk=t.pk).phases.all()}
                return [[k, found[k].due_on, found[k].real_on] for k in services.workflow.PHASES]

            with mock.patch.object(timezone, "localdate", lambda *a, **k: seq["today"]):
                def page(client):
                    response = client.get(base)
                    seen = Workflow(response.content.decode() if response.status_code == 200 else "")
                    seen.status = response.status_code  # the original fails to draw some pages (an axis past 9999)
                    return seen

                shown, review = page(editor), None
                steps = [{"workflow": shown.tokens, "page": shown.status, "message": shown.message, "phases": stored()}]
                for step in seq["steps"]:
                    out = {}
                    client = viewer if step.get("role") == "viewer" else editor
                    if "view" in step:
                        seen = page(viewer)
                        out.update(workflow=seen.tokens, page=seen.status, message=seen.message)
                        steps.append(out)
                        continue
                    if "elsewhere" in step:
                        with use_tenant(tenant):
                            change = step["elsewhere"]
                            if "phase" in change:
                                key, due, real = change["phase"]
                                p = Tender.objects.get(pk=t.pk).phases.get(phase=key)
                                p.due_on, p.real_on = due, real
                                p.save()
                            else:
                                Tender.objects.filter(pk=t.pk).update(aka=change["aka"])
                        out["phases"] = stored()
                        steps.append(out)
                        continue
                    if "preview" in step:
                        mode, phase, end = step["preview"]
                        kind, data = "preview", {"mode": mode, "phase": phase, "end": end, "base": shown_base(shown)}
                    elif "apply" in step:
                        kind, data = "apply", dict(review.inputs) if review else {}
                    elif "replan" in step:
                        kind, data = "replan", {}
                    else:
                        kind, data = step["raw"], dict(step["data"])
                    out["posted"] = data
                    response = client.post(urls[kind], data, **({"headers": hx} if kind != "apply" else {}))
                    out["status"] = response.status_code
                    if response.status_code == 500:
                        out["error"] = type(response.exc_info[1]).__name__ if getattr(response, "exc_info", None) else "500"
                    if response.status_code == 200 and kind == "preview":
                        review = Workflow(response.content.decode(), whole=True)
                        out["review"] = review.tokens
                        out["inputs"] = review.inputs
                    shown = page(editor)
                    if response.status_code == 200 and kind == "replan":
                        answer = Workflow(response.content.decode())
                        out["message"] = answer.message
                        out["answer"] = answer.tokens == shown.tokens  # the detail in place is the page drawn again
                    elif kind == "apply" and response.status_code == 302:
                        out["message"] = shown.message
                    out["workflow"] = shown.tokens
                    out["page"] = shown.status
                    out["phases"] = stored()
                    steps.append(out)
            r.record("sequence", [name], steps)
    finally:
        teardown_test_environment()
    r.write("plan-views.json")


def shown_base(area):
    """The plan's base as the page drew it (data-base of the chart), as plan-edit.js sends it; "" without a chart."""
    for tok in area.tokens:
        if tok.startswith("div ") and " data-base=" in tok:
            return tok.split(" data-base=", 1)[1].split(" data-days=", 1)[0]
    return ""
