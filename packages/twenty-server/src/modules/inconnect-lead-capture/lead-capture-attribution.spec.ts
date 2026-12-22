import { FieldMetadataType } from 'twenty-shared/types';
import { leadCaptureFormConfiguration } from './lead-capture-input';
import {
  mapLeadCaptureAnswers,
  isLeadCaptureAttributionAvailable,
} from './lead-capture-mapping';
import {
  attributionConflicts,
  leadCaptureMappingMetadata,
  leadCaptureSourceTime,
  parseLeadCaptureNotifications,
} from './lead-capture-meta';

describe('Lead Capture original advertising attribution', () => {
  it('retains lossless, submission-level identifiers without equating ad group and ad set', () => {
    const notices = parseLeadCaptureNotifications(
      Buffer.from(`{
      "object":"page","entry":[{"id":777,"changes":[
        {"field":"leadgen","value":{"page_id":777,"form_id":888,"leadgen_id":9991,"created_time":1760000000,"ad_id":999111222333444555,"adgroup_id":123}},
        {"field":"leadgen","value":{"page_id":777,"form_id":888,"leadgen_id":9992,"created_time":1760000000,"ad_id":999111222333444555,"adgroup_id":123}}
      ]}]
    }`),
    );
    expect(notices.map(({ leadgenId }) => leadgenId)).toEqual(['9991', '9992']);
    expect(notices[0].attribution).toMatchObject({
      adId: '999111222333444555',
      adGroupId: '123',
    });
    expect(notices[1].attribution).toEqual(notices[0].attribution);
    expect(notices[0].attribution?.adSetId).toBeUndefined();
  });

  it('flags conflicting ad IDs while allowing missing fields in Graph', () => {
    const graph = {
      adId: '33',
      adName: null,
      adSetId: null,
      adSetName: null,
      campaignId: '55',
      campaignName: null,
      platform: null,
      organic: null,
    };
    expect(attributionConflicts({ adId: '33', adSetId: '44' }, graph)).toBe(
      false,
    );
    expect(attributionConflicts({ adId: '33', campaignId: '56' }, graph)).toBe(
      true,
    );
  });
});

describe('Lead Capture metadata values and mapping sources', () => {
  const id = (index: number) => `00000000-0000-4000-8000-00000000000${index}`;
  const destinations = new Map([
    [
      id(1),
      {
        id: id(1),
        name: 'leadId',
        label: 'Lead ID',
        type: FieldMetadataType.TEXT,
        options: null,
      },
    ],
    [
      id(2),
      {
        id: id(2),
        name: 'giro',
        label: 'Giro',
        type: FieldMetadataType.TEXT,
        options: null,
      },
    ],
    [
      id(3),
      {
        id: id(3),
        name: 'organic',
        label: 'Organic',
        type: FieldMetadataType.BOOLEAN,
        options: null,
      },
    ],
    [
      id(4),
      {
        id: id(4),
        name: 'time',
        label: 'Created',
        type: FieldMetadataType.DATE_TIME,
        options: null,
      },
    ],
    [
      id(5),
      {
        id: id(5),
        name: 'campaign',
        label: 'Campaign',
        type: FieldMetadataType.TEXT,
        options: null,
      },
    ],
    [
      id(6),
      {
        id: id(6),
        name: 'source',
        label: 'Source',
        type: FieldMetadataType.TEXT,
        options: null,
      },
    ],
  ]);
  const config = {
    identityQuestion: 'phone_number',
    unit: 'NORMAL',
    assignee: { kind: 'FIXED', memberId: id(9) },
    mappings: [
      { fieldId: id(1), meta: 'leadId' },
      { fieldId: id(2), question: '¿cuál_es_tu_giro?' },
      { fieldId: id(3), meta: 'organic' },
      { fieldId: id(4), meta: 'createdTime' },
      { fieldId: id(5), meta: 'campaignId' },
      { fieldId: id(6), fixed: 'Meta' },
    ],
  };
  const answers = [
    { name: 'phone_number', values: ['+525599980302'] },
    { name: '¿cuál_es_tu_giro?', values: ['Prueba'] },
  ];
  it('maps all three sources and retains exact IDs, false and date-time', () => {
    const metadata = leadCaptureMappingMetadata(
      '999111222333444555',
      {
        pageId: '11',
        formId: '22',
        pageName: 'Page',
        formName: 'Form',
        campaignId: '987654321098765432',
      },
      {
        campaignId: null,
        organic: false,
        platform: 'facebook',
        submittedAt: '2026-12-18T20:40:55+0000',
      },
    );
    expect(metadata).toMatchObject({
      leadId: '999111222333444555',
      campaignId: '987654321098765432',
      pageId: '11',
      formId: '22',
      organic: false,
    });
    expect(
      mapLeadCaptureAnswers(
        leadCaptureFormConfiguration.parse(config),
        answers,
        destinations,
        metadata,
      ),
    ).toEqual({
      phone: '+525599980302',
      payload: {
        leadId: '999111222333444555',
        giro: 'Prueba',
        organic: false,
        time: '2026-12-18T20:40:55.000Z',
        campaign: '987654321098765432',
        source: 'Meta',
      },
    });
  });
  it('omits unavailable advertising metadata for organic leads and rejects mixed sources', () => {
    const metadata = leadCaptureMappingMetadata(
      '123',
      { formId: '22' },
      {
        campaignId: null,
        campaignName: '',
        platform: '  ',
        organic: true,
        submittedAt: '2026-12-18T20:40:55+0000',
      },
    );
    const mapped = mapLeadCaptureAnswers(
      leadCaptureFormConfiguration.parse(config),
      answers,
      destinations,
      metadata,
    );
    expect(mapped.payload).not.toHaveProperty('campaign');
    expect(metadata).not.toHaveProperty('campaignName');
    expect(metadata).not.toHaveProperty('platform');
    expect(mapped.payload.organic).toBe(true);
    expect(
      leadCaptureFormConfiguration.safeParse({
        ...config,
        mappings: [{ fieldId: id(1), meta: 'leadId', fixed: '123' }],
      }).success,
    ).toBe(false);
    expect(
      leadCaptureFormConfiguration.safeParse({
        ...config,
        mappings: [{ fieldId: id(1), meta: 'leadId', fallback: '123' }],
      }).success,
    ).toBe(false);
    expect(() =>
      mapLeadCaptureAnswers(
        leadCaptureFormConfiguration.parse({
          ...config,
          mappings: [{ fieldId: id(3), meta: 'campaignId' }],
        }),
        answers,
        destinations,
        metadata,
      ),
    ).toThrow('INVALID_META_MAPPING_DESTINATION');
  });
});
describe('intake source chronology and coherent attribution', () => {
  it('preserves authenticated source precision and falls back to the admitted timestamp', () => {
    expect(
      leadCaptureSourceTime(
        { submittedAt: '2026-12-21T01:02:03.123456Z' },
        '2026-12-21T02:00:00Z',
      ),
    ).toBe('2026-12-21T01:02:03.123456Z');
    expect(
      leadCaptureSourceTime({ submittedAt: null }, '2026-12-21T02:00:00Z'),
    ).toBe('2026-12-21T02:00:00Z');
    expect(leadCaptureSourceTime({ submittedAt: 'bad' })).toBeNull();
  });
  it('distinguishes organic attribution from a failed or incomplete paid chain', () => {
    expect(
      isLeadCaptureAttributionAvailable(
        { organic: true },
        'GRAPH_RETURNED',
        'Meta',
      ),
    ).toBe(true);
    expect(
      isLeadCaptureAttributionAvailable(
        { campaignId: '1', adSetId: '2', adId: '3' },
        'GRAPH_RETURNED',
        'Meta',
      ),
    ).toBe(true);
    expect(
      isLeadCaptureAttributionAvailable(
        { campaignId: '1' },
        'GRAPH_RETURNED',
        'Meta',
      ),
    ).toBe(false);
    expect(
      isLeadCaptureAttributionAvailable(
        { organic: true },
        'AD_FIELDS_UNAVAILABLE',
        'Meta',
      ),
    ).toBe(false);
  });
});
