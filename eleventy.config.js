import { execFileSync } from "node:child_process";
import { load as parseYaml } from "js-yaml";
import markdownIt from "markdown-it";
import { structuredData } from "./lib/structured-data.js";

const md = markdownIt({ html: true });

// Accepts a Date (note front matter) or a "YYYY-MM" string (updates.yaml).
const toIso = (value) =>
  value instanceof Date ? value.toISOString().slice(0, 10) : String(value);

// Date a page's content last changed, for the sitemap. Notes use their own date
// (or `updated`, if set). Other pages use the last commit that touched the page
// or the files listed in its `sources`.
function lastChanged({ inputPath, date, data }) {
  if (data.section === "notes" && data.ogType === "article") return toIso(data.updated ?? date);
  try {
    const files = [inputPath, ...(data.sources ?? [])];
    return execFileSync("git", ["log", "-1", "--format=%cs", "--", ...files], { encoding: "utf8" }).trim();
  } catch {
    return ""; // not a git checkout: leave the date out
  }
}

export default function (eleventyConfig) {
  // Lets files in src/_data be written as YAML.
  eleventyConfig.addDataExtension("yaml", (contents) => parseYaml(contents));
  eleventyConfig.addGlobalData("year", () => new Date().getFullYear());

  // Static files. Anything in a note's folder that isn't the text itself
  // (images, PDFs, ...) is published next to the note's page.
  eleventyConfig.addPassthroughCopy({ "src/assets": "assets" });
  eleventyConfig.addPassthroughCopy(
    { "src/notes": "article" },
    { filter: ["**/*", "!**/*.md", "!**/*.11tydata.js"] },
  );

  // All notes, newest first.
  eleventyConfig.addCollection("notes", (api) =>
    api.getFilteredByGlob("src/notes/**/*.md").sort((a, b) => b.date - a.date),
  );

  eleventyConfig.addNunjucksShortcode("structuredData", function () {
    return structuredData(this.ctx);
  });

  eleventyConfig.addFilter("lastChanged", lastChanged);
  eleventyConfig.addFilter("isoDate", toIso);
  eleventyConfig.addFilter("yearMonth", (value) => toIso(value).slice(0, 7).replace("-", "."));
  eleventyConfig.addFilter("twoDigits", (n) => String(n).padStart(2, "0"));
  eleventyConfig.addFilter("limit", (list, n) => list.slice(0, n));
  eleventyConfig.addFilter("inlineMarkdown", (text) =>
    md.renderInline(text).replaceAll("<a ", '<a class="row__link" '),
  );
}

export const config = {
  dir: { input: "src", output: "_site" },
  markdownTemplateEngine: false, // so {{ }} and {% %} in code samples stay literal
};
