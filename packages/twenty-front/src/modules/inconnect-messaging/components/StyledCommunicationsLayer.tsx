import { styled } from '@linaria/react';
import { themeCssVariables } from 'twenty-ui/theme-constants';

// The softphone is a sibling of the Messaging dock in the authenticated layout.
export const StyledCommunicationsLayer = styled.div`
  display: contents;

  &:has(> [data-voice-launcher]) > [data-messaging-dock] {
    --messaging-dock-right: calc(
      ${themeCssVariables.spacing[4]} + ${themeCssVariables.spacing[10]} +
        ${themeCssVariables.spacing[2]}
    );
  }

  &:has(> aside[data-mobile][data-minimized]) > [data-messaging-dock] {
    --messaging-dock-right: calc(
      ${themeCssVariables.spacing[4]} + 320px + ${themeCssVariables.spacing[2]}
    );
  }

  &:has(> aside[data-mobile][data-minimized='true']) > [data-messaging-dock] {
    --messaging-dock-right: calc(
      ${themeCssVariables.spacing[4]} + 264px + ${themeCssVariables.spacing[2]}
    );
  }

  @media (max-width: 800px) {
    &:has(> [data-voice-launcher]) > [data-messaging-dock='expanded'] {
      --messaging-dock-right: ${themeCssVariables.spacing[4]};
      --messaging-dock-lift: calc(
        ${themeCssVariables.spacing[10]} + ${themeCssVariables.spacing[2]}
      );
    }

    &:has(> aside[data-mobile][data-minimized]) > [data-messaging-dock] {
      --messaging-dock-right: ${themeCssVariables.spacing[4]};
    }

    &:has(> aside[data-mobile][data-minimized])
      > [data-messaging-dock='expanded'] {
      bottom: auto;
      height: calc(52dvh - max(8px, env(safe-area-inset-top)) - 4px);
      top: max(8px, env(safe-area-inset-top));
    }

    &:has(
        > [data-messaging-dock]:not([hidden], [data-messaging-dock='expanded'])
      )
      > aside[data-mobile][data-minimized] {
      --voice-panel-lift: calc(
        ${themeCssVariables.spacing[10]} + ${themeCssVariables.spacing[2]} + 2px
      );
    }

    &:has(> [data-messaging-dock='expanded']:not([hidden]))
      > aside[data-mobile][data-minimized] {
      max-height: calc(48dvh - var(--voice-panel-bottom) - 4px);
    }
  }
`;
