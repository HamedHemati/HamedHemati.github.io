// schema.org data (JSON-LD) for search engines, built from the same content as
// the visible pages.
const isoDate = (date) => date.toISOString().slice(0, 10);

function describePage({ site, page, title, description, ogType, updated, publications }) {
  const url = site.url + page.url;
  const personId = `${site.url}/#person`;

  if (page.url === "/") {
    return {
      "@type": "ProfilePage",
      url,
      name: site.name,
      description: site.description,
      inLanguage: "en",
      mainEntity: {
        "@type": "Person",
        "@id": personId,
        name: site.name,
        url,
        jobTitle: site.person.jobTitle,
        affiliation: { "@type": "Organization", name: site.person.affiliation },
        knowsAbout: site.person.topics,
        sameAs: site.footerLinks.map((link) => link.url),
      },
    };
  }

  const author = { "@type": "Person", "@id": personId, name: site.name, url: `${site.url}/` };

  if (ogType === "article") {
    return {
      "@type": "Article",
      headline: title,
      description,
      url,
      mainEntityOfPage: url,
      inLanguage: "en",
      datePublished: isoDate(page.date),
      dateModified: isoDate(updated ?? page.date),
      author,
    };
  }

  const collection = { "@type": "CollectionPage", name: title, description, url, inLanguage: "en", author };
  if (page.url === "/publications/") {
    collection.mainEntity = {
      "@type": "ItemList",
      numberOfItems: publications.length,
      itemListElement: publications.map((paper, i) => ({
        "@type": "ListItem",
        position: i + 1,
        item: {
          "@type": "ScholarlyArticle",
          name: paper.title,
          url: paper.url,
          datePublished: String(paper.year),
          author: paper.authors.map((name) => (name === site.name ? author : { "@type": "Person", name })),
          ...(paper.venue !== "Preprint" && { isPartOf: { "@type": "CreativeWork", name: paper.venue } }),
        },
      })),
    };
  }
  return collection;
}

export function structuredData(data) {
  const json = JSON.stringify({ "@context": "https://schema.org", ...describePage(data) });
  return `<script type="application/ld+json">${json.replaceAll("<", "\\u003c")}</script>`;
}
