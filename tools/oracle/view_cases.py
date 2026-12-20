"""Cases that drive the original's pages with its test client: sequences of interactions with the budgeting area of a
contract (contracts/views.py contract_budget, contract_budget_periods, contract_budget_distribute and _budget.html),
each step posted as a browser posts the area it was shown (every box of the form, with what the person typed), and
after each step what the area shows, the message and the charges stored (tests/vectors/budget-views.json)."""
# @relation(CTR-0014, scope=file)
# @relation(CTR-0015, scope=file)
# @relation(CTR-0016, scope=file)
# @relation(CTR-0034, scope=file)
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
