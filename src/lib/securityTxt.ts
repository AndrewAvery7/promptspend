/**
 * `/.well-known/security.txt` (RFC 9116): how to report a vulnerability.
 *
 * One text for both domains, so they cannot give different contacts. The .com
 * site publishes it from the build and promptspend.dev from the API Worker.
 *
 * `EXPIRES` is required and must be within a year. The scheduled service check
 * opens an issue thirty days before it, which is the reminder to read
 * SECURITY.md again, confirm the address still works, and move the date.
 */
export const EXPIRES = '2027-12-15T00:00:00.000Z';

export function securityTxt(): string {
  return `# Found a security problem in PromptSpend? Please tell us before telling anyone else.
Contact: mailto:security@promptspend.com
Expires: ${EXPIRES}
Preferred-Languages: en
Canonical: https://promptspend.com/.well-known/security.txt
Canonical: https://promptspend.dev/.well-known/security.txt
Policy: https://github.com/AndrewAvery7/promptspend/blob/main/SECURITY.md
`;
}
