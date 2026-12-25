// Defaults for every note, so a note only needs title, date and description.
export default {
  layout: "layouts/note.njk",
  section: "notes",
  bodyClass: "article-page",
  ogType: "article",
  permalink: ({ page }) => `/article/${page.fileSlug}/`,
};
