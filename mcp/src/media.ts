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

/**
 * Video models, the same way: they live in a third catalog
 * (promptspend.com/video/) priced per second of output, which this server
 * never reads either.
 */
export const VIDEO_URL = 'https://promptspend.com/video/';

/** Names of video-generation model families, matched as whole words. */
const VIDEO_MODEL_NAME =
  /(^|[\s\-_.])(veo|sora|seedance|grok[\s\-_]?imagine[\s\-_]?video|wan[\s\-_.\d]*[\s\-_](video|t2v|i2v)|happy[\s\-_]?wan|happy[\s\-_]?horse|muse[\s\-_]video|gemini[\s\-_]omni|flux[\s\-_.\d]*[\s\-_]video|gen[\s\-_]?4(\.5)?|gen4[\s\-_]turbo|kling|hailuo)(?=$|[\s\-_.\d])/i;

export function looksLikeVideoModel(query: unknown): boolean {
  return typeof query === 'string' && VIDEO_MODEL_NAME.test(query.trim());
}

export function videoSectionPointer(query: string) {
  return {
    error: `"${query}" is a video-generation model. These tools price text models per million tokens only.`,
    section: 'video' as const,
    see: VIDEO_URL,
    hint: "Video models are priced per second of output (by resolution, with or without sound) on PromptSpend's separate Video section.",
  };
}
