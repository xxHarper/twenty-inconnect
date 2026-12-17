import {
  MESSAGING_COST_OUTBOX_EVENT,
  MESSAGING_COST_OUTBOX_TABLE,
  MESSAGING_ESTIMATE_TABLE,
  MESSAGING_FINANCIAL_EVIDENCE_TABLE,
} from 'src/modules/inconnect-messaging/accounting/messaging-accounting-tables';
import {
  META_INBOUND_COST_CONVERSATION_JOIN,
  META_INBOUND_COST_RECEIPT_JOIN,
} from 'src/modules/inconnect-messaging/accounting/meta-inbound-cost-evidence';
import { META_PRICING_RECEIPT_JOIN } from 'src/modules/inconnect-messaging/services/inconnect-messaging-pricing-query.service';

export const messagingAccountingProjection = (authorizedQuery: string) => `
  WITH visible AS MATERIALIZED (${authorizedQuery}),
  scoped_evidence AS (
    SELECT evidence.* FROM visible
    JOIN ${MESSAGING_FINANCIAL_EVIDENCE_TABLE} evidence
      ON evidence."messageId"=visible.id AND evidence."workspaceId"=visible."workspaceId"
      AND evidence."providerConnectionId"=visible."providerConnectionId"
    WHERE NOT EXISTS (SELECT 1 FROM ${MESSAGING_FINANCIAL_EVIDENCE_TABLE} next WHERE next."supersedesId"=evidence.id)
  ), scoped_receipts AS (
    SELECT message.id, jsonb_agg(receipt.id ORDER BY receipt.id) AS ids,
      CASE WHEN count(DISTINCT receipt."normalizedMetadata"->'pricing'->>'category')=1
        THEN min(receipt."normalizedMetadata"->'pricing'->>'category') END AS category,
      jsonb_agg(DISTINCT receipt."normalizedMetadata"->'pricing' ORDER BY receipt."normalizedMetadata"->'pricing') AS pricing
    FROM visible message
    JOIN core."inconnectMessagingProviderStatusEvent" event
      ON event."messageId"=message.id AND event."workspaceId"=message."workspaceId"
    JOIN core."inconnectMessagingWebhookReceipt" receipt ON ${META_PRICING_RECEIPT_JOIN}
    WHERE message.transport='META' AND message.direction='OUTBOUND' GROUP BY message.id
  ), inbound_receipts AS (
    SELECT message.id, jsonb_agg(receipt.id ORDER BY receipt.id) AS ids
    FROM visible
    JOIN core."inconnectMessagingMessage" message
      ON message.id=visible.id AND message."workspaceId"=visible."workspaceId"
      AND message."providerConnectionId"=visible."providerConnectionId"
    JOIN core."inconnectMessagingConversation" conversation ON ${META_INBOUND_COST_CONVERSATION_JOIN}
    JOIN core."inconnectMessagingWebhookReceipt" receipt ON ${META_INBOUND_COST_RECEIPT_JOIN}
    WHERE visible.transport='META' AND message.direction='INBOUND'
    GROUP BY message.id HAVING count(*)=1
  ), qualifications AS (
    SELECT "messageId", component, jsonb_agg(id ORDER BY id) AS ids,
      CASE WHEN count(DISTINCT payload->'scope'->>'category')=1
        THEN min(payload->'scope'->>'category') END AS category
    FROM scoped_evidence WHERE kind='QUALIFICATION' GROUP BY "messageId",component
  ), expected AS (
    SELECT visible.id, visible."workspaceId", visible."providerConnectionId", component.name AS component,
      COALESCE(scoped_receipts.ids,inbound_receipts.ids,'[]'::jsonb) AS receipt_ids,
      CASE WHEN inbound_receipts.ids IS NOT NULL THEN NULL
        WHEN scoped_receipts.ids IS NOT NULL THEN scoped_receipts.category ELSE qualifications.category END AS observed_category,
      COALESCE(qualifications.ids,'[]'::jsonb) AS qualification_ids
    FROM visible LEFT JOIN scoped_receipts ON scoped_receipts.id=visible.id
    LEFT JOIN inbound_receipts ON inbound_receipts.id=visible.id
    CROSS JOIN LATERAL (VALUES ('META','META_DIRECT'),('TWILIO','META_PASSTHROUGH'),('TWILIO','TWILIO_HANDLING')) component(transport,name)
    LEFT JOIN qualifications ON qualifications."messageId"=visible.id AND qualifications.component=component.name
    WHERE component.transport=visible.transport
  ), estimates AS (
    SELECT expected.*, estimate.revision, estimate.classification, estimate.status, estimate.amount, estimate.currency,
      estimate.category, estimate."effectiveAt", estimate."rateId", estimate."previousRevision", estimate."createdAt",
      COALESCE(estimate.basis->'receiptIds'=expected.receipt_ids AND estimate.basis->'qualificationIds'=expected.qualification_ids, false) AS fresh
    FROM expected LEFT JOIN LATERAL (
      SELECT * FROM ${MESSAGING_ESTIMATE_TABLE} entry WHERE entry."workspaceId"=expected."workspaceId"
       AND entry."messageId"=expected.id AND entry."providerConnectionId"=expected."providerConnectionId"
       AND entry.component=expected.component ORDER BY entry.revision DESC LIMIT 1
    ) estimate ON TRUE
  ), claims AS (
    SELECT "messageId", component, min(currency) AS currency, min(amount) AS amount,
      count(DISTINCT jsonb_build_array(currency, trim_scale(amount))) > 1 AS conflicting,
      bool_or(kind='RECONCILED') AS reconciled,
      bool_and(coverage IN ('COMPONENT','TOTAL')) AS certified_coverage
    FROM scoped_evidence WHERE kind IN ('OBSERVED','RECONCILED') GROUP BY "messageId", component
  ), representations AS (
    SELECT claim.*, CASE WHEN claim.component <> 'TWILIO_COMBINED' THEN claim.conflicting ELSE
      claim.conflicting OR (claim.certified_coverage AND claim.amount IS NOT NULL
        AND EXISTS (SELECT 1 FROM claims other WHERE other."messageId"=claim."messageId"
          AND other.component<>'TWILIO_COMBINED' GROUP BY other."messageId"
          HAVING count(*)=2 AND bool_and(other.certified_coverage AND NOT other.conflicting
            AND other.amount IS NOT NULL AND other.currency=claim.currency) AND sum(other.amount)<>claim.amount)) END AS conflict
    FROM claims claim
    WHERE claim.component='TWILIO_COMBINED' OR NOT EXISTS (SELECT 1 FROM claims combined
      WHERE combined."messageId"=claim."messageId" AND combined.component='TWILIO_COMBINED')
  )`;

export const buildMessagingAccountingReport = (parameters?: {
  category: number;
  timeZone: number;
  requestActor: number;
}) => {
  const day = parameters
    ? `to_char(visible."createdAt" AT TIME ZONE $${parameters.timeZone}::text, 'YYYY-MM-DD')`
    : `to_char(visible."createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD')`;

  return `
  , report_visible AS (
    SELECT visible.* FROM visible
    ${
      parameters
        ? `WHERE $${parameters.category}::text IS NULL OR EXISTS (
      SELECT 1 FROM estimates e WHERE e.id=visible.id
        AND COALESCE(CASE WHEN e.fresh THEN e.category END,e.observed_category)=$${parameters.category}::text
    )`
        : ''
    }
  ), report_estimates AS (
    SELECT estimates.* FROM estimates JOIN report_visible ON report_visible.id=estimates.id
  ), report_representations AS (
    SELECT representations.* FROM representations JOIN report_visible ON report_visible.id=representations."messageId"
  ), component_rollup AS (
    SELECT id,
      bool_and(fresh AND status='FREE') AS free,
      bool_or(fresh AND classification='BILLABLE') AS billable,
      bool_or(component IN ('META_DIRECT','META_PASSTHROUGH') AND fresh AND classification='BILLABLE') AS meta_billable,
      bool_or(receipt_ids<>'[]'::jsonb OR qualification_ids<>'[]'::jsonb) AS has_pricing,
      bool_or(fresh AND status='BILLABLE_UNRATED') AS unrated,
      bool_or(fresh AND (classification='CONTRADICTORY' OR status='CONTRADICTORY')) AS contradictory,
      bool_and(fresh AND amount IS NOT NULL) AS estimated,
      bool_and(fresh AND revision IS NOT NULL) AS evaluated
    FROM report_estimates GROUP BY id
  ), per_message AS (
    SELECT visible.id, ${day} AS day,
      COALESCE(rollup.has_pricing,false) AS has_pricing,
      COALESCE(rollup.estimated,false) AS estimated,
      COALESCE(rollup.evaluated,false) AS evaluated,
      COALESCE(rollup.unrated,false) AS unrated,
      CASE WHEN rollup.has_pricing THEN
        CASE WHEN rollup.contradictory THEN 'CONTRADICTORY'
          WHEN rollup.billable THEN 'BILLABLE' WHEN rollup.free THEN 'FREE' END
        END AS classification,
      COALESCE(rollup.meta_billable AND NOT rollup.contradictory,false) AS meta_billable,
      CASE WHEN NOT rollup.evaluated THEN scoped_receipts.pricing END AS pending_pricing
    FROM report_visible visible
    LEFT JOIN component_rollup rollup ON rollup.id=visible.id
    LEFT JOIN scoped_receipts ON scoped_receipts.id=visible.id
  ), pricing_cohorts AS (
    SELECT day, pending_pricing AS observations, count(*)::text AS messages
    FROM per_message WHERE pending_pricing IS NOT NULL AND classification IS NULL
    GROUP BY day,pending_pricing LIMIT 1001
  ), observed_coverage AS (
    SELECT visible.id, COALESCE(bool_or(representations.conflict),false) AS conflict,
      COALESCE(bool_and(NOT representations.conflict AND representations.certified_coverage AND representations.amount IS NOT NULL)
        AND (count(*) FILTER (WHERE representations.component='TWILIO_COMBINED')=1 OR
         count(representations.component)=CASE visible.transport WHEN 'META' THEN 1 ELSE 2 END),false) AS complete
    FROM report_visible visible LEFT JOIN report_representations representations ON representations."messageId"=visible.id GROUP BY visible.id, visible.transport
  )
  SELECT jsonb_build_object(
    'messageCount',count(*)::text,
    'freeMessageCount',count(*) FILTER(WHERE classification='FREE')::text,
    'billableMessageCount',count(*) FILTER(WHERE classification='BILLABLE')::text,
    'metaBillableMessageCount',count(*) FILTER(WHERE meta_billable)::text,
    'pricingEvidenceMessageCount',count(*) FILTER(WHERE has_pricing)::text,
    'noEvidenceMessageCount',count(*) FILTER(WHERE NOT has_pricing)::text,
    'unratedMessageCount',count(*) FILTER(WHERE unrated)::text,
    'contradictoryMessageCount',count(*) FILTER(WHERE classification='CONTRADICTORY')::text,
    'needsEstimationCount',count(*) FILTER(WHERE NOT evaluated)::text,
    'evaluatedMessageCount',count(*) FILTER(WHERE evaluated)::text,
    'pricingCohorts',COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM pricing_cohorts t),'[]'::jsonb),
    'estimatedMessageCount',count(*) FILTER(WHERE estimated)::text,
    'unestimatedMessageCount',count(*) FILTER(WHERE estimated IS NOT TRUE)::text,
    'fullyObservedMessageCount',(SELECT count(*) FILTER(WHERE complete)::text FROM observed_coverage),
    'reconciliationConflictCount',(SELECT count(*) FILTER(WHERE conflict)::text FROM observed_coverage),
    'estimatedCoverageComplete',COALESCE(bool_and(estimated),false),
    'observedCoverageComplete',COALESCE((SELECT bool_and(complete) FROM observed_coverage),false),
    'senders',COALESCE((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.label,t.id) FROM (
      SELECT DISTINCT "providerConnectionId" AS id,"senderLabel" AS label FROM visible ORDER BY label,id LIMIT 100) t),'[]'::jsonb),
    'channels',COALESCE((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.label,t.id) FROM (
      SELECT DISTINCT "channelId" AS id,"channelLabel" AS label FROM visible WHERE "channelId" IS NOT NULL ORDER BY label,id LIMIT 100) t),'[]'::jsonb),
    'estimatedByCurrency',COALESCE((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.currency,t.component) FROM (
      SELECT currency,component,sum(amount)::text AS amount,count(*)::text AS components FROM report_estimates
      WHERE fresh AND amount IS NOT NULL AND currency IS NOT NULL GROUP BY currency,component) t),'[]'::jsonb),
    'observedByCurrency',COALESCE((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.currency,t.component,t.reconciled) FROM (
      SELECT currency,component,reconciled,sum(amount)::text AS amount,count(*)::text AS components FROM report_representations
      WHERE NOT conflict AND certified_coverage AND amount IS NOT NULL GROUP BY currency,component,reconciled) t),'[]'::jsonb),
    'byCategory',COALESCE((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.category,t.component,t.currency) FROM (
      SELECT COALESCE(CASE WHEN fresh THEN category END,observed_category) AS category,component,
        CASE WHEN fresh THEN currency END AS currency,count(*)::text AS components,
        sum(amount) FILTER(WHERE fresh AND (currency IS NOT NULL OR (status='FREE' AND amount=0)))::text AS amount
      FROM report_estimates GROUP BY 1,2,3) t),'[]'::jsonb),
    'periods',COALESCE((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.day) FROM (
      SELECT day,count(*)::text AS "messageCount",
        count(*) FILTER(WHERE classification='FREE')::text AS "freeMessageCount",
        count(*) FILTER(WHERE classification='BILLABLE')::text AS "billableMessageCount",
        count(*) FILTER(WHERE estimated)::text AS "estimatedMessageCount"
      FROM per_message GROUP BY 1) t),'[]'::jsonb),
    'dailyEstimated',COALESCE((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.day,t.currency,t.component) FROM (
      SELECT ${day} AS day,e.currency,e.component,sum(e.amount)::text AS amount
      FROM report_visible visible JOIN report_estimates e ON e.id=visible.id
      WHERE e.fresh AND e.amount IS NOT NULL AND e.currency IS NOT NULL GROUP BY 1,2,3) t),'[]'::jsonb)
    ${
      parameters
        ? `,
    'lastCostUpdateAt',(SELECT to_char(max("createdAt") AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') FROM report_estimates),
    'pendingCostMessageCount',(SELECT count(*)::text FROM report_visible v WHERE EXISTS (
      SELECT 1 FROM ${MESSAGING_COST_OUTBOX_TABLE} o WHERE o."workspaceId"=v."workspaceId"
        AND o."aggregateType"='MESSAGE' AND o."aggregateId"=v.id
        AND o."eventType"='${MESSAGING_COST_OUTBOX_EVENT}' AND o."processingState" IN ('COST_PENDING','COST_PROCESSING')
        AND o."immutablePayload"->>'source' IN ('MESSAGE','META_RECEIPT','QUALIFICATION')
    )),
    'costRequestState',(SELECT CASE
        WHEN bool_or(o."processingState"='COST_PROCESSING' AND o."leaseExpiresAt">statement_timestamp()) THEN 'PROCESSING'
        WHEN count(*)>0 THEN 'PENDING' END
      FROM report_visible v JOIN ${MESSAGING_COST_OUTBOX_TABLE} o
        ON o."workspaceId"=v."workspaceId" AND o."aggregateType"='MESSAGE' AND o."aggregateId"=v.id
      WHERE o."eventType"='${MESSAGING_COST_OUTBOX_EVENT}' AND o."processingState" IN ('COST_PENDING','COST_PROCESSING')
        AND o."immutablePayload"->>'source'='HUMAN_REQUEST'
        AND o."immutablePayload"->>'userWorkspaceId'=$${parameters.requestActor}::text)`
        : ''
    }
  ) AS report FROM per_message`;
};

export const messagingAccountingReport = buildMessagingAccountingReport();

export const messagingAccountingMessage = `SELECT jsonb_build_object(
    'messageId',visible.id,'transport',visible.transport,
    'metaObservations',COALESCE(scoped_receipts.pricing,'[]'::jsonb),
    'estimates',COALESCE((SELECT jsonb_agg(jsonb_build_object('component',e.component,'classification',
      CASE WHEN e.fresh THEN e.classification WHEN e.receipt_ids='[]'::jsonb AND e.qualification_ids='[]'::jsonb
        THEN 'NO_EVIDENCE' ELSE 'UNKNOWN' END,
      'status',CASE WHEN e.fresh THEN e.status WHEN e.receipt_ids='[]'::jsonb AND e.qualification_ids='[]'::jsonb
        THEN 'INSUFFICIENT' ELSE 'NEEDS_ESTIMATION' END,
      'amount',CASE WHEN e.fresh THEN e.amount::text END,'currency',CASE WHEN e.fresh THEN e.currency END,
      'revision',e.revision::text,'previousRevision',e."previousRevision"::text,'tariffId',e."rateId",'category',COALESCE(CASE WHEN e.fresh THEN e.category END,e.observed_category),
      'effectiveAt',e."effectiveAt"::text,'stale', NOT e.fresh AND (e.revision IS NOT NULL OR e.receipt_ids<>'[]'::jsonb OR e.qualification_ids<>'[]'::jsonb),
      'difference',CASE WHEN e.fresh AND NOT r.conflict AND r.certified_coverage AND e.currency=r.currency
        THEN (r.amount-e.amount)::text END) ORDER BY e.component)
      FROM estimates e LEFT JOIN representations r ON r."messageId"=e.id AND r.component=e.component WHERE e.id=visible.id),'[]'::jsonb),
    'observations',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',e.id,'component',e.component,'kind',e.kind,
      'coverage',e.coverage,'amount',e.amount::text,'currency',e.currency,'source',e.payload->'source','supersedesId',e."supersedesId") ORDER BY e."createdAt",e.id)
      FROM scoped_evidence e WHERE e."messageId"=visible.id AND e.kind IN ('OBSERVED','RECONCILED')),'[]'::jsonb),
    'reconciliation',COALESCE((SELECT jsonb_agg(jsonb_build_object('component',r.component,
      'state',CASE WHEN r.conflict THEN 'CONFLICT' WHEN r.amount IS NULL THEN 'UNRESOLVED' WHEN r.reconciled THEN 'RECONCILED' ELSE 'OBSERVED' END,
      'amount',CASE WHEN NOT r.conflict THEN r.amount::text END,'currency',CASE WHEN NOT r.conflict THEN r.currency END,
      'certifiedCoverage',r.certified_coverage) ORDER BY r.component) FROM representations r WHERE r."messageId"=visible.id),'[]'::jsonb)
  ) AS report FROM visible LEFT JOIN scoped_receipts ON scoped_receipts.id=visible.id`;
