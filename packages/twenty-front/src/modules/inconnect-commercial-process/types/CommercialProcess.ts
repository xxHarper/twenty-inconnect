import { type AdditionalFolioContext } from '@/record-creation-form/recordCreationFormApi';

export type CommercialContactRequirements = {
  enabled: boolean;
  originStageOptionKey: string;
  sourceFieldId: string;
  exemptSourceOptionKeys: string[];
  phoneFieldId: string;
  longCallSeconds: number;
  minimumLongCalls: number;
  minimumShortCalls: number;
  exemptExistingFolio: boolean;
  exemptShortMexicanPhone: boolean;
};

export type CommercialContactStatus =
  | { state: 'not-applicable' | 'satisfied' | 'unavailable' }
  | {
      state: 'required';
      thresholds: Pick<
        CommercialContactRequirements,
        'longCallSeconds' | 'minimumLongCalls' | 'minimumShortCalls'
      >;
      visibleCalls?: { long: number; short: number; unconfirmed: number };
    };

export type CommercialDefinition = {
  stageFieldId: string;
  phaseFieldId: string;
  discardedOptionKey: string;
  completedOptionKey: string;
  discardDescriptionFieldId: string;
  discardBusinessFieldId: string;
  folioObjectId: string;
  folioNumberFieldId: string;
  folioDateFieldId: string;
  folioLeadFieldId: string;
  leadFoliosFieldId: string;
  contactRequirements?: CommercialContactRequirements;
};

export type CommercialConfiguration = {
  revision: string | null;
  definition: CommercialDefinition | null;
};

export type CommercialRecordState = {
  version: string;
  processRevision: string;
  rulesRevision: string;
  dependenciesRevision: string;
  stage: string | null;
  phase: string | null;
  values: Record<string, string | null>;
  canEdit: boolean;
  contact?: CommercialContactStatus;
  additionalFolioContext?: AdditionalFolioContext;
  recentIntakes?:
    | {
        eventId: string;
        source: 'META' | 'WHATSAPP';
        classification: 'NEW' | 'REENTRY';
        occurredAt: string;
        receivedAt: string;
        profileApplied: boolean;
        completedAtIntake: boolean;
      }[]
    | null;
};

export type CommercialAttempt = {
  attemptId: string;
  version: string;
  processRevision: string;
  rulesRevision: string;
  dependenciesRevision: string;
  stageKey: string;
  phaseKey: string;
  extras: Record<string, string>;
  folio: { number: string; date: string } | null;
};

export type CommercialHistory = {
  attemptId: string;
  actorId: string;
  appliedAt: string;
  previousStage: string | null;
  previousStageKey: string | null;
  previousPhase: string | null;
  previousPhaseKey: string | null;
  stage: string;
  stageKey: string;
  phase: string;
  phaseKey: string;
  folioId: string | null;
};
