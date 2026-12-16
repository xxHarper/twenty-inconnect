import { RootStackingContextZIndices } from '@/ui/layout/constants/RootStackingContextZIndices';
import {
  FloatingFocusManager,
  FloatingPortal,
  autoUpdate,
  flip,
  offset,
  shift,
  useDismiss,
  useFloating,
  useInteractions,
} from '@floating-ui/react';
import { styled } from '@linaria/react';
import { useLingui } from '@lingui/react/macro';
import { useEffect, useId, useRef, useState } from 'react';
import { IconMoodSmile } from 'twenty-ui/icon';
import {
  themeCssVariables,
  useThemeColorScheme,
} from 'twenty-ui/theme-constants';

const StyledEmojiButton = styled.button`
  align-items: center;
  background: transparent;
  border: 0;
  border-radius: ${themeCssVariables.border.radius.sm};
  color: ${themeCssVariables.font.color.secondary};
  cursor: pointer;
  display: flex;
  flex: none;
  height: ${themeCssVariables.spacing[6]};
  justify-content: center;
  padding: 0;
  width: ${themeCssVariables.spacing[6]};

  &:hover,
  &[aria-expanded='true'] {
    background: ${themeCssVariables.background.transparent.light};
  }

  &:focus-visible {
    outline: 2px solid ${themeCssVariables.color.blue};
  }
`;

const StyledEmojiPopover = styled.div`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: ${themeCssVariables.border.radius.md};
  max-height: calc(100dvh - 16px);
  max-width: calc(100vw - 16px);
  overflow: auto;
  width: 320px;
  z-index: ${RootStackingContextZIndices.DropdownPortalBelowModal};

  em-emoji-picker {
    --border-radius: ${themeCssVariables.border.radius.md};
    --color-border: ${themeCssVariables.border.color.light};
    --color-border-over: ${themeCssVariables.border.color.medium};
    --font-family: inherit;
    --font-size: ${themeCssVariables.font.size.sm};
    --shadow: none;
    width: 100%;
  }
`;

const StyledPickerStatus = styled.div`
  color: ${themeCssVariables.font.color.secondary};
  font-size: ${themeCssVariables.font.size.sm};
  padding: ${themeCssVariables.spacing[3]};
`;

type InconnectMessagingEmojiPickerProps = {
  onSelect: (emoji: string, event?: Event) => void;
  onReturnFocus: () => void;
};

type EmojiPickerContentProps = Pick<
  InconnectMessagingEmojiPickerProps,
  'onSelect'
>;

const EmojiPickerContent = ({ onSelect }: EmojiPickerContentProps) => {
  const { t, i18n } = useLingui();
  const theme = useThemeColorScheme();
  const language = i18n.locale.split('-')[0];
  const hostRef = useRef<HTMLDivElement>(null);
  const [loadStatus, setLoadStatus] = useState<'loading' | 'ready' | 'error'>(
    'loading',
  );

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let cancelled = false;
    void Promise.all([
      import('emoji-mart'),
      import('@emoji-mart/data'),
      language === 'es' ? import('@emoji-mart/data/i18n/es.json') : undefined,
    ])
      .then(([module, catalog, spanish]) => {
        if (cancelled) return;
        const { Picker } =
          'default' in module ? (module.default as typeof module) : module;
        const picker = new Picker({
          data: 'default' in catalog ? catalog.default : catalog,
          i18n: spanish?.default,
          locale: spanish ? 'es' : 'en',
          set: 'native',
          theme,
          autoFocus: true,
          dynamicWidth: true,
          previewPosition: 'none',
          skinTonePosition: 'search',
          maxFrequentRows: 2,
          onEmojiSelect: ({ native }: { native?: string }, event?: Event) => {
            if (!cancelled && native) onSelect(native, event);
          },
        });
        if (!(picker instanceof HTMLElement)) {
          throw new Error('Emoji Mart did not return a picker element');
        }
        host.append(picker);
        setLoadStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setLoadStatus('error');
      });

    return () => {
      cancelled = true;
      host.replaceChildren();
    };
  }, [language, onSelect, theme]);

  return (
    <>
      {loadStatus === 'loading' && (
        <StyledPickerStatus role="status">{t`Loading emojis…`}</StyledPickerStatus>
      )}
      {loadStatus === 'error' && (
        <StyledPickerStatus role="alert">{t`Could not load emojis. Reopen the picker to try again.`}</StyledPickerStatus>
      )}
      <div ref={hostRef} />
    </>
  );
};

export const InconnectMessagingEmojiPicker = ({
  onSelect,
  onReturnFocus,
}: InconnectMessagingEmojiPickerProps) => {
  const { t } = useLingui();
  const popoverId = useId();
  const [open, setOpen] = useState(false);
  const { context, refs, floatingStyles } = useFloating({
    open,
    onOpenChange: setOpen,
    placement: 'top-start',
    strategy: 'fixed',
    middleware: [offset(6), flip(), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });
  const dismiss = useDismiss(context, { escapeKey: false });
  const { getFloatingProps } = useInteractions([dismiss]);

  useEffect(() => {
    if (!open) return;

    // Emoji Mart consumes Escape inside its search field and skin-tone menu.
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      onReturnFocus();
    };

    document.addEventListener('keydown', handleEscape, true);
    return () => document.removeEventListener('keydown', handleEscape, true);
  }, [open, onReturnFocus]);

  return (
    <>
      <StyledEmojiButton
        ref={refs.setReference}
        type="button"
        aria-label={t`Add emoji`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        onClick={() => {
          setOpen(!open);
          if (open) onReturnFocus();
        }}
      >
        <IconMoodSmile aria-hidden size={16} />
      </StyledEmojiButton>
      {open && (
        <FloatingPortal>
          <FloatingFocusManager
            context={context}
            initialFocus={-1}
            closeOnFocusOut={false}
            modal={false}
            returnFocus={false}
          >
            <StyledEmojiPopover
              // Floating UI attaches the dismissal handlers to the popup.
              // oxlint-disable-next-line react/jsx-props-no-spreading
              {...getFloatingProps()}
              ref={refs.setFloating}
              id={popoverId}
              style={floatingStyles}
              role="dialog"
              aria-label={t`Emoji picker`}
            >
              <EmojiPickerContent onSelect={onSelect} />
            </StyledEmojiPopover>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </>
  );
};
