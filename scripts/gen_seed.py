"""Genera SQL d'escoles, activitats i monitors a partir del TSV exportat de
"Monitors per activitat 26-27" (Drive). Ús: python3 scripts/gen_seed.py entrada.tsv > sortida.sql
"""
import csv
import re
import sys

DIES = {"dilluns": 1, "dimarts": 2, "dimats": 2, "dimecres": 3, "dijous": 4, "divendres": 5, "dissabte": 6, "diumenge": 7}
PETITES = {"de", "del", "la", "les", "el", "els", "i", "a"}
ZONES = {"GIRONA": "Girona", "ALTRES": "Garrotxa i altres"}


def q(v):
    if v is None or v == "":
        return "null"
    return "'" + str(v).replace("'", "''") + "'"


def titol(s):
    out = []
    words = s.lower().split()
    for i, w in enumerate(words):
        if i == 1 and words[0] in ("escola", "institut"):
            out.append(w[:1].upper() + (w[1:2] + w[2:].capitalize() if w[1:2] == "'" else w[1:]))
        elif i > 0 and w in PETITES:
            out.append(w)
        elif w.startswith("d'") or w.startswith("l'"):
            out.append(w[:2] + w[2:].capitalize() if i > 0 else w[0].upper() + w[1:2] + w[2:].capitalize())
        else:
            out.append(w[:1].upper() + w[1:])
    return " ".join(out)


def escola(raw):
    m = re.match(r"^(.*?)\s*\((.*)\)\s*$", raw)
    nom, poble = (m.group(1), m.group(2)) if m else (raw, None)
    return titol(nom), poble


def dies(txt):
    t = txt.lower()
    if " a " in t and "dilluns a divendres" in t:
        return [1, 2, 3, 4, 5]
    return sorted({n for k, n in DIES.items() if re.search(r"\b" + k + r"\b", t)})


def hores(txt):
    if "/" in txt:
        return None, None
    nums = re.findall(r"(\d{1,2})(?:[:,;](\d{2}))?", txt)
    if len(nums) < 2:
        return None, None
    f = lambda h, m: f"{int(h):02d}:{m or '00'}"
    return f(*nums[0]), f(*nums[1])


def tipus(nom, inici):
    if "acollida" in nom.lower():
        return "acollida"
    if inici and "11:30" <= inici < "15:30":
        return "migdia"
    return "extraescolar"


def main(path):
    rows = list(csv.DictReader(open(path, encoding="utf-8"), delimiter="\t"))
    escoles, monitors, activitats = {}, {}, {}
    for r in rows:
        nom, poble = escola(r["Escola"].strip())
        escoles.setdefault(nom, (poble, ZONES.get(r["Zona"].strip(), r["Zona"].strip())))
        mon = r["Monitor"].strip()
        mail = r["Correu"].strip().lower() or None
        key_m = mail or mon.lower()
        monitors.setdefault(key_m, (mon, mail, ZONES.get(r["Zona"].strip())))
        ini, fi = hores(r["Horari"])
        key_a = (nom, r["Activitat"].strip(), r["Dia"].strip(), r["Horari"].strip())
        a = activitats.setdefault(key_a, {"dies": dies(r["Dia"]), "ini": ini, "fi": fi, "monitors": []})
        if key_m not in a["monitors"]:
            a["monitors"].append(key_m)

    print("-- Generat automàticament des de 'Monitors per activitat 26-27'")
    print("begin;")
    for nom, (poble, zona) in escoles.items():
        print(f"insert into public.schools (name, town, zone) values ({q(nom)}, {q(poble)}, {q(zona)}) on conflict (name) do nothing;")
    for key, (nom, mail, zona) in monitors.items():
        print(
            f"insert into public.monitors (full_name, email, zone) select {q(nom)}, {q(mail)}, {q(zona)} "
            f"where not exists (select 1 from public.monitors where lower(full_name) = lower({q(nom)}) or (email is not null and lower(email) = lower({q(mail)})));"
        )
    for (esc, act, dia, horari), a in activitats.items():
        wd = "{" + ",".join(map(str, a["dies"])) + "}"
        sched = f"{dia} · {horari}"
        print(
            "insert into public.activities (school_id, name, kind, weekdays, start_time, end_time, schedule_text) "
            f"select id, {q(act)}, {q(tipus(act, a['ini']))}, '{wd}', {q(a['ini'])}, {q(a['fi'])}, {q(sched)} "
            f"from public.schools where name = {q(esc)} "
            f"and not exists (select 1 from public.activities x join public.schools s2 on s2.id = x.school_id where s2.name = {q(esc)} and x.name = {q(act)} and x.schedule_text = {q(sched)});"
        )
        for i, km in enumerate(a["monitors"]):
            nom, mail, _ = monitors[km]
            cond = f"lower(m.email) = lower({q(mail)})" if mail else f"lower(m.full_name) = lower({q(nom)})"
            print(
                "insert into public.activity_monitors (activity_id, monitor_id, role) "
                f"select x.id, m.id, {q('titular' if i == 0 else 'suport')} from public.activities x join public.schools s on s.id = x.school_id, public.monitors m "
                f"where s.name = {q(esc)} and x.name = {q(act)} and x.schedule_text = {q(sched)} and {cond} on conflict do nothing;"
            )
    print("commit;")


if __name__ == "__main__":
    main(sys.argv[1])
