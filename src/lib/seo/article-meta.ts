/**
 * The optional front-matter fields of an article, checked.
 *
 *   image: /writing/<slug>/cover.png
 *   imageAlt: What the picture shows, in words
 *   updated: YYYY-MM-DD   (only when the article was revised after publication)
 *   category: report | cost-guide | pricing | how-to   (required)
 *
 * `category` is the colored label on the Articles page (Monthly price report,
 * Cost guide, How pricing works, How-to). Every article must name one, so the
 * list never shows a row without its label.
 *
 * `image` becomes the page's share picture and the Article `image` Google asks
 * for. Articles published from {@link COVER_REQUIRED_FROM} on must name one, so
 * a new article can never go out with the generic site card by accident.
 */
import { ARTICLE_CATEGORY_LABELS, type ArticleCategory, type ArticleImage } from './render';

/** The first article published under the cover rule. Older ones fall back to the site card. */
export const COVER_REQUIRED_FROM = '2026-12-14';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface ArticleMeta {
  image?: ArticleImage;
  updatedDate?: string;
  category: ArticleCategory;
}

function isCategory(value: string): value is ArticleCategory {
  return Object.prototype.hasOwnProperty.call(ARTICLE_CATEGORY_LABELS, value);
}

/**
 * @param meta the parsed front matter
 * @param file the file name, for error messages
 * @param sizeOf reads a picture's pixel size from its site path, or `null` when
 *   the file does not exist or is not a PNG or JPEG
 */
export function articleMeta(
  meta: Readonly<Record<string, string>>,
  file: string,
  sizeOf: (sitePath: string) => { width: number; height: number } | null,
): ArticleMeta {
  const published = meta.published ?? '';
  if (!ISO_DATE.test(published)) throw new Error(`${file}: "published" must be YYYY-MM-DD`);
  const category = meta.category ?? '';
  if (!isCategory(category)) {
    throw new Error(
      `${file}: "category" must be one of ${Object.keys(ARTICLE_CATEGORY_LABELS).join(', ')}, got "${category}"`,
    );
  }
  const out: ArticleMeta = { category };

  if (meta.updated !== undefined) {
    if (!ISO_DATE.test(meta.updated)) throw new Error(`${file}: "updated" must be YYYY-MM-DD`);
    if (meta.updated < published) throw new Error(`${file}: "updated" is before "published"`);
    out.updatedDate = meta.updated;
  }

  if (meta.image) {
    if (!meta.image.startsWith('/writing/')) {
      throw new Error(`${file}: "image" must be a site path under /writing/, got ${meta.image}`);
    }
    if (!meta.imageAlt) throw new Error(`${file}: "image" needs an "imageAlt" describing it`);
    const size = sizeOf(meta.image);
    if (!size)
      throw new Error(`${file}: "image" ${meta.image} is missing from public/ or is not a PNG or JPEG`);
    out.image = { url: meta.image, width: size.width, height: size.height, alt: meta.imageAlt };
  } else if (published >= COVER_REQUIRED_FROM) {
    throw new Error(
      `${file}: articles published from ${COVER_REQUIRED_FROM} on need a cover: add "image:" and "imageAlt:" to the front matter`,
    );
  }
  return out;
}

/** Pixel size of a PNG or JPEG from its bytes, or `null` for anything else. */
export function imageSize(bytes: Uint8Array): { width: number; height: number } | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // PNG: 8-byte signature, then the IHDR chunk with width and height.
  if (
    bytes.length >= 24 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }
  // JPEG: walk the segments to the first start-of-frame marker.
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) return null;
      const marker = bytes[offset + 1]!;
      const length = view.getUint16(offset + 2);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { width: view.getUint16(offset + 7), height: view.getUint16(offset + 5) };
      }
      offset += 2 + length;
    }
  }
  return null;
}
