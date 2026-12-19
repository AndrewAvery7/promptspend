/**
 * The MCP tools price text models in USD per million tokens, and only those.
 *
 * Image models live in a separate catalog (promptspend.com/images/) priced per
 * image, and this server never reads it, so it cannot quote an image price in
 * a token answer by mistake. When someone asks for an image model by name the
 * tools say so and point there, instead of answering "no such model" or,
 * worse, fuzzy-matching the name to an unrelated text model.
 */
export const IMAGES_URL = 'https://promptspend.com/images/';

/** Names of image-generation model families, matched as whole words. */
const IMAGE_MODEL_NAME =
  /(^|[\s\-_.])(gpt[\s\-_]?image|dall[\s\-_]?e|imagen|nano[\s\-_]?banana|seedream|seededit|grok[\s\-_]?imagine|qwen[\s\-_]?image|wan[\s\-_.\d]*[\s\-_]image|mai[\s\-_]?image|flux|flash[\s\-_]image|pro[\s\-_]image|muse[\s\-_]image)(?=$|[\s\-_.\d])/i;

export function looksLikeImageModel(query: unknown): boolean {
  return typeof query === 'string' && IMAGE_MODEL_NAME.test(query.trim());
}

export function imageSectionPointer(query: string) {
  return {
    error: `"${query}" is an image-generation model. These tools price text models per million tokens only.`,
    section: 'images' as const,
    see: IMAGES_URL,
    hint: "Image models are priced per image (by size and quality) on PromptSpend's separate Images section.",
  };
}
