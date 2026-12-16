import { z } from 'zod';

import { type InconnectMessagingProviderTemplate } from 'src/modules/inconnect-messaging/providers/messaging-provider';
import {
  MetaGraphClient,
  metaGraphUrl,
  readMetaJson,
} from 'src/modules/inconnect-messaging/providers/meta/meta-graph-client';
import {
  metaId,
  type MetaSenderCredentials,
} from 'src/modules/inconnect-messaging/providers/meta/meta-whatsapp-identity';

const name = z.string().regex(/^[a-z0-9_]{1,512}$/);
const language = z.string().regex(/^[a-z]{2,3}(?:_[A-Z]{2})?$/);
const reference = z.tuple([metaId, name, language]);

const page = z.object({
  data: z.array(
    z.object({
      id: metaId,
      name,
      language,
      status: z.string(),
      category: z.string(),
      parameter_format: z.string().optional(),
      components: z.array(
        z.object({ type: z.string(), text: z.string().optional() }),
      ),
    }),
  ),
  paging: z
    .object({
      next: z.string().optional(),
      cursors: z.object({ after: z.string().max(2048).optional() }).optional(),
    })
    .optional(),
});

const normalizeTemplate = (
  template: z.infer<typeof page>['data'][number],
): InconnectMessagingProviderTemplate[] => {
  const [component] = template.components;
  if (
    template.status !== 'APPROVED' ||
    template.category === 'AUTHENTICATION' ||
    template.components.length !== 1 ||
    component?.type !== 'BODY' ||
    !component.text ||
    (template.parameter_format !== undefined &&
      template.parameter_format !== 'POSITIONAL')
  )
    return [];

  const pattern = /{{([1-9][0-9]*)}}/g;
  const keys = [
    ...new Set([...component.text.matchAll(pattern)].map((match) => match[1])),
  ];
  if (
    /{{|}}/.test(component.text.replace(pattern, '')) ||
    keys.some((key, index) => key !== String(index + 1))
  )
    return [];

  return [
    {
      providerReference: [template.id, template.name, template.language].join(
        ':',
      ),
      displayName: template.name,
      language: template.language,
      availability: 'AVAILABLE',
      content: { kind: 'TEXT', body: component.text },
      variables: keys.map((key) => ({
        key,
        required: true,
        maxLength: 1024,
        allowsNewlines: false,
      })),
    },
  ];
};

export const listMetaTemplates = async (
  graph: MetaGraphClient,
  credentials: MetaSenderCredentials,
): Promise<InconnectMessagingProviderTemplate[]> => {
  const url = metaGraphUrl(
    credentials,
    `${credentials.wabaId}/message_templates`,
  );
  url.searchParams.set(
    'fields',
    'id,name,language,status,category,parameter_format,components',
  );
  url.searchParams.set('limit', '100');
  const cursors = new Set<string>();
  const templates: InconnectMessagingProviderTemplate[] = [];

  for (let index = 0; index < 20; index += 1) {
    const response = await graph.request(url, credentials);
    if (!response.ok) throw new Error('Meta template catalog unavailable');
    const result = page.parse(await readMetaJson(response));
    templates.push(...result.data.flatMap(normalizeTemplate));

    if (!result.paging?.next) return templates;
    const cursor = result.paging.cursors?.after;
    if (!cursor || cursors.has(cursor)) break;
    cursors.add(cursor);
    url.searchParams.set('after', cursor);
  }

  throw new Error('Incomplete Meta template catalog');
};

export const metaTemplatePayload = (
  providerReference: string,
  variables: Record<string, string>,
) => {
  const parsed = reference.safeParse(providerReference.split(':'));
  if (!parsed.success) return null;

  const [, templateName, code] = parsed.data;
  const keys = Object.keys(variables);
  const parameters = keys.map((_, index) => ({
    type: 'text',
    text: variables[String(index + 1)],
  }));

  if (
    parameters.some(
      ({ text }) => !text || text.length > 1024 || /[\r\n\t]/.test(text),
    )
  )
    return null;

  return {
    name: templateName,
    language: { code },
    ...(parameters.length === 0
      ? {}
      : { components: [{ type: 'body', parameters }] }),
  };
};
