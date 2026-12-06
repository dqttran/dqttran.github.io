"""Write the site's content from the Google Sheet, so it never lives in the repo.

The GitHub Action runs this before `jekyll build`. Locally:
    $env:SHEET_URL = "<export link>"; python tools/sheet/sheet_to_site.py
    python tools/sheet/sheet_to_site.py --xlsx site.xlsx --out tmp --no-files   # a test run

The sheet is written for people; this turns it into what the templates read:
- Tabs and columns have plain names (TABS below). Rows show in the sheet's order, except News and
  Publications, which sort by date.
- Points and Authors: one per line in the cell.
- Text can use [text](https://...) for a link, [text](Paper name) for a link to a paper or project on
  the page, and **bold**. The Bio's paragraphs are separated by a blank line.
- Photo, CV, Resume, Image and Demo video take a Google Drive link ("Anyone with the link"). The file is
  downloaded into assets/uploads/ under the name it has in Drive.
- Anchors, file names and arXiv links are made from the titles and the arXiv number.
- Animation picks one of the animated demos (ANIMATIONS below) to show beside a project or research entry.
  Animation example holds its text, one item per line in the order ANIMATIONS gives; empty keeps the
  demo's own example. Animation caption replaces its caption.
- The ChatHallulu tab fills in tools/sheet/chathallulu.yml, which holds the rest of the bot's setup.

Nothing here prints a link, so links stay out of the Action's logs.
"""
import argparse
import datetime as dt
import io
import os
import re
import sys
import urllib.request

import openpyxl
import yaml

HERE = os.path.dirname(os.path.abspath(__file__))
UPLOADS = "assets/uploads"

# Tab: (data file, key in it or None for the whole file, [(column, field, kind)])
LIST, FILE, BR, PAPER, LINES = "list", "file", "br", "paper", "lines"
ANIM = [("Animation", "anim"), ("Animation example", "anim_example", LINES), ("Animation caption", "anim_caption")]
# The animated demos in _includes/demos/, and what each line of Animation example is. The drawings, scores
# and timings stay in the demo's file, so the example has to agree with them (the chart's peak, the span).
ANIMATIONS = {
    "attribution": ["the answer sentence taken from the text", "the answer sentence taken from the image"],
    "moment_search": ["the query", "the matched time span"],
    "tool_vqa": ["the question", "the model's thought", "the answer"],
}
TABS = {
    "Education": ("profile", "education", [("School", "name"), ("Degree", "position", BR), ("Dates", "date")]),
    "Teaching": ("profile", "teaching", [("Role", "name"), ("Dates", "date")]),
    "Awards": ("profile", "awards", [("Award", "name"), ("Dates", "date")]),
    "Skills": ("profile", "skills", [("Group", "name"), ("Skills", "items")]),
    "Experience": ("experience", None, [
        ("Company", "name"), ("Title", "position"), ("Place", "place"), ("Dates", "date"),
        ("Points", "points", LIST), ("Stack", "stack"), ("Keywords", "keywords")]),
    "Projects": ("projects", None, [
        ("Title", "title"), ("Summary", "summary"), ("Dates", "date"), ("Repo", "repo"),
        ("Image", "cover", FILE), ("Image description", "cover_alt"), ("Demo video", "demo", FILE),
        ("Points", "points", LIST), ("Stack", "stack"), ("Keywords", "keywords"), *ANIM]),
    "Research": ("research", "projects", [
        ("Title", "title"), ("Summary", "summary"), ("Dates", "date"), ("Status", "status"),
        ("Paper", "paper", PAPER), ("Where", "where"), ("Points", "points", LIST), ("Keywords", "keywords"),
        *ANIM]),
    "Ongoing research": ("research", "ongoing", [("Title", "title"), ("Where", "where"), ("Status", "status")]),
}
PROFILE = ["Name", "Short name", "Lines under name", "Open to", "Email", "Google Scholar", "GitHub", "LinkedIn",
           "Bio", "Site description", "Photo", "CV", "Resume"]
PUBLICATIONS = ["Title", "Summary", "Authors", "Date", "Venue", "Status", "arXiv", "Code", "Links", "Image",
                "Image description", "Abstract"]
NEWS = ["Date", "News"]
TESTS = ["Expect", "Question", "Answer checks", "Note"]
EXPECT = ("site", "general", "chat")
CASES_HEADER = """# Written from the sheet's Tests tab by sheet_to_site.py: edit the tab, not this file.
# expect | question | answer checks
# expect: site (cites the site), general (labeled as not from the site), chat (neither), or empty.
# Checks: words the answer must contain, separated by ";", and "!words" it must not."""
BOT = ["Bio, in the third person", "Research questions", "Research results so far", "Starter questions"]


class SheetError(Exception):
    pass


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "sheet_to_site"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read(), r.headers.get("Content-Disposition", "")


def cell(v):
    if v is None:
        return None
    if isinstance(v, bool):
        return v
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    if isinstance(v, dt.datetime):
        return v.strftime("%Y-%m-%d")
    if isinstance(v, dt.date):
        return v.strftime("%Y-%m-%d")
    v = str(v).replace("\r\n", "\n").strip()
    return v or None


def one_line(s):
    return re.sub(r"\s*\n\s*", " ", s.strip())


def slug(title):
    return re.sub(r"[^a-z0-9]+", "-", re.split(r"[,:]", title)[0].lower()).strip("-")


class Site:
    def __init__(self, book, out, download):
        self.out, self.download, self.files = out, download, {}
        self.tabs = {}
        for ws in book.worksheets:
            it = ws.iter_rows(values_only=True)
            header = [cell(h) for h in next(it, [])]
            rows = []
            for n, r in enumerate(it, start=2):
                row = {h: cell(v) for h, v in zip(header, r) if h and cell(v) is not None}
                if row:
                    rows.append((n, row))
            self.tabs[ws.title.strip()] = rows
        self.pubs = {slug(r["Title"]) for _, r in self.tab("Publications", PUBLICATIONS) if "Title" in r}
        self.projs = {slug(r["Title"]) for _, r in self.tab("Projects", [c[0] for c in TABS["Projects"][2]])
                      if "Title" in r}

    def tab(self, name, columns):
        if name not in self.tabs:
            raise SheetError(f"There's no tab named \"{name}\".")
        for _, row in self.tabs[name]:
            for h in row:
                if h not in columns:
                    raise SheetError(f"{name}: unknown column \"{h}\". The columns are: {', '.join(columns)}.")
        return self.tabs[name]

    def link_to(self, target, where):
        s = slug(target)
        if s in self.pubs:
            return f"#pub-{s}"
        if s in self.projs:
            return f"#proj-{s}"
        raise SheetError(f"{where}: \"{target}\" isn't a link or the name of a paper or project.")

    def text(self, s, where):
        def link(m):
            t, target = m.group(1), m.group(2).strip()
            if re.match(r"(https?:|mailto:|/|#)", target):
                ext = ' target="_blank"' if target.startswith("http") else ""
                return f'<a href="{target}"{ext}>{t}</a>'
            return f'<a href="{self.link_to(target, where)}">{t}</a>'
        s = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", link, s)
        return re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", s)

    def file(self, link, where):
        if link in self.files:
            return self.files[link]
        if not self.download:
            path = f"/{UPLOADS}/{os.path.basename(link)}"
        elif not link.startswith("http"):
            raise SheetError(f"{where}: paste a Google Drive link to the file.")
        else:
            m = re.search(r"drive\.google\.com/(?:file/d/|open\?id=|uc\?.*id=)([\w-]+)", link)
            url = f"https://drive.usercontent.google.com/download?id={m.group(1)}&export=download&confirm=t" \
                if m else link
            body, disp = fetch(url)
            if body[:15].lower().startswith((b"<!doctype html", b"<html")):
                raise SheetError(f"{where}: got a web page, not the file. Share it as \"Anyone with the link\".")
            name = re.search(r"filename\*=UTF-8''([^;]+)|filename=\"?([^\";]+)", disp)
            name = urllib.request.unquote(name.group(1) or name.group(2)) if name else link.rstrip("/").split("/")[-1]
            name = re.sub(r"[^\w.-]+", "_", name)
            path = f"/{UPLOADS}/{name}"
            dest = os.path.join(self.out, UPLOADS, name)
            os.makedirs(os.path.dirname(dest), exist_ok=True)
            with open(dest, "wb") as f:
                f.write(body)
        self.files[link] = path
        return path

    def value(self, v, kind, where):
        if kind == LIST:
            return [self.text(x.strip(), where) for x in v.split("\n") if x.strip()]
        if kind == LINES:
            return [x.strip() for x in v.split("\n") if x.strip()]
        if kind == FILE:
            return self.file(v, where)
        if kind == PAPER:
            return self.link_to(v, where)
        v = self.text(v, where)
        return v.replace("\n", "<br/>") if kind == BR else re.sub(r"\s*\n\s*", " ", v)

    def animation(self, e, where):
        if "anim" not in e:
            raise SheetError(f"{where}: Animation example and Animation caption need an Animation.")
        if e["anim"] not in ANIMATIONS:
            raise SheetError(f"{where}, Animation: \"{e['anim']}\" isn't one of {', '.join(ANIMATIONS)}.")
        lines = ANIMATIONS[e["anim"]]
        if "anim_example" in e and len(e["anim_example"]) != len(lines):
            raise SheetError(f"{where}, Animation example: {e['anim']} takes {len(lines)} lines, one each for "
                             f"{'; '.join(lines)}. This has {len(e['anim_example'])}.")

    def fields(self, name):
        rows = self.tab(name, ["Field", "Value", "Note"])
        return {r["Field"]: (r.get("Value"), f"{name}, {r['Field']}") for _, r in rows if "Field" in r}

    def build(self):
        data = {"profile": {}, "research": {}}

        f = self.fields("Profile")
        for k in f:
            if k not in PROFILE:
                raise SheetError(f"Profile: unknown field \"{k}\". The fields are: {', '.join(PROFILE)}.")
        def need(k):
            if not f.get(k, (None,))[0]:
                raise SheetError(f"Profile: \"{k}\" is empty.")
            return f[k][0]

        def user(k, pattern):  # a profile link or just the username
            m = re.search(pattern, need(k))
            return m.group(1) if m else need(k)

        p = data["profile"]
        p["primary_name"] = p["navbar_name"] = need("Name")
        p["short_name"] = one_line(f.get("Short name", (None,))[0] or need("Name").split()[0])
        p["positions"] = [{"name": x.strip()} for x in need("Lines under name").split("\n") if x.strip()]
        if f.get("Open to", (None,))[0]:
            p["open_to"] = [x.strip() for x in f["Open to"][0].split("\n") if x.strip()]
        p["email"] = need("Email")
        p["gscholar"] = user("Google Scholar", r"user=([\w-]+)")
        p["github"] = user("GitHub", r"github\.com/([\w-]+)")
        p["linkedin"] = user("LinkedIn", r"linkedin\.com/in/([\w-]+)")
        paras = [one_line(x) for x in re.split(r"\n\s*\n", need("Bio")) if x.strip()]
        p["short_bio"] = "\n".join(f"<p>{self.text(x, f['Bio'][1])}</p>" for x in paras)
        # For search engines and link previews: the field, or else the Bio's first paragraph, as plain text.
        desc = one_line(f.get("Site description", (None,))[0] or "") or paras[0]
        p["description"] = re.sub(r"\*\*(.+?)\*\*", r"\1", re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", desc))
        for k, field in [("Photo", "portrait_url"), ("CV", "cv_link"), ("Resume", "resume_link")]:
            p[field] = self.file(need(k), f[k][1])

        for name, (file, key, cols) in TABS.items():
            entries = []
            for n, row in self.tab(name, [c[0] for c in cols]):
                e = {}
                for col, field, *kind in cols:
                    if col in row:
                        e[field] = self.value(row[col], kind[0] if kind else None, f"{name}, row {n}, {col}")
                if name == "Projects":
                    if "title" not in e:
                        raise SheetError(f"Projects, row {n}: the Title is empty.")
                    e = {"title": e["title"], "anchor": f"proj-{slug(e['title'])}", "file": f"{slug(e['title'])}.md",
                         **e}
                if "anim" in e or "anim_example" in e or "anim_caption" in e:
                    self.animation(e, f"{name}, row {n}")
                entries.append(e)
            if key:
                data[file][key] = entries
            else:
                data[file] = entries

        out = {f"_data/{k}.yml": dump(v) for k, v in data.items()}

        for n, r in self.tab("Publications", PUBLICATIONS):
            where = f"Publications, row {n}"
            if not r.get("Title") or not r.get("Date"):
                raise SheetError(f"{where}: Title and Date are needed.")
            e = {"title": r["Title"], "anchor": f"pub-{slug(r['Title'])}", "date": date(r["Date"], where)}
            if r.get("Venue"):
                e["pub"] = r["Venue"]
            if r.get("Status"):
                e["status"] = r["Status"]
            links = {}
            if r.get("arXiv"):
                m = re.search(r"(\d{4}\.\d{4,5})", r["arXiv"])
                if not m:
                    raise SheetError(f"{where}: the arXiv cell needs a number like 2607.01420.")
                e["arxiv"] = m.group(1)
                links = {"arXiv": f"https://arxiv.org/abs/{m.group(1)}", "PDF": f"https://arxiv.org/pdf/{m.group(1)}"}
            if r.get("Code"):
                links["Code"] = r["Code"]
            for x in r.get("Links", "").split("\n"):  # [Name](https://...), one per line
                if x.strip():
                    m = re.fullmatch(r"\[([^\]]+)\]\((https?://[^)\s]+)\)", x.strip())
                    if not m:
                        raise SheetError(f"{where}, Links: write each link as [Name](https://...), one per line.")
                    links[m.group(1).strip()] = m.group(2)
            if r.get("Image"):
                e["cover"] = self.file(r["Image"], f"{where}, Image")
            if r.get("Image description"):
                e["cover_alt"] = r["Image description"]
            if r.get("Summary"):
                e["summary"] = self.text(re.sub(r"\s*\n\s*", " ", r["Summary"]), f"{where}, Summary")
            if r.get("Abstract"):
                e["abstract"] = re.sub(r"\s*\n\s*", " ", r["Abstract"])
            e["authors"] = [x.strip() for x in r.get("Authors", "").split("\n") if x.strip()]
            if links:
                e["links"] = links
            out[f"_publications/{e['date'][:4]}-{slug(r['Title'])}.md"] = "---\n" + dump(e) + "---\n"

        for n, r in self.tab("News", NEWS):
            where = f"News, row {n}"
            if not r.get("Date") or not r.get("News"):
                raise SheetError(f"{where}: Date and News are needed.")
            e = {"title": self.text(re.sub(r"\s*\n\s*", " ", r["News"]), where), "date": date(r["Date"], where)}
            out[f"_news/{e['date']}-{n}.md"] = "---\n" + dump(e) + "---\n"

        f = self.fields("ChatHallulu")
        for k in f:
            if k not in BOT:
                raise SheetError(f"ChatHallulu: unknown field \"{k}\". The fields are: {', '.join(BOT)}.")
        with open(os.path.join(HERE, "chathallulu.yml"), encoding="utf-8") as fh:
            bot = yaml.safe_load(fh.read().replace("{name}", p["short_name"]))
        get = lambda k: (f.get(k, (None,))[0] or "").strip()
        bot["about"] = [re.sub(r"\s*\n\s*", " ", x.strip()) for x in re.split(r"\n\s*\n", get(BOT[0])) if x.strip()]
        for title, k in [("Research questions", BOT[1]), ("Research results so far", BOT[2])]:
            if get(k):
                bot["notes"].append({"section": "Research", "anchor": "research", "title": title,
                                     "text": re.sub(r"\s*\n\s*", " ", get(k))})
        bot["starters"] = [x.strip() for x in get(BOT[3]).split("\n") if x.strip()]
        out["_data/chathallulu.yml"] = dump(bot)

        # ChatHallulu's test questions. Not part of the site: tools/ is excluded from the build.
        if "Tests" in self.tabs:
            lines = [CASES_HEADER]
            for n, r in self.tab("Tests", TESTS):
                if not r.get("Question"):
                    raise SheetError(f"Tests, row {n}: Question is needed.")
                if r.get("Expect", "") not in ("",) + EXPECT:
                    raise SheetError(f"Tests, row {n}: Expect is {', '.join(EXPECT)} or empty, not \"{r['Expect']}\".")
                if "|" in r["Question"] + r.get("Answer checks", ""):
                    raise SheetError(f"Tests, row {n}: \"|\" can't be used in a question or check.")
                if r.get("Note"):
                    lines.append("\n# " + one_line(r["Note"]))
                lines.append(f"{r.get('Expect', '')} | {one_line(r['Question'])} | {one_line(r.get('Answer checks', ''))}".rstrip(" |"))
            out["tools/chathallulu/cases.txt"] = "\n".join(lines) + "\n"
        return out


def date(v, where):
    m = re.match(r"(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$", v.strip())
    if not m:
        raise SheetError(f"{where}: write the date as 2026-02-01 (or 2026-02).")
    return f"{m.group(1)}-{int(m.group(2)):02d}-{int(m.group(3) or 1):02d}"


class Dumper(yaml.SafeDumper):
    """Writes dates unquoted, so Jekyll reads them as dates; multi-line text as a | block."""


Dumper.yaml_implicit_resolvers = {k: [r for r in v if r[0] != "tag:yaml.org,2002:timestamp"]
                                  for k, v in yaml.SafeDumper.yaml_implicit_resolvers.items()}
Dumper.add_representer(str, lambda d, s: d.represent_scalar(
    "tag:yaml.org,2002:str", s, style="|" if "\n" in s else None))


def dump(data):
    return yaml.dump(data, Dumper=Dumper, allow_unicode=True, sort_keys=False, width=10**6)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--xlsx", help="a downloaded copy instead of SHEET_URL")
    ap.add_argument("--out", default=os.path.join(HERE, "..", ".."))
    ap.add_argument("--no-files", action="store_true", help="don't download; for a test run")
    args = ap.parse_args()

    if args.xlsx:
        data = open(args.xlsx, "rb").read()
    elif os.environ.get("SHEET_URL"):
        data = fetch(os.environ["SHEET_URL"])[0]
    else:
        sys.exit("Set SHEET_URL or pass --xlsx.")
    try:
        book = openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    except Exception:
        sys.exit("Couldn't read the sheet. Is it shared as \"Anyone with the link\", and is SHEET_URL the export link?")
    site = Site(book, args.out, not args.no_files)
    try:
        out = site.build()
    except SheetError as e:
        sys.exit(f"Sheet problem: {e}")

    for folder in ("_publications", "_news"):  # rows deleted from the sheet disappear from the site
        d = os.path.join(args.out, folder)
        for name in os.listdir(d) if os.path.isdir(d) else []:
            if name.endswith(".md"):
                os.remove(os.path.join(d, name))
    for path, text in out.items():
        dest = os.path.join(args.out, path)
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        with open(dest, "w", encoding="utf-8", newline="\n") as f:
            f.write(text)
    print(f"Wrote {len(out)} files and {len(site.files)} uploads.")


if __name__ == "__main__":
    main()
