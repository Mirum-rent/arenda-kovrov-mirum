from __future__ import annotations

import argparse
import json
import re
from datetime import datetime, timedelta, timezone
from email.utils import format_datetime
from html import escape
from pathlib import Path
from urllib.parse import urlparse
from xml.etree import ElementTree

SITE = "https://arenda-kovrov-mirum.ru"
MOSCOW = timezone(timedelta(hours=3))
CATEGORIES = {
    "kovry": "Аренда ковров",
    "materialy": "Материалы",
    "chistka": "Чистка",
    "istoriya": "История",
}
IMAGES = {"selection", "materials", "cleaning", "history", "entrance-gallery"}
KEYS = {
    "date", "time", "slug", "title", "description", "category", "region",
    "query", "image", "imageAlt", "paragraphs", "sources",
}
BASELINE = {
    "kovry-dlya-dvuh-vhodov": (
        "Ковры для двух входов: как рассчитать аренду",
        "Что измерить на объекте и как сравнить предложения за одинаковый период.",
        "Аренда ковров",
    ),
    "podgotovka-k-moyke-vitrin": (
        "Как подготовить заявку на мойку витрин",
        "Какие размеры, фотографии и условия доступа нужны для расчёта.",
        "Мойка витрин",
    ),
    "osmotr-pola": (
        "Что проверить перед восстановлением пола",
        "Как описать покрытие и дефекты, чтобы получить сопоставимые предложения.",
        "Восстановление полов",
    ),
}
BASELINE_DATE = datetime(2026, 12, 6, 0, 0, tzinfo=MOSCOW)


def publish_time(article):
    return datetime.fromisoformat(article["date"] + "T" + article["time"]).replace(tzinfo=MOSCOW)


def read_queue(path):
    queue = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(queue, list) or not queue:
        raise ValueError("Ожидается непустой массив статей.")
    used_slugs = set(BASELINE)
    used_times = set()
    for article in queue:
        if not isinstance(article, dict) or set(article) != KEYS:
            raise ValueError("Проверьте поля статей в календаре.")
        if any(not isinstance(article[k], str) or not article[k].strip()
               for k in KEYS - {"paragraphs", "sources"}):
            raise ValueError("Текстовые поля статьи должны быть заполнены.")
        slug = article["slug"]
        if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug) or slug in used_slugs:
            raise ValueError(f"Недопустимый или повторяющийся адрес статьи: {slug}")
        if article["category"] not in CATEGORIES or article["image"] not in IMAGES:
            raise ValueError(f"Неизвестная рубрика или иллюстрация: {slug}")
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", article["date"]) or article["time"] not in {"07:00", "18:00"}:
            raise ValueError(f"Недопустимая дата или время публикации: {slug}")
        release = publish_time(article)
        if release in used_times:
            raise ValueError(f"Две статьи запланированы на {release.isoformat()}")
        paragraphs = article["paragraphs"]
        if not isinstance(paragraphs, list) or len(paragraphs) != 3 or any(
            not isinstance(p, str) or not p.strip() for p in paragraphs
        ):
            raise ValueError(f"Ожидаются три абзаца: {slug}")
        if not isinstance(article["sources"], list):
            raise ValueError(f"Требуется массив источников: {slug}")
        for source in article["sources"]:
            if (not isinstance(source, dict) or set(source) != {"title", "url"}
                    or not isinstance(source["title"], str) or not source["title"].strip()
                    or not isinstance(source["url"], str)):
                raise ValueError(f"Заполните название и URL источника: {slug}")
            url = urlparse(source["url"])
            if url.scheme != "https" or not url.netloc:
                raise ValueError(f"Источник должен иметь адрес HTTPS: {slug}")
        used_slugs.add(slug)
        used_times.add(release)
    return sorted(queue, key=publish_time)


def article_path(slug):
    return f"/articles/{slug}.html"


def cover_path(article):
    return f"/img/blog/{article['image']}.webp"


def article_text(article):
    return "\n".join(f"<p>{escape(paragraph)}</p>" for paragraph in article["paragraphs"])


def source_list(article):
    return "\n".join(
        f'<li><a href="{escape(source["url"])}">{escape(source["title"])}</a></li>'
        for source in article["sources"]
    )


def render_article(article):
    canonical = SITE + article_path(article["slug"])
    image = cover_path(article)
    published = publish_time(article).isoformat()
    title = escape(article["title"])
    description = escape(article["description"])
    image_alt = escape(article["imageAlt"])
    image_credit = ("Фото из галереи сайта, обработано"
                    if article["image"] == "entrance-gallery" else "Иллюстрация")
    category = CATEGORIES[article["category"]]
    data = {
        "@context": "https://schema.org",
        "@type": "BlogPosting",
        "@id": canonical + "#article",
        "headline": article["title"],
        "description": article["description"],
        "datePublished": published,
        "image": SITE + image,
        "inLanguage": "ru",
        "articleSection": category,
        "keywords": article["query"],
        "author": {"@type": "Organization", "name": "ООО «МИРУМ»", "url": SITE + "/"},
        "publisher": {"@type": "Organization", "name": "ООО «МИРУМ»"},
        "mainEntityOfPage": canonical,
    }
    structured_data = json.dumps(data, ensure_ascii=False, indent=2).replace("<", "\\u003c")
    sources = ""
    if article["sources"]:
        sources = f"<h2>Источники</h2>\n<ul>{source_list(article)}</ul>"
    return f"""<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{title} | МИРУМ</title>
  <meta name="description" content="{description}">
  <link rel="canonical" href="{canonical}">
  <meta property="og:type" content="article">
  <meta property="og:title" content="{title}">
  <meta property="og:description" content="{description}">
  <meta property="og:url" content="{canonical}">
  <meta property="og:image" content="{SITE}{image}">
  <meta property="og:image:alt" content="{image_alt}">
  <meta property="article:published_time" content="{published}">
  <link rel="alternate" type="application/rss+xml" href="/rss.xml" title="Блог МИРУМ">
  <link rel="stylesheet" href="/css/style.css">
  <link rel="stylesheet" href="/css/mobile.css">
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css">
  <link rel="stylesheet" href="/css/quote.css">
  <script type="application/ld+json">
{structured_data}
  </script>
</head>
<body>
<script src="/includes/header.js"></script>
<main class="reading">
  <a href="/blog.html">Все статьи</a>
  <h1>{title}</h1>
  <p class="editorial-meta">{category} · <time datetime="{published}">{publish_time(article):%d.%m.%Y}</time></p>
  <figure class="editorial-hero">
    <img class="editorial-cover" src="{image}" alt="{image_alt}" decoding="async">
    <figcaption class="editorial-meta">{image_credit}</figcaption>
  </figure>
  {article_text(article)}
  <p class="editorial-actions">
    <a class="quote-add" href="/calculator.html">Рассчитать аренду ковров</a>
    <a href="/arenda-kovrov.html">Условия аренды</a>
  </p>
  {sources}
</main>
<script src="/includes/footer.js"></script>
</body>
</html>
"""


def render_card(article):
    path = article_path(article["slug"])
    release = publish_time(article)
    category = CATEGORIES[article["category"]]
    title = escape(article["title"])
    location = escape(article["region"])
    query = escape(article["query"])
    return f"""<article class="blog-card" data-category="{article['category']}" data-search="{location} {query}">
    <div class="blog-card-image"><img src="{cover_path(article)}" alt="" loading="lazy" decoding="async"></div>
    <div class="blog-card-content">
        <small>{category} · <time datetime="{release.isoformat()}">{release:%d.%m.%Y}</time></small>
        <h2 class="blog-card-title"><a href="{path}">{title}</a></h2>
        <p>{escape(article['description'])}</p>
        <a class="blog-card-readmore" href="{path}">Читать статью</a>
    </div>
</article>"""


def render_feed(articles, latest):
    feed = ElementTree.Element("rss", {"version": "2.0"})
    ElementTree.register_namespace("atom", "http://www.w3.org/2005/Atom")
    ElementTree.register_namespace("content", "http://purl.org/rss/1.0/modules/content/")
    ElementTree.register_namespace("dc", "http://purl.org/dc/elements/1.1/")
    ElementTree.register_namespace("media", "http://search.yahoo.com/mrss/")
    channel = ElementTree.SubElement(feed, "channel")
    for key, text in {
        "title": "Блог МИРУМ",
        "link": SITE + "/blog.html",
        "description": "Практические материалы об аренде ковров, материалах, чистке и обслуживании объектов.",
        "language": "ru",
        "lastBuildDate": format_datetime(latest),
    }.items():
        ElementTree.SubElement(channel, key).text = text
    ElementTree.SubElement(
        channel, "{http://www.w3.org/2005/Atom}link",
        {"href": SITE + "/rss.xml", "rel": "self", "type": "application/rss+xml"},
    )

    def add_item(slug, title, description, category, published):
        item = ElementTree.SubElement(channel, "item")
        url = SITE + article_path(slug)
        for key, value in {
            "title": title,
            "link": url,
            "guid": url,
            "description": description,
            "category": category,
            "pubDate": format_datetime(published),
            "{http://purl.org/dc/elements/1.1/}creator": "ООО «МИРУМ»",
        }.items():
            ElementTree.SubElement(item, key).text = value
        return item

    for article in reversed(articles):
        slug = article["slug"]
        item = add_item(slug, article["title"], article["description"],
                        CATEGORIES[article["category"]], publish_time(article))
        image = SITE + cover_path(article)
        ElementTree.SubElement(item, "{http://search.yahoo.com/mrss/}content",
                               {"url": image, "medium": "image", "type": "image/webp"})
        html_body = f'<p><img src="{image}" alt="{escape(article["imageAlt"])}"></p>\n' + article_text(article)
        if article["sources"]:
            html_body += f"\n<h2>Источники</h2>\n<ul>{source_list(article)}</ul>"
        html_body += f'\n<p><a href="{SITE}{article_path(slug)}">Читать на сайте МИРУМ</a></p>'
        ElementTree.SubElement(item, "{http://purl.org/rss/1.0/modules/content/}encoded").text = html_body
    for slug, (title, description, category) in BASELINE.items():
        add_item(slug, title, description, category, BASELINE_DATE)
    ElementTree.indent(feed, "  ")
    return ElementTree.tostring(feed, encoding="utf-8", xml_declaration=True) + b"\n"


def text_output(path, source):
    content = source.encode("utf-8")
    if path.exists() and b"\r\n" in path.read_bytes():
        content = content.replace(b"\n", b"\r\n")
    return content


def replace_section(text, key, content):
    start = f"<!-- {key}:start -->"
    end = f"<!-- {key}:end -->"
    if text.count(start) != 1 or text.count(end) != 1:
        raise ValueError(f"Нет уникальных маркеров секции {key}")
    return re.sub(re.escape(start) + r".*?" + re.escape(end),
                  lambda _: f"{start}\n{content}\n{end}", text, flags=re.DOTALL)


def outputs(root, due):
    result = {}
    latest = publish_time(due[-1]) if due else BASELINE_DATE
    sitemap = root / "sitemap-pages.xml"
    blog = root / "blog.html"
    year_date = latest.date().isoformat()
    extra_urls = "\n".join(
        f"  <url><loc>{SITE}{article_path(a['slug'])}</loc><lastmod>{a['date']}</lastmod></url>"
        for a in due
    )
    previous_xml = sitemap.read_text(encoding="utf-8")
    previous_urls = set(re.findall(
        rf"<loc>{re.escape(SITE)}/articles/([a-z0-9-]+)\.html</loc>", previous_xml
    ))
    removed = previous_urls - set(BASELINE) - {article["slug"] for article in due}
    if removed:
        raise ValueError(f"В календаре утрачены опубликованные статьи: {', '.join(sorted(removed))}")
    xml = replace_section(previous_xml, "editorial-sitemap", extra_urls)
    xml = re.sub(r"(blog\.html</loc><lastmod>)\d{4}-\d{2}-\d{2}",
                 lambda match: match[1] + year_date, xml)
    ElementTree.fromstring(xml)
    result[sitemap] = text_output(sitemap, xml)
    html = blog.read_text(encoding="utf-8")
    extra_categories = "\n".join(
        f'<button type="button" class="blog-category-btn" data-category="{key}" aria-pressed="false">{label}</button>'
        for key, label in CATEGORIES.items() if key != "kovry" and any(a["category"] == key for a in due)
    )
    html = replace_section(html, "editorial-categories", extra_categories)
    html = replace_section(html, "editorial-cards", "\n".join(render_card(a) for a in reversed(due)))
    html = re.sub(r'("dateModified": ")\d{4}-\d{2}-\d{2}', lambda match: match[1] + year_date, html)
    result[blog] = text_output(blog, html)
    feed = root / "rss.xml"
    result[feed] = text_output(feed, render_feed(due, latest).decode("utf-8"))
    for article in due:
        path = root / article_path(article["slug"]).lstrip("/")
        if not (root / cover_path(article).lstrip("/")).is_file():
            raise ValueError(f"Отсутствует иллюстрация {cover_path(article)}")
        result[path] = text_output(path, render_article(article))
    return result


def publish(root, queue, now, check):
    due = [article for article in queue if publish_time(article) <= now]
    expected = outputs(root, due)
    changed = [path for path, body in expected.items() if not path.exists() or path.read_bytes() != body]
    if not check:
        for path in changed:
            path.write_bytes(expected[path])
    print(f"Статей к сроку: {len(due)} из {len(queue)}. Файлов с изменениями: {len(changed)}.")
    for path in changed:
        print(path.relative_to(root).as_posix())


def main():
    parser = argparse.ArgumentParser(description="Собрать статьи, блог, Sitemap и RSS к текущему времени.")
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--now", help="Дата-время ISO 8601 со смещением; только для тестов.")
    parser.add_argument("--check", action="store_true", help="Проверить ожидаемые изменения без записи.")
    args = parser.parse_args()
    now = datetime.fromisoformat(args.now) if args.now else datetime.now(MOSCOW)
    if now.tzinfo is None:
        parser.error("--now требует часового пояса, например +03:00")
    queue = read_queue(args.root / "content" / "editorial.json")
    publish(args.root, queue, now, args.check)


if __name__ == "__main__":
    main()
