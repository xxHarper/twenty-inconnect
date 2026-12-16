import { styled } from '@linaria/react';
import { themeCssVariables as theme } from 'twenty-ui/theme-constants';

export const StyledFinancialBlock = styled.div`
  background: ${theme.background.primary};
  border: 1px solid ${theme.border.color.medium};
  border-radius: ${theme.border.radius.md};
  color: ${theme.font.color.primary};
  display: grid;
  gap: ${theme.spacing[3]};
  min-width: 0;
  padding: ${theme.spacing[4]};
`;

export const StyledFinancialFields = styled.div`
  display: grid;
  gap: ${theme.spacing[3]};
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr));
`;

export const StyledFinancialField = styled.label`
  color: ${theme.font.color.secondary};
  display: grid;
  font-size: ${theme.font.size.sm};
  gap: ${theme.spacing[1]};
  min-width: 0;

  input,
  select {
    background: ${theme.background.secondary};
    border: 1px solid ${theme.border.color.medium};
    border-radius: ${theme.border.radius.sm};
    color: ${theme.font.color.primary};
    font: inherit;
    min-width: 0;
    padding: ${theme.spacing[2]};
  }

  input:focus-visible,
  select:focus-visible {
    border-color: ${theme.color.blue};
    outline: 1px solid ${theme.color.blue};
  }
`;

export const StyledFinancialActions = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: ${theme.spacing[2]};
`;

export const StyledFinancialTableScroll = styled.div`
  overflow-x: auto;
`;

export const StyledFinancialTable = styled.table`
  border-collapse: collapse;
  font-size: ${theme.font.size.sm};
  width: 100%;

  td,
  th {
    border-bottom: 1px solid ${theme.border.color.light};
    padding: ${theme.spacing[2]};
    text-align: start;
    vertical-align: top;
  }

  th {
    color: ${theme.font.color.secondary};
  }
`;

export const StyledFinancialNote = styled.div`
  color: ${theme.font.color.secondary};
  font-size: ${theme.font.size.sm};
`;

export const StyledFinancialDetails = styled.details`
  min-width: 0;

  > summary {
    cursor: pointer;
    font-weight: ${theme.font.weight.medium};
    padding-block: ${theme.spacing[2]};
  }

  > summary:focus-visible {
    outline: 2px solid ${theme.color.blue};
  }
`;

export const StyledFinancialDialogScroll = styled.div`
  display: grid;
  gap: ${theme.spacing[3]};
  min-height: 0;
  min-width: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
`;

export const StyledFinancialKpis = styled.dl`
  display: grid;
  gap: ${theme.spacing[2]};
  grid-template-columns: repeat(4, minmax(0, 1fr));
  margin: 0;

  > div {
    background: ${theme.background.secondary};
    border-radius: ${theme.border.radius.sm};
    display: flex;
    flex-direction: column;
    gap: ${theme.spacing[1]};
    min-width: 0;
    padding: ${theme.spacing[2]};
  }

  dt {
    color: ${theme.font.color.secondary};
    font-size: ${theme.font.size.sm};
    overflow-wrap: anywhere;
  }

  dd {
    font-size: ${theme.font.size.lg};
    font-weight: ${theme.font.weight.semiBold};
    margin: 0;
    order: -1;
    overflow-wrap: anywhere;
  }

  @media (max-width: 650px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
`;

export const StyledFinancialDialogHeading = styled(StyledFinancialActions)`
  flex-shrink: 0;
  justify-content: space-between;
`;
