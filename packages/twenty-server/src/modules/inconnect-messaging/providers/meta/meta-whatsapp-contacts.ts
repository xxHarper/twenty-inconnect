import { isUtf8 } from 'node:buffer';

import { z } from 'zod';

const contact = z.object({
  name: z.object({ formatted_name: z.string().trim().min(1).max(160) }),
  phones: z
    .array(z.object({ phone: z.string().max(40) }))
    .max(10)
    .default([]),
  emails: z
    .array(z.object({ email: z.string().max(254) }))
    .max(10)
    .default([]),
});

export const formatMetaContacts = (value: unknown): string | null => {
  const parsed = z.array(contact).min(1).max(10).safeParse(value);

  return parsed.success
    ? parsed.data
        .map(({ name, phones, emails }) =>
          [
            name.formatted_name,
            ...phones.map(({ phone }) => phone),
            ...emails.map(({ email }) => email),
          ].join('\n'),
        )
        .join('\n\n')
        .slice(0, 4096)
    : null;
};

// Keep the supported UTF-8 vCard subset explicit. Encoded names and embedded
// binary fields must never become part of the Meta contact payload.
export const readMetaVCard = (content: Buffer) => {
  if (content.length > 64 * 1024 || !isUtf8(content)) return null;

  const card = content
    .toString('utf8')
    .replace(/\r\n/g, '\n')
    .replace(/\n[ \t]/g, '')
    .trim();
  const lines = card.split('\n');
  if (
    lines.shift()?.toUpperCase() !== 'BEGIN:VCARD' ||
    lines.pop()?.toUpperCase() !== 'END:VCARD' ||
    !lines.some((line) => /^VERSION:[234]\.0$/i.test(line)) ||
    lines.some((line) => /^(BEGIN|END):/i.test(line))
  )
    return null;

  const name = lines
    .find((line) => /^FN:/i.test(line))
    ?.slice(3)
    .trim();
  if (!name || name.length > 160 || /[\\\r\n]/.test(name)) return null;
  const phones = lines
    .flatMap((line) => {
      const match = /^TEL(?:;[^:]*)?:(?:tel:)?([+0-9() .-]{3,40})$/i.exec(line);
      return match ? [{ phone: match[1] }] : [];
    })
    .slice(0, 10);

  return [
    {
      name: { formatted_name: name, first_name: name },
      phones,
    },
  ];
};
