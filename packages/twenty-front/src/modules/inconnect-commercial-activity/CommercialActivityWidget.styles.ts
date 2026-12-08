import { styled } from '@linaria/react';
import { themeCssVariables } from 'twenty-ui/theme-constants';

export const StyledActivity = styled.section`
  box-sizing: border-box;
  color: ${themeCssVariables.font.color.primary};
  container-name: commercial-activity;
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  font-size: ${themeCssVariables.font.size.sm};
  gap: ${themeCssVariables.spacing[2]};
  min-width: 0;
  overflow-wrap: anywhere;
  padding: ${themeCssVariables.spacing[2]} ${themeCssVariables.spacing[3]};
  width: 100%;
`;

export const StyledToolbar = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
  justify-content: space-between;
`;

export const StyledLastActivity = styled.p`
  color: ${themeCssVariables.font.color.secondary};
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[1]} ${themeCssVariables.spacing[2]};
  margin: 0;

  time {
    color: ${themeCssVariables.font.color.primary};
    font-weight: ${themeCssVariables.font.weight.medium};
    min-width: 0;
  }
`;

export const StyledChannels = styled.div`
  align-items: start;
  display: grid;
  gap: ${themeCssVariables.spacing[2]};
  grid-template-columns: minmax(0, 1fr);

  @container commercial-activity (min-width: 38rem) {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
`;

export const StyledChannel = styled.section`
  background-color: ${themeCssVariables.background.secondary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: ${themeCssVariables.border.radius.md};
  min-width: 0;
  padding: ${themeCssVariables.spacing[2]} ${themeCssVariables.spacing[3]};
`;

export const StyledChannelHeader = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[1]} ${themeCssVariables.spacing[2]};
  justify-content: space-between;
`;

export const StyledChannelHeading = styled.div`
  align-items: center;
  display: flex;
  gap: ${themeCssVariables.spacing[2]};
  min-width: 0;

  > div {
    flex: none;
  }

  h3 {
    font-size: inherit;
    font-weight: ${themeCssVariables.font.weight.semiBold};
    margin: 0;
    min-width: 0;
  }
`;

export const StyledChannelTotal = styled.dl`
  align-items: baseline;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[1]} ${themeCssVariables.spacing[2]};
  justify-content: flex-end;
  margin: 0;
  min-width: 0;

  dt {
    color: ${themeCssVariables.font.color.secondary};
    font-size: ${themeCssVariables.font.size.xs};
  }

  dd {
    font-size: ${themeCssVariables.font.size.xl};
    font-variant-numeric: tabular-nums;
    font-weight: ${themeCssVariables.font.weight.semiBold};
    line-height: 1;
    margin: 0;
    min-width: 0;
  }
`;

export const StyledMetrics = styled.dl`
  border-top: 1px solid ${themeCssVariables.border.color.light};
  display: grid;
  gap: ${themeCssVariables.spacing[1]} ${themeCssVariables.spacing[2]};
  grid-template-columns: minmax(0, 1fr) fit-content(48%);
  margin: ${themeCssVariables.spacing[2]} 0 0;
  padding-top: ${themeCssVariables.spacing[2]};

  dt {
    color: ${themeCssVariables.font.color.secondary};
  }

  dd {
    font-variant-numeric: tabular-nums;
    font-weight: ${themeCssVariables.font.weight.medium};
    margin: 0;
    min-width: 0;
    text-align: end;
  }
`;

export const StyledHint = styled.p`
  color: ${themeCssVariables.font.color.secondary};
  margin: 0;
`;

export const StyledHistory = styled.ol`
  display: grid;
  gap: ${themeCssVariables.spacing[2]};
  list-style: none;
  margin: 0;
  padding: 0;

  li {
    border-bottom: 1px solid ${themeCssVariables.border.color.medium};
    display: flex;
    flex-wrap: wrap;
    gap: ${themeCssVariables.spacing[2]};
    justify-content: space-between;
    padding-bottom: ${themeCssVariables.spacing[2]};
  }
`;
