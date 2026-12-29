/** One price-file validator, as a released app carries it. */
type Validate = (value: unknown) => string[];

export interface ReleasedValidators {
  pricing: Validate;
  images: Validate;
  video: Validate;
}

/** What a released app would refuse in the files about to be published. */
export function releasedAppProblems(
  released: ReleasedValidators,
  files: Record<keyof ReleasedValidators, unknown>,
): string[] {
  return (Object.keys(released) as (keyof ReleasedValidators)[]).flatMap((name) =>
    released[name](files[name]).map((problem) => `${name}.json: ${problem}`),
  );
}
