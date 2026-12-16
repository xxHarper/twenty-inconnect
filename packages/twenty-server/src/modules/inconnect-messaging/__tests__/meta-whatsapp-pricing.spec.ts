import {
  classifyMetaWhatsappPricing,
  metaDeliveryStatusKey,
  metaPricingReceiptKey,
  normalizeMetaWhatsappPricing,
  summarizeMetaWhatsappPricing,
} from 'src/modules/inconnect-messaging/providers/meta/meta-whatsapp-pricing';

const regular = { pricing_model: 'PMP', category: 'utility', type: 'regular' };
const free = { ...regular, type: 'free_entry_point', billable: false };

describe('Meta WhatsApp pricing', () => {
  it.each([
    'marketing',
    'utility',
    'authentication',
    'service',
    'authentication-international',
  ])('interprets documented types for %s even without billable', (category) => {
    expect(classifyMetaWhatsappPricing({ ...regular, category })).toBe(
      'BILLABLE',
    );
    expect(classifyMetaWhatsappPricing({ ...free, category })).toBe('FREE');
  });

  it.each(['free_tier', 'paid_exempt'])(
    'preserves documented service subtype %s',
    (subtype) => {
      const pricing = normalizeMetaWhatsappPricing({
        pricing_model: 'PMP',
        category: 'service',
        type: 'free_customer_service',
        subtype,
      });
      expect(pricing).toHaveProperty('subtype', subtype);
      expect(summarizeMetaWhatsappPricing(pricing ? [pricing] : [])).toBe(
        'FREE',
      );
    },
  );

  it('preserves absent, false, unknown, malformed and contradictory independently', () => {
    expect(normalizeMetaWhatsappPricing(undefined)).toBeUndefined();
    expect(normalizeMetaWhatsappPricing(null)).toEqual({ malformed: true });
    expect(
      normalizeMetaWhatsappPricing({
        billable: 'false',
        category: 'future_category',
        type: [],
      }),
    ).toEqual({
      billable: null,
      category: 'future_category',
      type: null,
    });
    expect(summarizeMetaWhatsappPricing([])).toBe('NO_EVIDENCE');
    expect(classifyMetaWhatsappPricing({})).toBe('UNKNOWN');
    expect(classifyMetaWhatsappPricing({ billable: false })).toBe('UNKNOWN');
    expect(
      classifyMetaWhatsappPricing({ ...regular, type: 'future_type' }),
    ).toBe('UNKNOWN');
    expect(
      classifyMetaWhatsappPricing({ ...regular, category: 'future_category' }),
    ).toBe('UNKNOWN');
    expect(
      classifyMetaWhatsappPricing({
        ...regular,
        pricing_model: 'CBP',
        billable: true,
      }),
    ).toBe('UNKNOWN');
    expect(
      classifyMetaWhatsappPricing({ ...regular, pricing_model: 'next_model' }),
    ).toBe('UNKNOWN');
    expect(classifyMetaWhatsappPricing({ ...free, billable: true })).toBe(
      'CONTRADICTORY',
    );
    expect(
      classifyMetaWhatsappPricing({
        ...regular,
        category: 'service',
        subtype: 'paid_exempt',
      }),
    ).toBe('CONTRADICTORY');
  });

  it('summarizes observations per message independently of arrival or repetition', () => {
    expect(summarizeMetaWhatsappPricing([free, free])).toBe('FREE');
    expect(
      summarizeMetaWhatsappPricing([regular, { ...regular, billable: true }]),
    ).toBe('BILLABLE');
    expect(summarizeMetaWhatsappPricing([regular, {}])).toBe('UNKNOWN');
    expect(summarizeMetaWhatsappPricing([regular, free])).toBe('CONTRADICTORY');
    expect(summarizeMetaWhatsappPricing([free, regular])).toBe('CONTRADICTORY');
    expect(
      summarizeMetaWhatsappPricing([
        regular,
        { ...regular, category: 'service' },
      ]),
    ).toBe('CONTRADICTORY');
  });

  it('preserves the delivery key and hashes pricing deterministically after JSONB reordering', () => {
    const key = 'wamid.pricing:delivered:1797264000';
    const receiptKey = metaPricingReceiptKey(key, free);

    expect(metaDeliveryStatusKey(receiptKey)).toBe(key);
    expect(
      metaPricingReceiptKey(key, {
        billable: false,
        type: 'free_entry_point',
        category: 'utility',
        pricing_model: 'PMP',
      }),
    ).toBe(receiptKey);
    expect(metaPricingReceiptKey(key, { ...free, billable: null })).not.toBe(
      receiptKey,
    );
    expect(
      metaPricingReceiptKey(key, { ...free, billable: undefined }),
    ).not.toBe(receiptKey);
  });
});
