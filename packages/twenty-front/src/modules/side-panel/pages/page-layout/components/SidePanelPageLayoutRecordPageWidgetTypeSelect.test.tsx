import { pageLayoutDraftComponentState } from '@/page-layout/states/pageLayoutDraftComponentState';
import { widgetCreationTargetTabIdComponentState } from '@/page-layout/states/widgetCreationTargetTabIdComponentState';
import {
  makeDraft,
  makeTab,
  makeWidget,
} from '@/page-layout/testing/pageLayoutDraftFixtures';
import { type DraftPageLayout } from '@/page-layout/types/DraftPageLayout';
import { SidePanelPageLayoutRecordPageWidgetTypeSelect } from '@/side-panel/pages/page-layout/components/SidePanelPageLayoutRecordPageWidgetTypeSelect';
import { fireEvent, render, screen } from '@testing-library/react';
import { type ReactNode } from 'react';
import {
  WidgetConfigurationType,
  WidgetType,
} from '~/generated-metadata/graphql';

const mockInsert = jest.fn();
const mockClose = jest.fn();
const mockSetEditing = jest.fn();
let mockDraft: DraftPageLayout;

jest.mock('@apollo/client/react', () => ({ useQuery: () => ({}) }));
jest.mock('jotai', () => ({
  ...jest.requireActual('jotai'),
  useStore: () => ({
    get: () => mockDraft,
    set: (
      _state: unknown,
      update: (draft: DraftPageLayout) => DraftPageLayout,
    ) => {
      mockDraft = update(mockDraft);
    },
  }),
}));
jest.mock('@/object-metadata/hooks/useObjectMetadataItem', () => ({
  useObjectMetadataItem: () => ({
    objectMetadataItem: { id: 'current-object' },
  }),
}));
jest.mock('@/page-layout/hooks/useInsertCreatedWidgetAtContext', () => ({
  useInsertCreatedWidgetAtContext: () => ({
    insertCreatedWidgetAtContext: mockInsert,
  }),
}));
jest.mock(
  '@/page-layout/widgets/field/hooks/useFieldWidgetEligibleFields',
  () => ({
    useFieldWidgetEligibleFields: () => [],
  }),
);
jest.mock('@/side-panel/hooks/useSidePanelMenu', () => ({
  useSidePanelMenu: () => ({ closeSidePanelMenu: mockClose }),
}));
jest.mock(
  '@/side-panel/pages/page-layout/hooks/useNavigatePageLayoutSidePanel',
  () => ({
    useNavigatePageLayoutSidePanel: () => ({
      navigatePageLayoutSidePanel: jest.fn(),
    }),
  }),
);
jest.mock(
  '@/side-panel/pages/page-layout/hooks/usePageLayoutIdFromContextStore',
  () => ({
    usePageLayoutIdFromContextStore: () => ({
      pageLayoutId: 'test-layout',
      objectNameSingular: 'sample',
    }),
  }),
);
jest.mock('@/ui/utilities/state/jotai/hooks/useAtomComponentState', () => ({
  useAtomComponentState: () => [null, mockSetEditing],
}));
jest.mock(
  '@/ui/utilities/state/jotai/hooks/useAtomComponentStateCallbackState',
  () => ({
    useAtomComponentStateCallbackState: jest.fn(),
  }),
);
jest.mock(
  '@/ui/utilities/state/jotai/hooks/useAtomComponentStateValue',
  () => ({
    useAtomComponentStateValue: (state: unknown) => {
      if (state === pageLayoutDraftComponentState) return mockDraft;
      if (state === widgetCreationTargetTabIdComponentState) return 'chosen';
      return null;
    },
  }),
);
jest.mock('@/side-panel/components/SidePanelGroup', () => ({
  SidePanelGroup: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
jest.mock('@/side-panel/components/SidePanelList', () => ({
  SidePanelList: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
jest.mock('@/ui/layout/selectable-list/components/SelectableListItem', () => ({
  SelectableListItem: ({ children }: { children: ReactNode }) => (
    <>{children}</>
  ),
}));
jest.mock('@/command-menu/components/CommandMenuItem', () => ({
  CommandMenuItem: ({
    label,
    onClick,
  }: {
    label: string;
    onClick: () => void;
  }) => <button onClick={onClick}>{label}</button>,
}));

describe('Commercial Activity in the record layout editor', () => {
  it('adds the widget to the selected tab in the draft while preserving sibling widgets', () => {
    const sibling = makeTab('sibling', [makeWidget('existing', 0, 'sibling')]);
    mockDraft = makeDraft([sibling, makeTab('chosen', [], 1)]);

    render(<SidePanelPageLayoutRecordPageWidgetTypeSelect />);
    expect(mockDraft.tabs[1].widgets).toEqual([]);
    fireEvent.click(
      screen.getByRole('button', { name: 'Commercial activity' }),
    );

    expect(mockDraft.tabs[0]).toEqual(sibling);
    const [widget] = mockDraft.tabs[1].widgets;
    expect(widget).toMatchObject({
      pageLayoutTabId: 'chosen',
      type: WidgetType.COMMERCIAL_ACTIVITY,
      configuration: {
        configurationType: WidgetConfigurationType.COMMERCIAL_ACTIVITY,
      },
    });
    expect(mockInsert).toHaveBeenCalledWith(widget.id);
    expect(mockSetEditing).toHaveBeenCalledWith(widget.id);
    expect(mockClose).toHaveBeenCalledTimes(1);
  });
});
