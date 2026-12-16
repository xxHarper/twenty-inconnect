import { styled } from '@linaria/react';
import { MOBILE_VIEWPORT, themeCssVariables } from 'twenty-ui/theme-constants';

import { RootStackingContextZIndices } from '@/ui/layout/constants/RootStackingContextZIndices';

export const StyledMessagingDock = styled.aside`
  --messaging-base-bottom: ${themeCssVariables.spacing[4]};
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: ${themeCssVariables.border.radius.lg};
  bottom: calc(var(--messaging-base-bottom) + var(--messaging-dock-lift, 0px));
  box-shadow: ${themeCssVariables.boxShadow.strong};
  color: ${themeCssVariables.font.color.primary};
  display: flex;
  flex-direction: column;
  max-width: calc(
    100vw - var(--messaging-dock-right, ${themeCssVariables.spacing[4]}) -
      ${themeCssVariables.spacing[4]}
  );
  position: fixed;
  right: var(--messaging-dock-right, ${themeCssVariables.spacing[4]});
  z-index: ${RootStackingContextZIndices.VoiceSoftphone};

  &[data-messaging-dock='closed'] {
    box-sizing: border-box;
    height: ${themeCssVariables.spacing[10]};
    justify-content: center;
    width: ${themeCssVariables.spacing[10]};
  }

  &[data-messaging-dock='expanded'] {
    height: min(
      660px,
      calc(
        100dvh - var(--messaging-base-bottom) - var(
            --messaging-dock-lift,
            0px
          ) -
          ${themeCssVariables.spacing[4]}
      )
    );
    overflow: hidden;
    width: 420px;
  }

  @media (max-width: ${MOBILE_VIEWPORT}px) {
    --messaging-base-bottom: calc(64px + env(safe-area-inset-bottom));
  }

  @media (max-height: 400px) {
    --messaging-base-bottom: max(8px, env(safe-area-inset-bottom));
  }

  @media print {
    display: none;
  }

  &[hidden] {
    display: none;
  }
`;

export const StyledMessagingDockHeader = styled.header`
  align-items: center;
  display: flex;
  flex: 0 0 auto;
  gap: ${themeCssVariables.spacing[1]};
  min-height: ${themeCssVariables.spacing[8]};
  padding: ${themeCssVariables.spacing[1]} ${themeCssVariables.spacing[2]};

  strong {
    flex: 1;
    padding-left: ${themeCssVariables.spacing[1]};
  }

  [data-messaging-dock='closed'] & {
    justify-content: center;
    padding: 0;
  }
`;

export const StyledMessagingUnreadDot = styled.span`
  background: ${themeCssVariables.color.blue9};
  border-radius: ${themeCssVariables.border.radius.rounded};
  flex: 0 0 auto;
  height: ${themeCssVariables.spacing[2]};
  width: ${themeCssVariables.spacing[2]};

  [data-messaging-dock='closed'] & {
    pointer-events: none;
    position: absolute;
    right: ${themeCssVariables.spacing[1]};
    top: ${themeCssVariables.spacing[1]};
  }
`;

export const StyledMessagingUnreadStatus = styled.span`
  clip-path: inset(50%);
  height: 1px;
  overflow: hidden;
  position: absolute;
  white-space: nowrap;
  width: 1px;
`;

export const StyledMessagingOutlet = styled.div`
  display: flex;
  flex: 1;
  min-height: 0;
  min-width: 0;
  overflow: hidden;

  &[hidden] {
    display: none;
  }

  > div {
    display: flex;
    flex: 1;
    min-height: 0;
    min-width: 0;
  }
`;
