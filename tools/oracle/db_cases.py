"""Cases that need the original's database: the order of names (PostgreSQL collations), the order of the list pages,
journal links, and every report builder over the fixture (tools/oracle/fixture.json, which converts to example/)."""
# @relation(STO-0017, scope=file)
import datetime as dt
import random
from decimal import Decimal

from django.db import connection
from django.db.models import Count

D = dt.date

NAMES = ["DGA", "dga", "Dga", "Apps", "apps", "Água", "agua", "Agua", "água", "Ágata", "Abc", "abc", "ABC", "Ábaco", "aba", "Zé", "ze",
         "Ze", "Éclair", "eclair", "Eclair", "Évora", "Ö", "O", "o", "Óbidos", "Ostra", "Ñu", "nu", "Çedilha", "cedilha", "ß", "ss",
         "Straße", "Strasse", "æ", "ae", "Œuvre", "oeuvre", "Ølstykke", "Łódź", "Lodz", "10", "9", "1", "100", "10a", "a10", "A 1",
         "A-1", "A_1", "A.1", "A1", "a1", " lead", "lead", "_x", "-x", ".x", "(x)", "[x]", "€", "$", "#1", "@", "~", "😀", "e\u0301",
         "é", "İstanbul", "istanbul", "Ω", "ω", "日本", "中文", "한국", "Δ", "ﬁ", "fi", "ŉ", "Ǆ", "ǆ", "Ⅻ", "xii", "²", "2", "½", "1/2",
         "", "z", "Z", "Zz", "zZ", "Outsystems", "OutSystems", "out systems", "Formação", "Formacao", "Comunicações", "Comunicacoes"]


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
            for chunk in (NAMES, NAMES[::-1]):
                c.execute(sql, [chunk])
                r.record(name, [chunk], [row[0] for row in c.fetchall()])
        c.execute("select x, lower(x), upper(x) from unnest(%s::text[]) x", [NAMES])
        r.record("lower_upper", [NAMES], [list(row) for row in c.fetchall()])
    r.write("names.json")


def synthetic_tenant(today):
    """A second tenant with contracts and tenders whose values meet every rule of the list order: blanks, nulls,
    equal values, accents, case, planned and archived contracts. Built through the original's services."""
    from contracts import services as cs
    from contracts.models import Contract, ContractCharge, KeyPerson, Supplier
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
          "as the detail pages build them; contracts are {$model, pk}")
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
                r.record("scope", [tenant.slug, scope.pk, today],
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


def run(R, today):
    from tenants.models import Tenant

    fixture = Tenant.objects.get(slug="exemplo")
    names(R)
    journal_links(R, fixture)
    reports(R, fixture, today)
    synthetic = synthetic_tenant(today)
    list_orders(R, synthetic)
    by_supplier_and_scope(R, [fixture, synthetic], today)
