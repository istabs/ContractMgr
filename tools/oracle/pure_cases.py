"""Cases for the pure modules of the original: inputs chosen to cover the border conditions of its tests, as grids
and seeded random plans, so that every branch is reached. One file of tests/vectors per module."""
# @relation(STO-0017, scope=file)
import datetime as dt
import random
from decimal import Decimal
from types import SimpleNamespace

from django.http import QueryDict

D = dt.date
STATES = ["lead", "go", "start", "modelacao", "ismn", "preparacao", "tramitacao", "contrato", "tdc", "base", "sucesso", "cancelado",
          "perdido"]
PHASES = ["go", "start", "reqs", "ismn", "prep", "tramit", "contr", "done", "handover"]


def plus(day, n):
    return day + dt.timedelta(days=n)


def random_phases(rng, go=D(2026, 1, 5)):
    """{phase: (due, real)} of a tender at some point of its life: dues in order (sometimes not, sometimes missing),
    reals for a prefix of the phases (sometimes late or early, sometimes a gap)."""
    phases, due, real = {}, go, go
    done = rng.randint(0, 9)
    for i, key in enumerate(PHASES):
        due = plus(due, rng.choice([0, 5, 10, 15, 30, 45])) if i else go
        d = None if rng.random() < 0.12 else (plus(due, -20) if rng.random() < 0.05 else due)
        r = None
        if i < done and rng.random() > 0.08:
            real = plus(real, rng.randint(0, 40)) if i else go
            r = None if i == 0 and rng.random() < 0.1 else real
        phases[key] = (d, r)
    return phases


def todays(phases):
    dates = [x for pair in phases.values() for x in pair if x]
    base = max(dates) if dates else D(2026, 6, 1)
    return [plus(base, -40), base, plus(base, 25)]


def workflow(R):
    from tenders import workflow as w

    r = R("tenders.workflow", "states, the moves between them and the phase each state completes")
    for name in ("STATES", "CLOSED", "INITIAL_STATE", "PHASES", "STATE_PHASE"):
        r.constant(name, getattr(w, name))
    for s in STATES + ["", "x", "LEAD"]:
        if s in w.STATES:
            r.call("label", w.label, s)
        r.call("next_states", w.next_states, s)
        r.call("is_closed", w.is_closed, s)
        r.call("phase_left_by", w.phase_left_by, s)
        for t in STATES + ["x"]:
            r.call("can_move", w.can_move, s, t)
    r.write("workflow.json")


def replanning(R):
    from tenders import replanning as rp

    r = R("tenders.replanning", "push and squeeze the bars of a tender plan; dues and reals are lists of 8 (the phases after Go)")
    rng = random.Random(16)
    for n in range(40):
        go = None if n % 23 == 0 else D(2026, 1, 5)
        start = go or D(2026, 1, 5)
        dues, reals, day = [], [], start
        for i in range(8):
            day = plus(day, rng.choice([0, 1, 3, 10, 20, 31]))
            dues.append(None if rng.random() < 0.1 else (plus(day, -15) if rng.random() < 0.05 else day))
        done = rng.choice([0, 0, 0, 1, 2, 4, 8])
        reals = [plus(dues[i] or start, 2) if i < done else None for i in range(8)]
        if rng.random() < 0.1:
            reals[rng.randrange(8)] = start
        r.call("editable", rp.editable, go, dues, reals)
        for i in [-1, 0, rng.randrange(8), 7, 8]:
            target = dues[i] if 0 <= i < 8 and dues[i] else start
            for new_end in sorted({plus(target, d) for d in (-400, -10, -1, 0, 1, 7, 60)} | {start, plus(start, 1), plus(start, 3)}):
                r.call("push", rp.push, go, dues, reals, i, new_end)
                r.call("squeeze", rp.squeeze, go, dues, reals, i, new_end)
    labels = PHASES[1:]
    a = [D(2026, 2, 1), D(2026, 3, 1), None, D(2026, 5, 1), D(2026, 6, 1), D(2026, 7, 1), D(2026, 8, 1), D(2026, 9, 1)]
    for b in (a, [plus(x, 3) if x else None for x in a], a[:2] + [D(2026, 4, 1)] + a[3:], [None] * 8):
        r.call("changes", rp.changes, labels, a, b)
    r.write("replanning.json")


def forecast(R):
    from tenders import forecast as f

    r = R("tenders.forecast", "phases are {phase: [due, real]}")
    r.constant("CHART_PHASES", f.CHART_PHASES)
    rng = random.Random(20)
    for n in range(50):
        phases = random_phases(rng)
        if n % 15 == 0:
            phases = {k: v for k, v in phases.items() if rng.random() < 0.5}
        for today in todays(phases):
            r.call("phase_rows", f.phase_rows, phases, today)
            r.call("forecast_end", f.forecast_end, phases, today)
            rows = f.phase_rows(phases, today)
            if rows:
                r.record("replay", [rows, today], {"end": f.replay(rows, today), "rows": rows})
    r.write("forecast.json")


def tender_gantt(R):
    from tenders import gantt as g

    r = R("tenders.gantt", "the workflow Gantt of a tender; phases are {phase: [due, real]}")
    for name in ("TICK_STEPS", "MIN_TICK_PX", "NOMINAL_WIDTH_PX", "PAD_BEFORE", "PAD_AFTER", "PAD_AFTER_EDITING", "MONTHS", "STATUS_TEXT"):
        r.constant(name, getattr(g, name))
    rng = random.Random(22)
    for n in range(25):
        phases = random_phases(rng)
        for today in todays(phases):
            for editing in (False, True):
                r.call("build", g.build, phases, today, editing)
    long = {k: (D(2020 + i, 1, 1), D(2020 + i, 2, 1) if i < 3 else None) for i, k in enumerate(PHASES)}
    r.call("build", g.build, long, D(2026, 6, 1), False)
    r.call("build", g.build, {"go": (None, D(2026, 1, 1))}, D(2026, 1, 1), False)
    r.call("build", g.build, {}, D(2026, 1, 1), False)
    r.write("tender-gantt.json")


KEYS = ["2026", "2026-Q1", "2026-Q4", "2026-q2", "2026-M01", "2026-M1", "2026-m12", "2026-M13", "2026-M00", "2026-Q5", "2026-Q0",
        "2026-e", "2026-Q3-e", "2026-M07-E", " 2026 ", "26", "20266", "2026-", "2026-H1", "", "abc", "2026-Q1-e-e", "1999-M02-e",
        "2028-M02", "2024-M02-e"]


def execution(R):
    from contracts import execution as x

    r = R("contracts.execution", "periods of charges, spread over months (floats, as the original); days are ordinals in allocate")
    r.constant("DISTRIBUTIONS", x.DISTRIBUTIONS)
    for k in KEYS:
        r.call("parse_key", x.parse_key, k)
        p = x.parse_key(k)
        if p:
            r.call("canonical_key", x.canonical_key, p)
    money = [None, Decimal("0"), Decimal("1000"), Decimal("1234.56"), Decimal("0.01"), Decimal("-50")]
    rng = random.Random(13)
    charge_sets = [[], [("2026", None, None, None)], [("bad", Decimal(1), None, None)]]
    for n in range(16):
        charge_sets.append([(rng.choice(KEYS), rng.choice(money), rng.choice(money), rng.choice(money)) for _ in range(rng.randint(1, 5))])
    terms = [(None, None), (D(2026, 1, 1), D(2026, 12, 31)), (D(2026, 3, 15), D(2026, 8, 10)), (D(2025, 11, 20), D(2027, 2, 3)),
             (D(2027, 1, 1), D(2027, 12, 31)), (D(2026, 2, 28), D(2026, 2, 28)), (D(2026, 5, 1), None), (None, D(2026, 5, 31)),
             (D(2024, 2, 1), D(2024, 3, 1))]
    for charges in charge_sets:
        for source in ("budget", "tracking"):
            r.call("entries", x.entries, charges, source)
            for start, end in terms:
                s, e = (start.toordinal() if start else None), (end.toordinal() if end else None)
                case = r.call("spread", x.spread, charges, s, e, source)
                if "result" in case:
                    items, _ = x.spread(charges, s, e, source)
                    for year in (2026,) if len(charges) < 3 else (2025, 2026, 2027):
                        r.call("year_of", x.year_of, items, year)
    for y in range(1990, 2101):
        r.record("holidays", [y], sorted(x.holidays(y)))
    values = [Decimal("0"), Decimal("0.01"), Decimal("1000"), Decimal("100000.00"), Decimal("12345.67"), Decimal("999999999999.99")]
    spans = [(D(2026, 1, 1), D(2026, 12, 31)), (D(2026, 7, 1), D(2028, 6, 30)), (D(2025, 12, 1), D(2026, 1, 31)),
             (D(2026, 12, 25), D(2026, 12, 26)), (D(2026, 6, 13), D(2026, 6, 14)), (D(2026, 3, 1), D(2026, 2, 1)),
             (D(2024, 2, 29), D(2029, 2, 28)), (D(2026, 12, 1), D(2027, 12, 31)), (D(2026, 4, 3), D(2026, 4, 5))]
    for value in values:
        for start, end in spans:
            for mode in x.DISTRIBUTIONS:
                r.call("forecast_by_year", x.forecast_by_year, value, start, end, mode)
    r.write("execution.json")


def money(R):
    from contracts import money as m

    r = R("contracts.money", "euros as people write and read them")
    r.constant("MAX_WHOLE_DIGITS", m.MAX_WHOLE_DIGITS)
    texts = [None, "", " ", "0", "00", "10000", "10000,5", "10000,50", "10.000,50", "10.000,00 €", "10000.50", "10000.5", "10000.505",
             "1.250.000", "1.250.000,00", "10.000", "1.25", "1.250", "12.50.000", "1,2,3", "1.2,3", ",5", "5,", ".5", "5.", "-10",
             "−10", "--10", "- 10", "10 000,00", "10\u00a0000,00", "10\u202f000,00", "€", "€ 10", "abc", "1e5", "0x10", "١٢٣",
             "999999999999,99", "1000000000000", "999.999.999.999,99", "1.000.000.000.000", "000000000000001", "0,001", "+5",
             "10,000.50", "1.234.5", "12,345", "  42 €  ", "0,00", "-0,01", "１２"]
    for t in texts:
        r.call("parse_euro", m.parse_euro, t)
    values = [None, "", 0, 1, Decimal("0"), Decimal("0.005"), Decimal("0.015"), Decimal("0.025"), Decimal("1.005"), Decimal("2.675"),
              Decimal("1234567.891"), Decimal("-1234.5"), Decimal("1250000"), "1250000.5", Decimal("999999999999.99"), Decimal("-0.004")]
    for v in values:
        r.call("format_euro", m.format_euro, v)
    r.write("money.json")


def journal(R):
    from contracts import journal_events, journal_todos

    class Refused(ValueError):
        pass

    r = R("contracts.journal_events, contracts.journal_todos", "clean() of a change of state; the status of a todo. "
          "Moments are in UTC; the original's time zone is Europe/Lisbon")
    event = SimpleNamespace(at=dt.datetime(2026, 7, 1, 22, 30, 15, tzinfo=dt.timezone.utc))
    for text in [None, "", "   ", "Go", "  a \n b\t c  ", "x" * 300, "x" * 301, " " + "x" * 300 + " "]:
        for author in ["", None, " CSA ", "a  b", "y" * 150, "y" * 151]:
            r.call("clean", journal_events.clean, event, date=D(2026, 7, 2), time=None, author=author, text=text, error=Refused)
    for date in [None, D(2026, 3, 29), D(2026, 10, 25), D(2026, 1, 15)]:
        for time in [None, dt.time(0, 30), dt.time(1, 30), dt.time(12, 0), dt.time(23, 59, 59)]:
            r.call("clean", journal_events.clean, event, date=date, time=time, author="CSA", text="Moved", error=Refused)
    today = D(2026, 12, 10)
    for done_at in [None, dt.datetime(2026, 12, 1, 10, 0, tzinfo=dt.timezone.utc)]:
        for due in [None, D(2026, 12, 9), today, D(2026, 12, 11)]:
            r.call("status", journal_todos.status, SimpleNamespace(done_at=done_at, due=due), today)
    r.write("journal.json")


def todo_sorting(R):
    from todos import sorting as s

    r = R("todos.sorting", "rows of the todo list, sorted by keys [column, descending]")
    r.constant("COLUMNS", s.COLUMNS)
    r.constant("DEFAULT", s.DEFAULT)
    r.constant("STATUS_RANK", s.STATUS_RANK)
    rng = random.Random(9)
    titles = ["Ligar", "ligar", "Água", "agua", "Zebra", "Éclair", "", "äb", "Ab", "10 itens", "9 itens"]
    owners = ["CSA", "csa", "", "JPM", "Ömer"]
    rows = []
    for n in range(24):
        rows.append({"id": n, "date": plus(D(2026, 11, 1), rng.randint(0, 30)), "title": rng.choice(titles), "owner": rng.choice(owners),
                     "due": rng.choice([None, D(2026, 12, 1), D(2026, 12, 15), D(2026, 12, 31)]), "source_name": rng.choice(titles),
                     "status_rank": rng.randint(0, 2)})
    for keys in [[], s.DEFAULT, [("due", True)], [("title", False)], [("title", True)], [("owner", False), ("due", True)],
                 [("status", False), ("date", True)], [("source", False), ("title", True), ("due", False)], [("date", False)]]:
        r.record("sort_rows", [rows, keys], [row["id"] for row in s.sort_rows(list(rows), keys)])
    r.write("todo-sorting.json")


def list_sorting(R):
    from contracts import sorting as s
    from tenders import sorting as ts

    r = R("contracts.sorting", "parsing and changing the sort of a table (the ordering itself is in list-orders.json)")
    for name in ("MAX_KEYS", "COLUMNS", "NUMERIC", "SUPPLIER_COLUMNS", "PERSON_COLUMNS", "TITLE_COLUMNS", "LOOKUP_NUMERIC"):
        r.constant(name, getattr(s, name))
    r.constant("TENDER_COLUMNS", ts.COLUMNS)
    r.constant("TENDER_NUMERIC", ts.NUMERIC)
    raws = [None, "", "date", "-date", "DATE", " -date , supplier ", "date,date", "-date,date", "x,date", "date,,supplier",
            "a,b,c", "number,name,supplier,scope", "-value,-period,state,number", "--date", "-", ",", "state"]
    for raw in raws:
        r.call("parse_sort", s.parse_sort, raw)
    r.call("parse_sort", s.parse_sort, "-due,reference,price", ts.COLUMNS)
    keysets = [[], [("date", False)], [("date", True)], [("date", False), ("supplier", True)],
               [("number", False), ("name", False), ("value", True)]]
    for keys in keysets:
        r.call("serialize", s.serialize, keys)
        for name in ["date", "supplier", "state", "value"]:
            r.call("next_sort", s.next_sort, keys, name)
            for desc in (False, True):
                r.call("set_direction", s.set_direction, keys, name, desc)
            r.call("without", s.without, keys, name)
        for query in ["", "q=adobe&page=3", "sort=-date&state=active", "q=a%26b&page=1&sort=x"]:
            r.call("headers", s.headers, QueryDict(query, mutable=True), keys)
    r.call("headers", s.headers, QueryDict("", mutable=True), [("due", True)], ts.COLUMNS, ts.NUMERIC)
    r.write("list-sorting.json")


def richtext(R):
    from contracts import richtext as rt

    class Refused(ValueError):
        pass

    r = R("contracts.richtext", "the allow-list sanitiser of journal notes; pictures are the original's server addresses")
    r.constant("NOTES_MAX", rt.NOTES_MAX)
    img = "/t/exemplo/contracts/images/12/"
    corpus = [
        None, "", "   ", "<p></p>", "<p>&nbsp;</p>", "<br>", "plain text", "<p>Olá <strong>mundo</strong></p>", "<b>b</b><i>i</i><strike>s</strike><del>d</del>",
        "<div>a</div><div>b</div>", "<h1>T</h1><h2>a</h2><h3>b</h3><h5>c</h5><h6>d</h6>", "<p>a<p>b", "<ul><li>a<li>b</ul>",
        "<table><tr><td colspan=2>a<td rowspan='3'>b<th colspan=0>c<td colspan=100>d</table>", "<table></table>",
        "<script>alert(1)</script>ok", "<style>p{}</style><p>x</p>", "<iframe src=x></iframe>y", "<svg><script>1</script></svg>z",
        "<img src=x onerror=alert(1)>", f'<img src="{img}" alt="a&quot;b">', f'<img src="{img}" alt="{"x" * 250}">',
        f'<img src=" {img} ">', '<img src="/t/x/contracts/images/1/extra">', '<img src="data:image/png;base64,AAAA">',
        '<img src="https://evil.example/x.png">', '<a href="https://example.com/a?b=1&c=2">x</a>', '<a href="javascript:alert(1)">x</a>',
        '<a href=" JAVASCRIPT:alert(1)">x</a>', '<a href="java&#x09;script:alert(1)">x</a>', '<a href="data:text/html,x">x</a>',
        '<a href="mailto:a@b.pt">m</a>', '<a href="/t/exemplo/contracts/3/">c</a>', '<a href="//evil.example">x</a>', '<a href="#top">t</a>',
        '<a href="[[contract:1]]">x</a>', '<a>no href</a>', '<a href="https://x" onclick="y" style="z">k</a>', '<p onclick="x" class="y" style="z">p</p>',
        "<p>a</b></i></p>", "</p></p>x", "<ul><li><ul><li>deep</li></ul></li></ul>", "<pre>  code\n  kept </pre>", "<code><b>x</b></code>",
        "<blockquote>q</blockquote><hr><hr/>", "<p>1 &lt; 2 &amp; 3 &gt; 2</p>", "a & b < c > d", '<p title="x">"quotes"</p>',
        "<!-- comment --><p>c</p>", "<![CDATA[x]]>", "<?php echo 1 ?>", "<p>\u0000nul</p>", "<P>Upper</P><BR>", "<p>[[contract:12/DGA/2025]]</p>",
        "<noscript><p>x</p></noscript>after", "<textarea><p>x</p></textarea>after", "<title>t</title>body", "<template><p>x</p></template>",
        "<math><mi>x</mi></math>", "<object data=x></object>", "<embed src=x>", "<select><option>1</select>", "<head><title>t</title></head><p>b</p>",
        "<form><input value=x></form>", "<p><span style='color:red'>red</span></p>", "<table><tbody><tr><th>h</th></tr></tbody></table>",
        "<u>u</u><s>s</s><em>e</em>", "<p>emoji 😀 and é</p>", "<p>e\u0301</p>", "<img>", "<br/><br />", "<p><img src='" + img + "'></p>",
        "<script", "<p", "<a href='https://x'", "x<", "<<p>>", "<p>unclosed <strong>bold", "&#x3C;script&#x3E;", "&lt;script&gt;",
    ]
    for html in corpus:
        r.call("clean", rt.clean, html)
        r.call("text_of", rt.text_of, html)
    for n in (rt.NOTES_MAX - 7, rt.NOTES_MAX - 6, rt.NOTES_MAX + 1):
        case = r.call("checked", rt.checked, "<p>" + "x" * n + "</p>", Refused)
        case["args"][0] = {"$repeat": ["<p>", "x", n, "</p>"]}
        if "result" in case:
            case["result"] = {"$length": len(case["result"])}
    # Hostile and malformed input, as an attacker or a broken editor would write it: what the original keeps of it
    hostile = [
        "<a href=javascript&colon;alert(1)>x</a>", "<a href='jav&#x0A;ascript:alert(1)'>x</a>", "<a href=\"&#106;avascript:alert(1)\">x</a>",
        "<a href=\"https://x\" href=\"javascript:alert(1)\">dup</a>", "<a href=\"javascript:alert(1)\" href=\"https://x\">dup</a>",
        "<a href=\"https://x/\"onmouseover=\"alert(1)\">q</a>", "<a href=\"https://x/\\\"onmouseover=alert(1)\">q</a>",
        "<a href=\"https://a\tb\">t</a>", "<a href=\"vbscript:x\">v</a>", "<a href=\"HTTPS://X\">u</a>", "<a href=\"/\\evil\">b</a>",
        "<a href=\"https://x\"><a href=\"https://y\">nested</a></a>", "<a href=\"#\" title=\"[[tender:1]]\">t</a>",
        "<img src=\"/t/exemplo/contracts/images/12/\" onerror=\"alert(1)\" alt=\"\"><script>x</script>",
        "<img src=\"/t/exemplo/contracts/images/12/\" alt=\"\" onload=alert(1)//\">", "<img alt='\" onerror=alert(1) x=\"' src='/t/a/contracts/images/1/'>",
        "<img src='/t/a/contracts/images/1/' alt='<script>alert(1)</script>'>", "<img src='/t/a/contracts/images/1234567890/'>",
        "<img src='/t/a/contracts/images/١٢/'>", "<img src='/t/a b/contracts/images/1/'>", "<img src='/t/a/contracts/images/1/\n'>",
        "<img/src='/t/a/contracts/images/1/'>", "<IMG SRC='/t/a/contracts/images/1/'>", "<img src=/t/a/contracts/images/1/ alt=x y=z>",
        "<scr<script>ipt>alert(1)</script>", "<script>alert(1)</script", "<script>a</script >b", "<script>a</script\n>b", "<script>a</scriptx>b</script>c",
        "<SCRIPT>a</SCRIPT>b", "<script><!--</script>-->b", "<style>a</style x=\">\">b", "<xmp><b>x</b></xmp>after", "<noembed><b>x</b></noembed>y",
        "<noframes><p>x</p></noframes>z", "<plaintext><b>x</b>", "<iframe srcdoc=\"<script>alert(1)</script>\"></iframe>t",
        "<svg/onload=alert(1)>s", "<math><mtext><img src=x onerror=alert(1)></mtext></math>m", "<template><script>x</script></template>t",
        "<!--><script>alert(1)</script>-->c", "<!---><p>a</p>", "<!-- a --!><p>b</p>", "<!-- a -- ><p>c</p> -->d", "<!--", "<!---", "<!-- x",
        "<!DOCTYPE html><p>d</p>", "<!doctype", "<!x><p>e</p>", "<![CDATA[<script>x</script>]]><p>f</p>", "<?xml?><p>g</p>", "</ p>h", "</>i",
        "</3>j", "</p x=\">\">k", "<p/>l", "<p / >m", "<p\n>n</p\n>", "<p\x00>o</p>", "<p\u00a0>p</p>", "<pİ>q</pİ>", "<ul><li>a</ul></li>b",
        "<table><td>a<tr><td>b</table>", "<td colspan=' 2 '>x", "<td colspan=02>x", "<td colspan=99 rowspan=100>x", "<th colspan=1e1>y",
        "<td colspan=\"2\" colspan=\"3\">z", "<h1 onclick=x>a</h1>", "<b><i>a</b></i>", "<div><div><p>x</div></div>", "<pre><b>x</pre></b>y",
        "<code>&lt;script&gt;</code>", "&amp;lt;", "&ampx &amp &lt3 &LT; &eacute &eacutex &notit; &notin; &#65 &#x41 &#0; &#xD800; &#x110000; &#128;",
        "&#1114112; &#99999999999999999999; &#x; &# &", "&nbsp&nbsp;", "a &b c", "&" + "a" * 40 + ";", "<p>&#13;&#10;</p>", "\r\n<p>\r</p>",
        "<p>\u2028\u2029\ufeff</p>", "<p>" + "<b>" * 50 + "x", "<" * 10, ">" * 5 + "<p>" + "<" * 3, "<a href=\"https://x\">[[tender:1]]</a>",
        "<p>[[tender:1|<b>x</b>]]</p>", "<p>[[tender:1|&lt;b&gt;]]</p>", "<a href=https://x?a=1&b=2&amp;c=3>q</a>", "<a href='https://x/&quot;onclick=&quot;'>q</a>",
        "<a href='mailto:a@b.pt?subject=&lt;x&gt;'>m</a>", "<a href='#&#x22;x'>h</a>", "<a href=' #x '>h</a>", "<a href='/t/x/../../etc'>h</a>",
        "<a href='https://x' rel=opener target=_self>r</a>", "<base href='https://evil/'><a href='/x'>b</a>", "<meta http-equiv=refresh content='0;url=x'>m",
        "<link rel=stylesheet href=x>l", "<form action=x><button formaction=y>b</button></form>", "<input autofocus onfocus=alert(1)>",
        "<details open ontoggle=alert(1)>d</details>", "<video><source onerror=alert(1)></video>v", "<marquee onstart=alert(1)>m</marquee>",
        "<isindex action=javascript:alert(1)>", "<frameset><frame src=x></frameset>", "<object><param name=x value=y></object>o",
    ]
    for html in hostile:
        r.call("clean", rt.clean, html)
    # A seeded fuzz of fragments of markup, glued at random: the tokenizer's corners meet one another
    rng = random.Random(77)
    pieces = ["<p>", "</p>", "<b>", "</b>", "<a href='https://x'>", "<a href=\"javascript:x\">", "</a>", "<img src='/t/a/contracts/images/1/'>",
              "<img src=x>", "<script>", "</script>", "<style>", "</style>", "<!--", "-->", "--!>", "<!", "<?", ">", "<", "</", "&", "&amp;", "&lt",
              "&#60;", "&#x3c", "&eacute", "&notin;", "'", "\"", "=", " ", "\n", "\t", "/", "x", "é", "😀", "[[tender:1]]", "<li>", "<ul>", "</ul>",
              "<td colspan=2>", "<table>", "</table>", "<xmp>", "</xmp>", "<textarea>", "</textarea>", "<svg>", "</svg>", "<br/>", "<hr>", "<pre>",
              "</pre>", "<code>", "<h1>", "<div>", "</div>", "<P>", "<A HREF=#X>", "<![CDATA[", "]]>", "<!DOCTYPE x>", "onclick=", "<p x=", "<p\x00>"]
    for _ in range(500):
        html = "".join(rng.choice(pieces) for _ in range(rng.randint(1, 14)))
        r.call("clean", rt.clean, html)
    for text in [None, "", "  ", "one line", "two\nlines", "para\n\npara", "a\r\nb\r\n\r\nc", "a\rb", "  x  \n\n\n  y  ", "<b>&</b>",
                 "1 < 2 > 0 \"q\" 'a'", "\n\n", "a\n \nb", "a\n\t\nb"]:
        r.call("from_plain", rt.from_plain, text)
    r.write("richtext.json")


def dashboard_rules(R):
    from dashboard import activity, durations, gantt, priority, services, workflow_map

    r = R("dashboard (pure parts)", "the rules of the reports that need no database")
    rng = random.Random(30)
    # Gantt bars of contracts and tenders
    days = [None, D(2026, 1, 1), D(2026, 6, 30), D(2026, 12, 10), D(2027, 3, 1)]
    for a in days:
        for b in days:
            for ra in [None, D(2026, 2, 1)]:
                for rb in [None, D(2026, 12, 9), D(2026, 12, 11)]:
                    for cd in [None, D(2025, 12, 1)]:
                        r.call("contract_span", gantt.contract_span, a, b, ra, rb, cd, D(2026, 12, 10))
    for n in range(40):
        phases = random_phases(rng)
        for state in rng.sample(STATES, 4):
            for state_due in [None, D(2026, 12, 31), D(2025, 1, 1)]:
                r.call("tender_span", gantt.tender_span, phases, state_due, state, D(2026, 12, 10))
        for est in [None, D(2026, 3, 1), D(2027, 3, 1)]:
            r.call("overrun_days", gantt.overrun_days, phases, est)
        for today in todays(phases):
            r.call("estimate_end", services.estimate_end, phases, today)
    r.call("tender_span", gantt.tender_span, {}, None, "lead", D(2026, 12, 10))
    r.call("tender_span", gantt.tender_span, {}, D(2027, 1, 1), "lead", D(2026, 12, 10))
    # months
    for day in [D(2026, 1, 31), D(2026, 3, 31), D(2024, 2, 29), D(2026, 12, 15)]:
        for n in [-25, -12, -1, 0, 1, 6, 13]:
            r.call("add_months", services.add_months, day, n)
    # continuity of contracts (DSH-0004)
    def row(scope, start, end):
        return {"scope_id": scope, "spans": {"contract": (start, end), "real": (start, end)}}
    me = row(1, D(2026, 1, 1), D(2026, 12, 31))
    others = [row(1, D(2027, 1, 10), D(2027, 12, 31)), row(1, D(2027, 2, 15), D(2028, 1, 1)), row(1, None, D(2028, 1, 1)),
              row(1, D(2026, 6, 1), D(2026, 11, 30)), row(2, D(2027, 1, 1), D(2028, 1, 1)), row(1, D(2027, 1, 30), D(2027, 6, 1)),
              row(1, D(2027, 1, 31), D(2027, 6, 1))]
    for o in others:
        for active in [set(), {1}]:
            r.record("continues", [me, "contract", {1: [me, o], 2: [o]}, active],
                     services.continues(me, "contract", {1: [me, o], 2: [o]}, active))
    r.record("continues", [row(None, None, D(2026, 1, 1)), "real", {}, {1}], services.continues(row(None, None, D(2026, 1, 1)), "real", {}, {1}))
    # priority
    for value in [None, 0, Decimal("36500"), Decimal("1000.50")]:
        for start, end in [(D(2026, 1, 1), D(2026, 12, 31)), (D(2025, 7, 1), D(2027, 6, 30)), (D(2026, 5, 5), D(2026, 5, 4)),
                           (None, D(2026, 1, 1)), (D(2026, 5, 5), D(2026, 5, 5))]:
            case = r.call("pieces", priority.pieces, start, end, value)
            parts = priority.pieces(start, end, value)
            for a, b in [(D(2025, 10, 1), D(2026, 3, 1)), (D(2026, 3, 1), D(2026, 3, 1)), (None, D(2026, 1, 1)), (D(2026, 6, 1), D(2027, 2, 1))]:
                r.call("lost_in", priority.lost_in, parts, a, b, 2026)
    contracts = [(D(2025, 7, 1), priority.pieces(D(2025, 7, 1), D(2027, 6, 30), Decimal("50000"))),
                 (D(2026, 1, 1), priority.pieces(D(2026, 1, 1), D(2026, 12, 31), Decimal("1200")))]
    for need in [None, D(2026, 3, 1)]:
        for proj in [{"est": D(2026, 5, 1), "plan": None}, {"est": D(2026, 1, 1), "plan": D(2026, 9, 1)}]:
            r.call("scenarios", priority.scenarios, contracts, need, proj, 2026)
    # activity periods (ACT-0002)
    r.call("chunks", activity.chunks, list(range(20)), 9)
    r.call("chunks", activity.chunks, [], 9)
    for today in [D(2026, 12, 10), D(2026, 1, 1), D(2026, 3, 31), D(2024, 2, 29), D(2026, 12, 13)]:
        r.call("choices", activity.choices, today)
        for key in ["last7", "week", "prev", "month", "quarter", "year", "custom", "x", ""]:
            for sel in [None, {}, {"month": "2026-11", "quarter": "2026-Q3", "year": "2025", "from": "2026-12-01", "to": "2026-11-01"},
                        {"month": "1999-01", "quarter": "x", "year": "3000", "from": "bad", "to": ""}]:
                r.call("period", activity.period, key, today, sel)
    r.constant("PERIODS", activity.PERIODS)
    r.constant("DURATION_PHASES", durations.PHASES)
    # the workflow map (WFL-0001)
    for counts in [{}, {"lead": 3}, {s: i + 1 for i, s in enumerate(STATES)}, {"tramitacao": 2, "perdido": 1, "cancelado": 4, "sucesso": 9}]:
        r.call("workflow_map", workflow_map.build, counts)
    r.write("dashboard-rules.json")


def entities_data():
    """app/js/domain/entities-data.js: the named character references of HTML5 that Python's html.unescape reads
    (html.entities.html5), for the port of the sanitiser (richtext.js)."""
    import json
    from html.entities import html5
    from pathlib import Path

    names = sorted(html5)
    text = f"""// Generated by tools/oracle/oracle.py from Python's html.entities.html5: do not edit.
// The named character references of HTML5 ("amp;" and the legacy "amp" alike), as Python's html.unescape reads them.
// @relation(JRN-0002, scope=file)
(function (root, factory) {{
  var node = typeof module === 'object' && module.exports;
  var api = factory();
  if (node) module.exports = api;
  else (root.CM = root.CM || {{}}).entitiesData = api;
}})(typeof self !== 'undefined' ? self : globalThis, function () {{
  'use strict';
  return {json.dumps({n: html5[n] for n in names}, ensure_ascii=True, separators=(',', ':'))};
}});
"""
    path = Path(__file__).resolve().parent.parent.parent / "app" / "js" / "domain" / "entities-data.js"
    path.write_text(text, encoding="utf-8")
    print(f"  {path.name}: {len(names)} names")


# Names for the order of the scope tree: plain, cased, accented (composed and decomposed), ligatures and compatibility
# forms (which NFKD unfolds), letters whose casefold is not their lower case, marks of other scripts, digits.
SCOPE_NAMES = [
    "DGA", "Apps", "apps", "APPS", "Outsystems", "Formação", "Formac\u0327a\u0303o", "DSCI", "Ética", "Etica 2", "Eva", "Évora", "Ega",
    "Ágata", "Zebra", "resume", "Résumé", "RÉSUMÉ", "árvore", "DGA 2", "I/O", "", " ", "a", "A", "Straße", "STRASSE", "strasse",
    "ẞ", "ß", "ﬁle", "file", "ﬀ", "Ǆ", "ǅ", "ǆ", "ΣΑΣ", "σας", "ς", "İstanbul", "ı", "ﬃ", "²", "2", "Ⅻ", "xii", "ｆｕｌｌ", "full",
    "Ꭰ", "ꭰ", "ᏸ", "Ᏸ", "ŉ", "ǰ", "ΐ", "Ꙁ", "ꙁ", "ﬆ", "Åström", "Ångström", "Ångström", "ø", "Ø", "æ", "Æ", "œ", "ð", "þ",
    "한국어", "日本語 ✓", "中文", "ا\u064e", "क\u093f", "a\u0301\u0302", "a\u0302\u0301", "\u0301", "e\u20dd", "😀", "😀a",
    "\u00a0x", "x\u200b", "\ufeffa", "ꜳ", "ǈ", "Ǉ", "ǉ", "\u1e9e", "ſ", "K", "Å", "µ", "ͅ", "ι", "ᾳ", "ᾼ",
]


def scopes(R):
    """The key that orders the siblings of the scope tree (scopes/services.py _sort_key): NFKD, casefold, without
    combining marks; the full form breaks ties."""
    import unicodedata
    from scopes import services

    r = R("scopes.services", "the sort key of the scope tree: names without case, accents or compatibility forms")
    r.constant("unidata_version", unicodedata.unidata_version)
    rng = random.Random(23)
    pool = [c for name in SCOPE_NAMES for c in name] + list("abcxyzABCXYZ éÉçÇ-_./0129")
    names = SCOPE_NAMES + ["".join(rng.choice(pool) for _ in range(rng.randint(1, 8))) for _ in range(400)]
    for name in names:
        r.call("_sort_key", lambda n: list(services._sort_key(SimpleNamespace(name=n))), name)
    r.write("scopes.json")


def fold_data():
    """app/js/domain/fold-data.js: Python's str.casefold() and unicodedata.combining(), for the order of the scope tree
    (names.js tree_key). JavaScript has no casefold, and \\p{M} is not the set of combining classes."""
    import json
    import unicodedata
    from pathlib import Path

    from db_cases import _runs

    single, multi, marks = [], {}, []
    for cp in list(range(0, 0xD800)) + list(range(0xE000, 0x110000)):
        c = chr(cp)
        f = c.casefold()
        if f != c:
            if len(f) == 1:
                single.append((cp, ord(f)))
            else:
                multi[cp] = f
        if unicodedata.combining(c):
            marks.append(cp)
    ranges, i = [], 0
    while i < len(marks):
        j = i
        while j + 1 < len(marks) and marks[j + 1] == marks[j] + 1:
            j += 1
        ranges.append(f"{marks[i]:x}" if i == j else f"{marks[i]:x}-{marks[j]:x}")
        i = j + 1
    text = f"""// Generated by tools/oracle/oracle.py from Python's unicodedata (Unicode {unicodedata.unidata_version}): do not edit.
// casefold: "<first>:<count>:<step>:<delta>", base 36, characters that fold to one character; casefold_multi: those
// that fold to several. combining: the code points whose canonical combining class is not 0, as hexadecimal ranges.
// @relation(SCP-0004, scope=file)
(function (root, factory) {{
  var node = typeof module === 'object' && module.exports;
  var api = factory();
  if (node) module.exports = api;
  else (root.CM = root.CM || {{}}).foldData = api;
}})(typeof self !== 'undefined' ? self : globalThis, function () {{
  'use strict';
  return {{
    unicode: {json.dumps(unicodedata.unidata_version)},
    casefold: {json.dumps(" ".join(_runs(single)))},
    casefold_multi: {json.dumps({format(k, 'x'): v for k, v in multi.items()}, ensure_ascii=True, separators=(',', ':'))},
    combining: {json.dumps(" ".join(ranges))}
  }};
}});
"""
    path = Path(__file__).resolve().parent.parent.parent / "app" / "js" / "domain" / "fold-data.js"
    path.write_text(text, encoding="utf-8")
    print(f"  {path.name}: {len(single) + len(multi)} case folds, {len(marks)} combining marks in {len(ranges)} ranges")


def run(R):
    entities_data()
    fold_data()
    for fn in (workflow, replanning, forecast, tender_gantt, execution, money, journal, todo_sorting, list_sorting, richtext, dashboard_rules,
               scopes):
        fn(R)
