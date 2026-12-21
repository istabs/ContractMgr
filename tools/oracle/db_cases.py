"""Cases that need the original's database: the order of names (PostgreSQL collations), the order of the list pages,
journal links, and every report builder over the fixture (tools/oracle/fixture.json, which converts to example/)."""
# @relation(STO-0017, scope=file)
import datetime as dt
import json
import random
from decimal import Decimal
from pathlib import Path

from django.db import connection
from django.db.models import Count

D = dt.date

NAMES = ["DGA", "dga", "Dga", "Apps", "apps", "Água", "agua", "Agua", "água", "Ágata", "Abc", "abc", "ABC", "Ábaco", "aba", "Zé", "ze",
         "Ze", "Éclair", "eclair", "Eclair", "Évora", "Ö", "O", "o", "Óbidos", "Ostra", "Ñu", "nu", "Çedilha", "cedilha", "ß", "ss",
         "Straße", "Strasse", "æ", "ae", "Œuvre", "oeuvre", "Ølstykke", "Łódź", "Lodz", "10", "9", "1", "100", "10a", "a10", "A 1",
         "A-1", "A_1", "A.1", "A1", "a1", " lead", "lead", "_x", "-x", ".x", "(x)", "[x]", "€", "$", "#1", "@", "~", "😀", "e\u0301",
         "é", "İstanbul", "istanbul", "Ω", "ω", "日本", "中文", "한국", "Δ", "ﬁ", "fi", "ŉ", "Ǆ", "ǆ", "Ⅻ", "xii", "²", "2", "½", "1/2",
         "", "z", "Z", "Zz", "zZ", "Outsystems", "OutSystems", "out systems", "Formação", "Formacao", "Comunicações", "Comunicacoes"]


def corpus():
    """600 short strings over letters with and without accents, case, digits, punctuation, spaces, symbols without a
    weight in the database's collation, combining marks and characters outside the BMP: both collations and lower()."""
    rng = random.Random(17)
    pool = list("aAbBcCeEoOzZáÁàÃãâçÇéÉêíóÔõúüñßæœøåÅ0123456789 -_./()[]#@€$%&+'\"’–—“”ªº²½ΔΩωσςΣ中日한😀") + [
        "e\u0301", "\u0301", "\u00a0", "\t", "ǅ", "İ", "ﬁ", "Ⅻ", "\u212b", "Ǆ", "\u212a"]
    out = {}
    while len(out) < 600:
        out["".join(rng.choice(pool) for _ in range(rng.randint(1, 6)))] = None
    return list(out)


def names(R):
    r = R("names", "the order of names in the original: lists sort lower(x) with the ICU collation (und-x-icu); "
          "the scope tree and Django's default orderings use the database's collation")
    with connection.cursor() as c:
        c.execute("select datcollate, datlocprovider from pg_database where datname = current_database()")
        r.constant("database_collation", list(c.fetchone()))
        for name, sql in [
            ("icu_lower", 'select x from unnest(%s::text[]) x order by lower(x) collate "und-x-icu", x'),
            ("icu", 'select x from unnest(%s::text[]) x order by x collate "und-x-icu"'),
            ("database_lower", "select x from unnest(%s::text[]) x order by lower(x), x"),
            ("database", "select x from unnest(%s::text[]) x order by x"),
        ]:
            for chunk in (NAMES, NAMES[::-1], corpus()):
                c.execute(sql, [chunk])
                r.record(name, [chunk], [row[0] for row in c.fetchall()])
        for chunk in (NAMES, corpus()):
            c.execute("select x, lower(x), upper(x) from unnest(%s::text[]) x", [chunk])
            r.record("lower_upper", [chunk], [list(row) for row in c.fetchall()])
    r.write("names.json")


def collation_data():
    """app/js/domain/collation-data.js: what the port needs to order names as the original's database does (names.js).

    - weights: the libc collation of the database (en_US.UTF-8 on macOS, four forward levels). strxfrm gives the
      weights of each character; strcoll compares, level by level, the weights of the characters of each string (a
      character without weights is ignored, a level that is the start of the other comes first), then the code
      points. The level separator (1) is also a weight, so each character's split into levels is
      the one that reproduces the keys of the character doubled and next to others. strxfrm refuses Å (U+00C5) and
      the Ångström sign (U+212B), which strcoll orders as an uppercase å; they get å's weights with that case.
    - lower, upper: PostgreSQL's lower() and upper() (towlower and towupper, character by character), as runs of code
      points. upper() is how the original tells two names apart (Django's iexact is UPPER(a) = UPPER(b)).
    The result is checked against strcoll on random strings before it is written."""
    import itertools
    import locale

    with connection.cursor() as c:
        c.execute("select datcollate, datlocprovider from pg_database where datname = current_database()")
        collate, provider = c.fetchone()
        assert provider == "c", f"the database collation is {collate}/{provider}, not libc"
        c.execute("select c, ascii(lower(chr(c))) from generate_series(1, 1114111) c "
                  "where (c < 55296 or c > 57343) and lower(chr(c)) <> chr(c) order by c")
        lower = c.fetchall()
        c.execute("select c, ascii(upper(chr(c))) from generate_series(1, 1114111) c "
                  "where (c < 55296 or c > 57343) and upper(chr(c)) <> chr(c) order by c")
        upper = c.fetchall()
    saved = locale.setlocale(locale.LC_COLLATE)
    locale.setlocale(locale.LC_COLLATE, collate)
    try:
        def key(s):
            try:
                return [ord(x) for x in locale.strxfrm(s)]
            except OSError:
                return None

        def join(chars):
            out = []
            for level in range(4):
                if level:
                    out.append(1)
                for w in chars:
                    out += w[level]
            return out

        table, refused, open_ = {}, [], {}
        for cp in itertools.chain(range(1, 0xD800), range(0xE000, 0x110000)):
            ch = chr(cp)
            k = key(ch)
            if k is None:
                refused.append(cp)
                continue
            if not k:
                continue
            ones = [i for i, w in enumerate(k) if w == 1]
            good = [s for s in ([k[:a], k[a + 1:b], k[b + 1:c], k[c + 1:]] for a, b, c in itertools.combinations(ones, 3))
                    if join([s, s]) == key(ch + ch)]
            assert good, f"U+{cp:04X}: no split of {k}"
            if len(good) == 1:
                table[cp] = good[0]
            else:
                open_[cp] = good
        for cp, good in open_.items():  # beside characters whose weights are not all 1, which are known by now
            for h in ("\u00e1", "\u00c1", "\u00e6"):
                if len(good) > 1:
                    good = [s for s in good if join([s, table[ord(h)], s]) == key(chr(cp) + h + chr(cp))]
            assert len(good) == 1, f"U+{cp:04X}: {len(good)} splits"
            table[cp] = good[0]
        assert refused == [0xC5, 0x212B], [hex(x) for x in refused]
        ring = table[0xE5]  # å: Å is the same at the first two levels, uppercase at the third, the next at the fourth
        for cp in refused:
            table[cp] = [ring[0], ring[1], [table[0x41][2][0]] + ring[2][1:], [ring[3][0] + 1]]

        def model(a, b):  # level by level, a level that is the start of the other first; then code point order
            for level in range(4):
                ka = [w for x in a if ord(x) in table for w in table[ord(x)][level]]
                kb = [w for x in b if ord(x) in table for w in table[ord(x)][level]]
                if ka != kb:
                    return (ka > kb) - (ka < kb)
            return (a > b) - (a < b)

        rng = random.Random(5)
        pool = list(table) + list(range(1, 0x80)) * 8 + [0x20AC, 0x394, 0x2013, 0xB2, 0x4E2D, 0x1F600]
        for _ in range(200000):
            a, b = ("".join(chr(rng.choice(pool)) for _ in range(rng.randint(0, 5))) for _ in "ab")
            s = locale.strcoll(a, b)
            assert (s > 0) - (s < 0) == model(a, b), (a, b)
    finally:
        locale.setlocale(locale.LC_COLLATE, saved)

    weights = " ".join(":".join([_b36(cp)] + [".".join(_b36(w) for w in level) for level in table[cp]]) for cp in sorted(table))
    runs, upper_runs = _runs(lower), _runs(upper)
    text = f"""// Generated by tools/oracle/oracle.py from the original's database ({collate}): do not edit.
// weights: "<code point>:<level 1>:<level 2>:<level 3>:<level 4>", each level its weights joined by ".", base 36;
// a character not listed has no weight. lower, upper: "<first>:<count>:<step>:<delta>", base 36: PostgreSQL's lower()
// and upper().
// @relation(STO-0017, scope=file)
// @relation(STO-0019, scope=file)
(function (root, factory) {{
  var node = typeof module === 'object' && module.exports;
  var api = factory();
  if (node) module.exports = api;
  else (root.CM = root.CM || {{}}).collationData = api;
}})(typeof self !== 'undefined' ? self : globalThis, function () {{
  'use strict';
  return {{
    collation: {json.dumps(collate)},
    weights: {json.dumps(weights)},
    lower: {json.dumps(" ".join(runs))},
    upper: {json.dumps(" ".join(upper_runs))}
  }};
}});
"""
    path = Path(__file__).resolve().parent.parent.parent / "app" / "js" / "domain" / "collation-data.js"
    path.write_text(text, encoding="utf-8")
    print(f"  {path.name}: {len(table)} weighted characters, {len(lower)} lowercase mappings in {len(runs)} runs, "
          f"{len(upper)} uppercase in {len(upper_runs)}")


def _runs(pairs):
    """[(code point, code point it maps to)] in order, as runs "<first>:<count>:<step>:<delta>" in base 36: count code
    points from first, step apart, each mapped to itself plus delta."""
    runs, i = [], 0
    while i < len(pairs):
        start, to = pairs[i]
        delta, step, n = to - start, None, 1
        if i + 1 < len(pairs) and pairs[i + 1][1] - pairs[i + 1][0] == delta:
            step = pairs[i + 1][0] - start
            while i + n < len(pairs) and pairs[i + n][1] - pairs[i + n][0] == delta and pairs[i + n][0] - pairs[i + n - 1][0] == step:
                n += 1
        runs.append(f"{_b36(start)}:{_b36(n)}:{_b36(step or 1)}:{'-' if delta < 0 else ''}{_b36(abs(delta))}")
        i += n
    return runs


def _b36(n):
    digits = "0123456789abcdefghijklmnopqrstuvwxyz"
    out = ""
    while True:
        n, d = divmod(n, 36)
        out = digits[d] + out
        if not n:
            return out


def synthetic_tenant(today):
    """A second tenant with contracts and tenders whose values meet every rule of the list order: blanks, nulls,
    equal values, accents, case, planned and archived contracts. Built through the original's services."""
    from contracts import services as cs
    from contracts.models import Contract, ContractCharge, KeyPerson, Supplier, Title
    from scopes import services as ss
    from tenants.context import use_tenant
    from tenants.models import Tenant
    from tenders.models import Tender, TenderType

    tenant = Tenant.objects.create(slug="oracle", name="Oracle")
    rng = random.Random(41)
    with use_tenant(tenant):
        top = [ss.create_scope(name=n) for n in ["Água", "agua 2", "Zeta", "Évora"]]
        leaves = [ss.create_scope(name=n, parent=rng.choice(top)) for n in ["DSCI", "dsci-b", "Óbidos", "obidos", "10", "9"]]
        suppliers = [Supplier.objects.create(name=n) for n in ["Acme", "acme lda", "Ábaco", "Zebra", "10 Lda", "9 Lda", "Ñu"]]
        people = [KeyPerson.objects.create(ref=n) for n in ["CSA", "jpm", "Ana"]]
        types = [TenderType.objects.create(code=n) for n in ["cPub", "AD", "ad2"]]
        numbers = ["", "", "ctr-2026-001", "CTR-2026-002", "12/DGA/2025", "12/dga/2024", "5/DGA/2022", "Ábc-1", "abc-2", "100", "99", "9"]
        akas = ["", "Adobe", "adobe", "Água", "agua", "Zebra", "Éclair", "eclair", "  ", "10 itens", "9 itens"]
        values = [None, Decimal("0"), Decimal("100.00"), Decimal("100.00"), Decimal("99.99"), Decimal("120000.50"), Decimal("1")]
        days = [None, None, D(2024, 1, 1), D(2025, 6, 30), D(2025, 6, 30), D(2026, 12, 10), D(2027, 3, 1)]
        for n in range(36):
            start = rng.choice(days)
            c = Contract(number=rng.choice(numbers), aka=rng.choice(akas), description=f"Contrato {n}\nsegunda linha",
                         value=rng.choice(values), scope=rng.choice(leaves + [None]), supplier=rng.choice(suppliers + [None]),
                         manager=rng.choice(people + [None]), contract_date=rng.choice(days), starts_on=start,
                         ends_on=(start + dt.timedelta(days=rng.choice([30, 365, 800]))) if start and rng.random() < 0.8 else None,
                         archived=rng.random() < 0.2)
            if c.real_starts_on is None and start and rng.random() < 0.3:
                c.real_starts_on = start + dt.timedelta(days=10)
            cs.settle_number(c)
            c.save()
            for key in rng.sample(["2025", "2026", "2026-Q2", "2026-M03-e", "2027", "x"], rng.randint(0, 3)):
                ContractCharge.objects.create(contract=c, key=key, forecast=rng.choice(values), plan=rng.choice(values),
                                              real=rng.choice(values))
        refs = ["", "159/UMC/2018", "159/umc/2018", "20/UMC/2026", "Á/1"]
        for n in range(24):
            Tender.objects.create(internal_id=rng.choice(["", "DGA-1", "dga-2", "Z-9"]), reference=rng.choice(refs), aka=rng.choice(akas),
                                  scope=rng.choice(leaves + [None]), tender_type=rng.choice(types + [None]),
                                  state=rng.choice(["lead", "go", "tramitacao", "contrato", "sucesso", "perdido"]),
                                  state_due=rng.choice(days), price_base=rng.choice(values), archived=rng.random() < 0.15)
        # titles and people with every kind of value, made last and with a generator of their own, so that the
        # records above (and their vectors) keep their ids
        rng = random.Random(43)
        titles = [Title.objects.create(name=n) for n in ["Diretor", "diretora", "Água", "agua 2", "10", "9", "Zé"]]
        for n in range(14):
            KeyPerson.objects.create(ref=f"{rng.choice(['p', 'P', 'Á', 'z'])}{n}", name=rng.choice(["", "Ana", "ana", "Óscar", "oscar", "  "]),
                                     title=rng.choice(titles + [None]), organisation=rng.choice(["", "UMC", "umc", "Éter"]),
                                     role=rng.choice(["", "Gestor", "gestor", "10"]))
        # scopes that ended, for the line of the price chart: one before the day of the vectors, one after it
        from scopes.models import Scope
        Scope.objects.filter(pk=top[2].pk).update(ended=D(2026, 6, 30))
        Scope.objects.filter(pk=leaves[2].pk).update(ended=D(2027, 3, 1))
    return tenant


def list_orders(R, tenant):
    from contracts import sorting
    from contracts.models import Contract, KeyPerson, Supplier, Title
    from tenants.context import use_tenant
    from tenders import sorting as tsorting
    from tenders.models import Tender

    r = R("list orders", "the order of the list pages for each sort, over a synthetic tenant: rows are recorded with the "
          "fields the order uses, and the result is the order of their ids")
    with use_tenant(tenant):
        rows = [{"id": c.pk, "number": c.number, "aka": c.aka, "supplier": c.supplier.name if c.supplier else None,
                 "scope": c.scope.name if c.scope else None, "value": c.value, "contract_date": c.contract_date, "starts_on": c.starts_on,
                 "archived": c.archived} for c in Contract.objects.select_related("supplier", "scope").order_by("pk")]
        r.constant("contracts", rows)
        r.record("contracts", [""], list(Contract.objects.values_list("pk", flat=True)))
        for raw in ["number", "-number", "name", "-name", "supplier", "-supplier", "scope", "-scope", "value", "-value", "date", "-date",
                    "period", "-period", "state", "-state", "state,-value", "supplier,name", "-scope,number,value"]:
            keys = sorting.parse_sort(raw)
            qs = Contract.objects.order_by(*sorting.order_by(keys), *Contract._meta.ordering)
            r.record("contracts", [raw], list(qs.values_list("pk", flat=True)))
        base = Tender.objects.select_related("scope", "tender_type").annotate(**tsorting.annotations())
        r.constant("tenders", [{"id": t.pk, "reference": t.reference, "internal_id": t.internal_id, "aka": t.aka,
                                "scope": t.scope.name if t.scope else None, "type": t.tender_type.code if t.tender_type else None,
                                "state": t.state, "state_due": t.state_due, "price_base": t.price_base, "archived": t.archived}
                               for t in base.order_by("pk")])
        r.record("tenders", [""], list(base.values_list("pk", flat=True)))
        for raw in ["reference", "-reference", "name", "scope", "type", "-type", "state", "-state", "due", "-due", "price", "-price",
                    "type,-due"]:
            keys = sorting.parse_sort(raw, tsorting.COLUMNS)
            qs = base.order_by(*sorting.order_by(keys, tsorting.COLUMNS), *Tender._meta.ordering)
            r.record("tenders", [raw], list(qs.values_list("pk", flat=True)))
        for model, name, columns in [(Supplier, "supplier", sorting.SUPPLIER_COLUMNS), (KeyPerson, "person", sorting.PERSON_COLUMNS),
                                     (Title, "title", sorting.TITLE_COLUMNS)]:
            qs = model.objects.annotate(**sorting.lookup_annotations(name))
            r.constant(name + "s", list(qs.order_by("pk").values()))
            r.record(name + "s", [""], list(model.objects.values_list("pk", flat=True)))
            for column in columns:
                for raw in (column, "-" + column):
                    keys = sorting.parse_sort(raw, columns)
                    r.record(name + "s", [raw], list(qs.order_by(*sorting.order_by(keys, columns), *model._meta.ordering).values_list("pk", flat=True)))
    r.write("list-orders.json")


def by_supplier_and_scope(R, tenants, today):
    from contracts import by_year, price_chart
    from contracts.models import Contract, Supplier
    from scopes.models import Scope
    from scopes.views import _end_of
    from tenants.context import use_tenant

    r = R("contracts.by_year, contracts.price_chart", "the contracts of each supplier and scope by year, and their price chart, "
          "as the detail pages build them; contracts are {$model, pk}; a scope's case has the day it ended (its own or its "
          "nearest group's) last")
    for tenant in tenants:
        with use_tenant(tenant):
            r.constant(f"contracts of {tenant.slug}", [
                {"id": c.pk, "number": c.number, "is_planned": c.is_planned, "value": c.value, "contract_date": c.contract_date,
                 "starts_on": c.starts_on, "ends_on": c.ends_on, "real_starts_on": c.real_starts_on, "real_ends_on": c.real_ends_on,
                 "charges": [[x.key, x.forecast, x.plan, x.real] for x in c.charges.all()]}
                for c in Contract.objects.order_by("pk")])
            for s in Supplier.objects.order_by("pk"):
                won = by_year.by_year(s.contracts.select_related("scope", "supplier").prefetch_related("charges"), include_planned=False)
                r.record("supplier", [tenant.slug, s.pk, today],
                         lambda: {"won": won, "chart": price_chart.build([c for g in won["groups"] for c in g["rows"]], today)})
            for scope in Scope.objects.order_by("pk"):
                contracts = Contract.objects.filter(scope__path__startswith=scope.path).select_related("scope", "supplier").prefetch_related("charges")
                won = by_year.by_year(contracts)
                r.record("scope", [tenant.slug, scope.pk, today, _end_of(scope)],
                         lambda: {"won": won, "chart": price_chart.build([c for g in won["groups"] for c in g["rows"]], today, _end_of(scope))})
    r.write("by-year.json")


def journal_links(R, tenant):
    from contracts import journal_links as jl
    from contracts import richtext
    from tenants.context import use_tenant

    r = R("contracts.journal_links, contracts.richtext.render", "journal links over the fixture; URLs are the original's, "
          "which the port maps to its own addresses")
    texts = ["", "plain", "[[contract:12/DGA/2025]]", "[[contract:12/dga/2025|o contrato]]", "[[contract: 12/DGA/2025 ]]",
             "[[contract:nope]]", "[[tender:1]]", "[[tender:2|lote 1]] e [[tender:3]]", "[[tender:01]]", "[[tender:9999999999]]",
             "[[tender:x]]", "[[supplier:1]]", "[[supplier:99]]", "[[person:csa]]", "[[person:CSA|a diretora]]", "[[scope:3]]",
             "[[report:gantt]]", "[[report:GANTT]]", "[[report:nope]]", "[[other:1]]", "[[contract:]]", "[[tender:1|]]",
             "[[tender:1|a|b]]", "[[tender:1\n]]", "[[tender:1]]x[[tender:1]]", "&lt;b&gt; [[tender:1|&lt;i&gt;]]",
             "[[tender:3|" + "x" * 80 + "]]", "[[tender:3|" + "x" * 81 + "]]", "[[contract:" + "y" * 81 + "]]", "a\r\nb\nc",
             "<b>[[tender:1]]</b>", "[[contract:ctr-2026-001]]", "[[contract:5/DGA/2022]]"]
    with use_tenant(tenant):
        for t in texts:
            r.call("link_tokens", jl.link_tokens, t, tenant.slug)
            r.call("render", lambda x, s: str(jl.render(x, s)), t, tenant.slug)
        for html in ["<p>[[tender:1]]</p>", "<p><a href='https://x'>[[tender:1]]</a></p>", "<pre>[[tender:1]]</pre>",
                     "<code>[[tender:1]]</code>", "<p><strong>[[contract:12/DGA/2025]]</strong></p>", "<p>[[tender:1|&lt;x&gt;]]</p>",
                     "<script>[[tender:1]]</script>", "<p>a &amp; [[scope:3]]</p>"]:
            r.call("richtext_render", lambda h, s: str(richtext.render(h, s)), html, tenant.slug)
    r.write("journal-links.json")


def reports(R, tenant, today):
    from contracts.models import ContractJournalEntry
    from dashboard import activity, budget, durations, gantt, priority, services, workflow_map
    from tenants.context import use_tenant
    from tenders import workflow
    from tenders.models import Tender, TenderType
    from todos import services as todos

    r = R("dashboard, todos", "every report builder over the fixture (example/), as the views call them")
    with use_tenant(tenant):
        for day in (today, D(2026, 6, 15), D(2025, 4, 1)):
            r.call("overview", services.overview, day)
            r.call("gantt", gantt.build, day)
            for year in (None, 2025, 2026, 2027):
                r.call("budget", budget.build, day, year)
                r.call("fulfilment", budget.build, day, year, "tracking")
                r.call("priority", priority.build, day, year)
            for show in ("all", "open", "overdue", "done"):
                r.call("todo_rows", todos.todo_rows, day, show)
            r.call("todo_counts", todos.counts, day)
        counts = dict(Tender.objects.filter(archived=False).values_list("state").annotate(n=Count("pk")))
        r.record("workflow_counts", [], counts)
        r.call("workflow_map", workflow_map.build, counts)
        r.constant("closed", workflow.CLOSED)
        for code in [None, ""] + list(TenderType.objects.values_list("code", flat=True)) + ["nope"]:
            r.call("durations", durations.build, code)
        names = activity.users()
        r.record("activity_users", [], names)
        for login in ["csa", "CSA", "nobody", ""]:
            r.call("default_user", activity.default_user, names, login)
        sels = [{}, {"month": "2026-11", "quarter": "2026-Q4", "year": "2026", "from": "2024-01-01", "to": "2026-12-31"}]
        for user in names + ["nobody"]:
            for key in ["last7", "week", "prev", "month", "quarter", "year", "custom"]:
                for sel in sels:
                    r.call("activity", activity.build, today, user, key, sel)
        r.record("contract_journal_authors", [], [activity.author_of(e) for e in ContractJournalEntry.objects.order_by("pk")])
    r.write("reports.json")


# Contracts for the budgeting of the services (CTR-0014 to CTR-0016): value, contract date, contractual and real
# term, forecast mode and charges [key, forecast, plan, real].
BUDGET_CONTRACTS = {
    "plain": dict(value="10000.00", starts_on=D(2025, 7, 1), ends_on=D(2027, 6, 30), charges=[]),
    "charged": dict(value="10000.00", starts_on=D(2025, 7, 1), ends_on=D(2027, 6, 30), forecast_dist="monthly", charges=[
        ["2025", "3000.00", "3000.00", None], ["2026", "5000.00", None, None], ["2027", None, "1000.00", "500.00"],
        ["2026-Q2", "100.00", None, None], ["2026-M04-e", None, None, "50.00"], ["2026-m4", "7.00", None, None],
        ["x", "1.00", None, None], ["2024-Q1", "9.00", "9.00", None], ["2029", None, None, "0.00"]]),
    "over": dict(value="1000.00", starts_on=D(2026, 1, 1), ends_on=D(2028, 12, 31), charges=[
        ["2026", "900.00", "900.00", None], ["2027", "300.00", None, None]]),
    "no value": dict(value=None, starts_on=D(2026, 1, 1), ends_on=D(2026, 12, 31), charges=[["2026", "5.00", None, None]]),
    "zero": dict(value="0.00", starts_on=D(2026, 1, 1), ends_on=D(2027, 12, 31), charges=[]),
    "no end": dict(value="5000.00", starts_on=D(2026, 1, 1), ends_on=None, charges=[["2026", "1.00", None, None]]),
    "backwards": dict(value="5000.00", starts_on=D(2026, 5, 1), ends_on=D(2026, 4, 1), charges=[]),
    "real dates": dict(value="1234.56", starts_on=D(2025, 1, 1), ends_on=D(2025, 12, 31), real_starts_on=D(2025, 3, 1),
                       real_ends_on=D(2026, 2, 28), charges=[]),
    "contract date": dict(value="999.99", contract_date=D(2026, 11, 15), ends_on=D(2027, 1, 31), charges=[]),
    "one day": dict(value="0.01", starts_on=D(2026, 12, 31), ends_on=D(2026, 12, 31), charges=[]),
    "long": dict(value="999999999999.99", starts_on=D(2026, 1, 1), ends_on=D(2030, 12, 31), charges=[]),
}


def budgeting(R):
    """The budgeting of the services over fresh contracts of a tenant of their own, made last so that the other
    vectors keep their ids: each case starts from the contract as listed, runs one service and records what it returns
    (or its error) and the charges afterwards, sorted by key."""
    from contracts import services as cs
    from contracts.models import Contract, ContractCharge
    from tenants.context import use_tenant
    from tenants.models import Tenant

    r = R("contracts.services (budgeting)", "set_budget_amount, distribute_forecast, budget_table, set_period, delete_period, "
          "term_years and vigencia over the contracts of the constants; a case records the result and the charges after it")
    r.constant("contracts", BUDGET_CONTRACTS)
    r.constant("FORECAST_DISTS", [list(x) for x in cs.FORECAST_DISTS])
    dec = lambda v: None if v is None else Decimal(v)  # noqa: E731
    tenant = Tenant.objects.create(slug="budget", name="Budget")

    def run(name, fn, *args):
        spec = dict(BUDGET_CONTRACTS[name])
        charges = spec.pop("charges")
        with use_tenant(tenant):
            c = Contract(number="B-" + name, **{k: (dec(v) if k == "value" else v) for k, v in spec.items()})
            c.save()
            for key, f, p, rl in charges:
                ContractCharge.objects.create(contract=c, key=key, forecast=dec(f), plan=dec(p), real=dec(rl))
            case = {"args": [name] + [encode_arg(a) for a in args]}
            try:
                case["result"] = fn(Contract.objects.get(pk=c.pk), *args)
            except cs.BudgetError as e:
                case["error"] = {"type": type(e).__name__, "message": str(e)}
            after = Contract.objects.get(pk=c.pk)
            case["charges"] = [[x.key, x.forecast, x.plan, x.real] for x in sorted(after.charges.all(), key=lambda x: x.key)]
            case["forecast_dist"] = after.forecast_dist
            c.delete()
        r.record(fn.__name__, case["args"], lambda: {k: v for k, v in case.items() if k != "args"})

    def encode_arg(a):
        return str(a) if isinstance(a, Decimal) else a

    amounts = [None, Decimal("0"), Decimal("1234.56"), Decimal("10000"), Decimal("10000.01"), Decimal("-1"), Decimal("1.234")]
    for name, spec in BUDGET_CONTRACTS.items():
        run(name, cs.term_years)
        run(name, cs.vigencia)
        run(name, cs.budget_table)
        for mode in ["manual", "9x5", "24x7", "monthly", "annual", "weekly"]:
            run(name, cs.distribute_forecast, mode)
        years = sorted({2024, 2025, 2026, 2027, 2028, 2029, 2030, 2031})
        for year in years:
            for field in ["forecast", "plan", "real"]:
                for amount in amounts:
                    run(name, cs.set_budget_amount, year, field, amount)
        run(name, cs.set_budget_amount, 2026, "value", Decimal("1"))
    for name in ["charged", "plain"]:
        for key in ["2026-Q2", "2026-q2", " 2026-m4-E ", "2026-M04", "2026-M4", "2026", "2026-e", "nope", "2026-Q5", "", "x"]:
            for f, p, rl in [(None, None, None), (Decimal("1"), None, None), (Decimal("1.5"), Decimal("2"), Decimal("3")),
                             (Decimal("-1"), None, None), (None, Decimal("0.001"), None), (Decimal("0"), Decimal("0"), Decimal("0"))]:
                run(name, cs.set_period, key, f, p, rl)
        for key in ["2026-Q2", "2026-q2", "2026", "2026-M04-e", "2026-m4", "x", "nope", "2024-Q1", ""]:
            run(name, cs.delete_period, key)
    r.write("budgeting.json")


SYNTHETIC_DAYS = [D(2026, 12, 10), D(2026, 6, 15), D(2025, 4, 1), D(2027, 7, 1), D(2020, 1, 1), D(2031, 1, 1)]


def synthetic_reports(R, today):
    """A tenant of its own, "synthetic", whose records reach the branches of the report builders that the fixture does
    not (M8a): contracts at risk, ending with and without continuity, without scope or tender, inheriting, worth 0,
    charges of every kind of period and outside the term; tenders in every state, archived, handed over, lots with
    common entries, procedure types whose offsets go back; changes of state at the edges of a period; highlights and
    todos whose descriptions tie. Built with a generator of its own and made last, so that the other vectors keep their
    ids. Its records are written as a dump (reports-synthetic-dump.json, one record a line, as manage.py dumpdata
    writes them) that the test converts to a data folder with tools/migrate/convert.js."""
    from django.core import serializers
    from contracts import services as cs
    from contracts.models import (Contract, ContractCharge, ContractJournalEntry, ContractNumberSequence, KeyPerson, Supplier,
                                  Title)
    from dashboard import activity, budget, durations, gantt, priority, services, workflow_map
    from dashboard.models import Highlight
    from pure_cases import random_phases
    from scopes import services as ss
    from scopes.models import Scope
    from tenants.context import use_tenant
    from tenants.models import Tenant
    from tenders import services as ts
    from tenders import workflow
    from tenders.models import Tender, TenderEvent, TenderJournalEntry, TenderPhase, TenderType
    from todos import services as todos
    from django.utils import timezone as tz

    tenant = Tenant.objects.create(slug="synthetic", name="Synthetic")
    rng = random.Random(59)
    plus = lambda d, n: d + dt.timedelta(days=n)  # noqa: E731
    with use_tenant(tenant):
        tops = [ss.create_scope(name=n) for n in ["DGA", "dsci", "Água", "Solo"]]
        mids = [ss.create_scope(name=n, parent=tops[i]) for i, n in enumerate(["Apps", "Rede", "Obras"])]
        leaves = [ss.create_scope(name=n, parent=mids[i % 3]) for i, n in enumerate(["Adobe", "Cisco", "Éter", "Zeta", "10", "9"])]
        leaves.append(tops[3])  # a scope at the top with no children
        suppliers = [Supplier.objects.create(name=n) for n in ["Acme", "Ábaco", "Zebra", "Ñu, Lda."]]
        people = [KeyPerson.objects.create(ref=n) for n in ["CSA", "JPM", "RMS", "Zé", "ana"]]
        Title.objects.create(name="Diretor")
        types = [
            TenderType.objects.create(code="cPub", description="Concurso público", days_go_to_ismn=30, days_prep_to_done=120,
                                      days_total=210, months=7, phase_offsets={"go": 0, "start": 17, "reqs": 45, "ismn": 60, "prep": 90,
                                                                               "tramit": 150, "contr": 180, "done": 200, "handover": 210}),
            TenderType.objects.create(code="AD", description="Ajuste direto", days_total=60, months=2,
                                      phase_offsets={"start": 10, "contr": 45, "handover": 60}),
            TenderType.objects.create(code="cp", description="", days_go_to_ismn=0, days_prep_to_done=45,
                                      phase_offsets={"go": 5, "start": 50, "reqs": 30, "ismn": 80, "prep": 60}),
            TenderType.objects.create(code="Zz", description="Sem concursos"),
        ]
        states = list(workflow.STATES)
        tenders = []
        for n in range(39):
            t = ts.create_tender(
                internal_id=rng.choice(["", f"INT-{n}", f"int-{n}"]), reference=rng.choice(["", "", f"{n}/UMC/2026"]),
                aka=rng.choice(["", f"Concurso {n}", f"concurso {n}", "Água", "agua"]),
                description=rng.choice(["", f"Descrição {n}\nsegunda linha", "x" * 150]), scope=rng.choice(leaves + [None]),
                tender_type=rng.choice(types[:3] + [None]),
                price_base=rng.choice([None, Decimal("0"), Decimal("15000.00"), Decimal("100000.01"), Decimal("33333.33")]),
                state=states[n % len(states)], state_due=rng.choice([None, D(2026, 12, 31), D(2025, 6, 30), D(2027, 3, 1), today]),
                focal_np=rng.choice(people + [None]), archived=rng.random() < 0.15)
            go = plus(D(2025, 1, 6), rng.randint(0, 700))
            phases = random_phases(rng, go)
            for p in TenderPhase.objects.filter(tender=t):
                p.due_on, p.real_on = phases[p.phase]
                p.save()
            tenders.append(t)
        for a, b in [(0, 1), (2, 3), (4, 5), (6, 7), (7, 8), (12, 20)]:
            tenders[a].lots.add(tenders[b])

        starts = [None, D(2024, 1, 1), D(2025, 7, 1), D(2026, 1, 1), D(2026, 12, 20), D(2027, 1, 15), D(2027, 6, 1), D(2026, 6, 1)]
        values = [None, Decimal("0"), Decimal("1000.00"), Decimal("36500.00"), Decimal("120000.50"), Decimal("0.01"), Decimal("999999999.99")]
        amounts = [None, Decimal("0"), Decimal("100.00"), Decimal("1234.56"), Decimal("5000.00"), Decimal("33.33")]
        keys = ["2024", "2025", "2026", "2027", "2028", "2026-Q1", "2026-Q4", "2027-Q2", "2026-M03", "2026-M12-e", "2027-M01", "2025-Q3-e",
                "x", "2026-q3", "2027-M06-e"]
        contracts = []
        for n in range(52):
            start = rng.choice(starts)
            c = Contract(number=rng.choice(["", f"{n}/DGA/2025", "ctr-2026-001", "CTR-2026-002", "ctr-2025-001"]),
                         aka=rng.choice(["", f"Contrato {n}", "Água. ", "agua", "  ", "Zebra..."]),
                         description=rng.choice([f"Contrato {n}\nsegunda linha", "", "y" * 130 + "\nz", "ação" * 60]),
                         value=rng.choice(values), scope=rng.choice(leaves + [None]), supplier=rng.choice(suppliers + [None]),
                         manager=rng.choice(people + [None]), tender=rng.choice(tenders + [None, None, None]),
                         contract_date=rng.choice([None, plus(start, -30) if start else None, D(2026, 11, 1), today]),
                         starts_on=start,
                         ends_on=plus(start, rng.choice([30, 180, 365, 730])) if start and rng.random() < 0.85 else None,
                         archived=rng.random() < 0.15)
            if start and rng.random() < 0.3:
                c.real_starts_on = plus(start, rng.choice([-5, 10, 40]))
            if c.ends_on and rng.random() < 0.3:
                c.real_ends_on = plus(c.ends_on, rng.choice([-20, 15, 200]))
            cs.settle_number(c)
            c.save()
            for key in rng.sample(keys, rng.randint(0, 4)):
                ContractCharge.objects.create(contract=c, key=key, forecast=rng.choice(amounts), plan=rng.choice(amounts),
                                              real=rng.choice(amounts))
            contracts.append(c)
        for c in rng.sample(contracts, 8):
            c.inherits.add(*rng.sample(contracts, rng.randint(1, 2)))

        days = [D(2026, 11, 1), D(2026, 11, 30), D(2026, 12, 4), D(2026, 12, 7), D(2026, 12, 10), D(2026, 12, 13), D(2025, 1, 1),
                D(2026, 6, 15), D(2026, 10, 31)]
        descriptions = ["Reunião", "reunião", "Ponto", "Ácido", "Reunião", "zeta", "Zeta"]

        def entry_fields(n):
            author = rng.choice(people + [None])
            fields = dict(date=rng.choice(days) if rng.random() < 0.6 else plus(today, -rng.randint(0, 500)),
                          author=author, author_name=author.ref if author else rng.choice(["Outro", "", "Visitante"]),
                          description=rng.choice(descriptions + [f"Entrada {n}"]))
            if rng.random() < 0.4:
                fields.update(kind="todo", owner=rng.choice(people + [None]),
                              due=rng.choice([None, today, plus(today, -3), plus(today, 20)]))
                if rng.random() < 0.3:
                    fields["done_at"] = dt.datetime(2026, 12, 1, 10, 15, tzinfo=dt.timezone.utc)
            return fields

        for n in range(80):
            ContractJournalEntry.objects.create(contract=rng.choice(contracts), **entry_fields(n))
        for n in range(80):
            e = TenderJournalEntry.objects.create(**entry_fields(n))
            e.tenders.set(rng.sample(tenders, rng.choice([1, 1, 1, 2, 3])))
        moments = [dt.datetime(2026, 11, 30, 23, 30, tzinfo=dt.timezone.utc), dt.datetime(2026, 12, 3, 23, 59, 59, tzinfo=dt.timezone.utc),
                   dt.datetime(2026, 12, 4, 0, 0, tzinfo=dt.timezone.utc), dt.datetime(2026, 6, 30, 23, 30, tzinfo=dt.timezone.utc),
                   dt.datetime(2026, 3, 29, 0, 30, tzinfo=dt.timezone.utc), dt.datetime(2026, 12, 10, 23, 59, 59, tzinfo=dt.timezone.utc)]
        for n in range(60):
            at = rng.choice(moments) if rng.random() < 0.5 else dt.datetime(2026, 1, 1, tzinfo=dt.timezone.utc) + dt.timedelta(
                minutes=rng.randint(0, 60 * 24 * 400))
            TenderEvent.objects.create(tender=rng.choice(tenders), at=at, author=rng.choice(["CSA", "JPM", ""]),
                                       from_state=rng.choice(states + [""]), to_state=rng.choice(states + ["", ""]), text=f"Evento {n}")
        for n in range(18):
            Highlight.objects.create(user=rng.choice(["CSA", "JPM", "Zé", "Visitante"]), text=f"Destaque {n}",
                                     date=rng.choice(days) if rng.random() < 0.7 else plus(today, -rng.randint(0, 400)))

        # a tender without a real Go date whose contracts start later: the day to give it Go by (PRI-0001); one of its
        # contracts has no value and shares the base price
        late = ts.create_tender(internal_id="GO-BY", aka="Sem Go", scope=leaves[0], tender_type=types[0], price_base=Decimal("50000.00"),
                                state="go", focal_np=people[1])
        for start, value in [(D(2027, 3, 1), None), (D(2027, 5, 1), Decimal("24000.00"))]:
            c = Contract(number="", aka="Depende de Sem Go", scope=leaves[0], tender=late, starts_on=start, ends_on=plus(start, 364),
                         value=value)
            cs.settle_number(c)
            c.save()

        # the records as manage.py dumpdata writes them, with the moments the database stamped made fixed
        dump = []
        for model in [Tenant, Scope, Supplier, Title, KeyPerson, ContractNumberSequence, Contract, ContractCharge, ContractJournalEntry,
                      TenderType, Tender, TenderPhase, TenderEvent, TenderJournalEntry, Highlight]:
            qs = model.objects.filter(pk=tenant.pk) if model is Tenant else model.objects.all()
            for record in json.loads(serializers.serialize("json", qs.order_by("pk"))):
                if "created_at" in record["fields"]:
                    record["fields"]["created_at"] = "2026-01-01T00:00:00Z"
                record["fields"].pop("updated_at", None)
                dump.append(record)
        path = Path(__file__).resolve().parent.parent.parent / "tests" / "vectors" / "reports-synthetic-dump.json"
        path.write_text("[\n" + ",\n".join(json.dumps(x, ensure_ascii=False, separators=(",", ":"), sort_keys=True) for x in dump) + "\n]\n",
                        encoding="utf-8")
        print(f"  {path.name}: {len(dump)} records")

        r = R("dashboard, todos (synthetic)", "every report builder over the tenant 'synthetic' (reports-synthetic-dump.json, converted "
              "to a data folder by the test), as the views call them, on days before, inside and after its records")
        for day in SYNTHETIC_DAYS:
            r.call("overview", services.overview, day)
            r.call("gantt", gantt.build, day)
            for year in (None, 2024, 2025, 2026, 2027, 2028, 2031):
                r.call("budget", budget.build, day, year)
                r.call("fulfilment", budget.build, day, year, "tracking")
                r.call("priority", priority.build, day, year)
            for show in ("all", "open", "overdue", "done"):
                r.call("todo_rows", todos.todo_rows, day, show)
            r.call("todo_counts", todos.counts, day)
        counts = dict(Tender.objects.filter(archived=False).values_list("state").annotate(n=Count("pk")))
        r.record("workflow_counts", [], counts)
        r.call("workflow_map", workflow_map.build, counts)
        for code in [None, "", "nope", "cpub", "CP"] + list(TenderType.objects.values_list("code", flat=True)):
            r.call("durations", durations.build, code)
        names = activity.users()
        r.record("activity_users", [], names)
        for login in ["csa", "CSA", "zé", "ZÉ", "ana", "ANA", "nobody", ""]:
            r.call("default_user", activity.default_user, names, login)
        sels = [{}, {"month": "2026-11", "quarter": "2026-Q4", "year": "2026", "from": "2026-11-01", "to": "2026-12-31"},
                {"month": "2026-06", "quarter": "2026-Q2", "year": "2025", "from": "2026-12-10", "to": "2024-01-01"}]
        for user in names + ["csa", "zé", "nobody", ""]:
            for key in list(activity.PERIODS) + ["x"]:
                for sel in sels:
                    r.call("activity", activity.build, today, user, key, sel)
        for key in ["last7", "week", "month"]:
            r.call("activity", activity.build, D(2026, 3, 29), "JPM", key, {"month": "2026-03"})
        r.record("contract_journal_authors", [], [activity.author_of(e) for e in ContractJournalEntry.objects.order_by("pk")])
        r.record("tender_journal_authors", [], [activity.author_of(e) for e in TenderJournalEntry.objects.order_by("pk")])
    r.write("reports-synthetic.json")


def run(R, today):
    from tenants.models import Tenant

    fixture = Tenant.objects.get(slug="exemplo")
    names(R)
    collation_data()
    journal_links(R, fixture)
    reports(R, fixture, today)
    synthetic = synthetic_tenant(today)
    list_orders(R, synthetic)
    by_supplier_and_scope(R, [fixture, synthetic], today)
    budgeting(R)
    import view_cases  # the pages of the budgeting area, driven step by step (M7)

    view_cases.budget_views(R)
    view_cases.plan_views(R)  # editing a tender's plan and replanning, step by step (M7)
    synthetic_reports(R, today)  # the report builders over a tenant of their own (M8a); last, so the ids above stay
