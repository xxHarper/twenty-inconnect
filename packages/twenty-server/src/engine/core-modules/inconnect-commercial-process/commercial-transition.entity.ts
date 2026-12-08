import { Column, Entity, PrimaryColumn } from 'typeorm';

export type CommercialTransitionSnapshot = {
  version: string;
  previousStage: string | null;
  previousPhase: string | null;
  stage: string;
  phase: string;
  previousStageKey: string | null;
  previousPhaseKey: string | null;
  stageKey: string;
  stageFieldId: string;
  phaseFieldId: string;
  phaseKey: string;
};

@Entity({
  name: 'inconnectCommercialTransition',
  schema: 'core',
  synchronize: false,
})
export class CommercialTransitionEntity {
  @PrimaryColumn('uuid') workspaceId: string;
  @PrimaryColumn('uuid') objectMetadataId: string;
  @PrimaryColumn('uuid') attemptId: string;
  @Column('uuid') recordId: string;
  @Column('uuid') actorId: string;
  @Column('text') requestHash: string;
  @Column('text', { default: () => 'pg_current_xact_id()::text' })
  transactionId: string;
  @Column('jsonb') snapshot: CommercialTransitionSnapshot;
  @Column('uuid', { nullable: true }) folioId: string | null;
  @Column('uuid', { nullable: true }) folioObjectId: string | null;
  @Column('timestamptz', { nullable: true }) appliedAt: Date | null;
}
