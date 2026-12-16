import { useLingui } from '@lingui/react/macro';
import { useMemo, useState } from 'react';
import { Button } from 'twenty-ui/input';
import { H1Title, H1TitleFontColor } from 'twenty-ui/typography';

import {
  StyledComposerError,
  StyledComposerStatus,
  StyledTemplateCatalog,
  StyledTemplateDetails,
  StyledTemplateFilters,
  StyledTemplateList,
  StyledTemplateModalActions,
  StyledTemplateOption,
  StyledTemplatePane,
  StyledTemplatePanels,
  StyledTemplatePreview,
  StyledTemplateVariables,
} from '@/inconnect-messaging/components/InconnectMessagingComposer.styles';
import { TextInput } from '@/ui/input/components/TextInput';
import { ModalStatefulWrapper } from '@/ui/layout/modal/components/ModalStatefulWrapper';
import { useModal } from '@/ui/layout/modal/hooks/useModal';
import { type InconnectMessagingTemplate } from '@/inconnect-messaging/types/InconnectMessagingRead';

type InconnectMessagingTemplatePickerProps = {
  modalInstanceId: string;
  templates: InconnectMessagingTemplate[];
  loading: boolean;
  loadFailed: boolean;
  selectedTemplateId: string | null;
  variableValues: Record<string, string>;
  errorMessage: string | null;
  sending: boolean;
  onSelect: (template: InconnectMessagingTemplate) => void;
  onVariableChange: (key: string, value: string) => void;
  onSend: () => void;
  onClose: () => void;
};

const renderPreview = (
  body: string,
  variables: Record<string, string>,
): string =>
  body.replace(/{{\s*([A-Za-z0-9]+)\s*}}/g, (match, key: string) => {
    return variables[key]?.length > 0 ? variables[key] : match;
  });

export const InconnectMessagingTemplatePicker = ({
  modalInstanceId,
  templates,
  loading,
  loadFailed,
  selectedTemplateId,
  variableValues,
  errorMessage,
  sending,
  onSelect,
  onVariableChange,
  onSend,
  onClose,
}: InconnectMessagingTemplatePickerProps) => {
  const { t, i18n } = useLingui();
  const { closeModal } = useModal();
  const [search, setSearch] = useState('');
  const [language, setLanguage] = useState('');
  const languages = useMemo(
    () => [...new Set(templates.map((template) => template.language))].sort(),
    [templates],
  );
  const normalizeSearch = (value: string) =>
    value.normalize('NFC').toLocaleLowerCase(i18n.locale);
  const searchTerm = normalizeSearch(search.trim());
  const filteredTemplates = templates.filter(
    (template) =>
      (!language || template.language === language) &&
      (normalizeSearch(template.displayName).includes(searchTerm) ||
        normalizeSearch(template.body).includes(searchTerm)),
  );
  const selectedTemplate =
    templates.find((template) => template.id === selectedTemplateId) ?? null;
  const variablesComplete =
    selectedTemplate !== null &&
    selectedTemplate.variables.every(({ key, required, maxLength }) => {
      const value = variableValues[key] ?? '';
      return (
        (!required || value.trim().length > 0) && value.length <= maxLength
      );
    });

  const handleClose = () => {
    closeModal(modalInstanceId);
    onClose();
  };

  return (
    <ModalStatefulWrapper
      modalInstanceId={modalInstanceId}
      onClose={onClose}
      ariaLabel={t`Use a WhatsApp template`}
      trapFocus
      isClosable
      padding="large"
      overlay="dark"
      renderInDocumentBody
      width="min(960px, 92vw)"
      autoHeight
    >
      <H1Title
        title={t`Use a WhatsApp template`}
        fontColor={H1TitleFontColor.Primary}
      />
      <StyledTemplatePanels>
        <StyledTemplateCatalog>
          <StyledTemplateFilters>
            <TextInput
              label={t`Search templates`}
              value={search}
              onChange={setSearch}
              fullWidth
            />
            <label>
              {t`Language`}
              <select
                value={language}
                onChange={(event) => setLanguage(event.currentTarget.value)}
              >
                <option value="">{t`All languages`}</option>
                {languages.map((key) => (
                  <option key={key} value={key}>
                    {key}
                  </option>
                ))}
              </select>
            </label>
          </StyledTemplateFilters>
          {loading ? (
            <StyledComposerStatus role="status">{t`Loading templates…`}</StyledComposerStatus>
          ) : loadFailed ? (
            <StyledComposerError role="alert">{t`Templates could not be loaded.`}</StyledComposerError>
          ) : filteredTemplates.length === 0 ? (
            <StyledComposerStatus role="status">
              {templates.length === 0
                ? t`No approved text templates are available.`
                : t`No templates match your filters.`}
            </StyledComposerStatus>
          ) : (
            <StyledTemplateList role="radiogroup" aria-label={t`Templates`}>
              {filteredTemplates.map((template) => (
                <StyledTemplateOption key={template.id}>
                  <input
                    type="radio"
                    name={modalInstanceId}
                    value={template.id}
                    checked={template.id === selectedTemplateId}
                    disabled={sending}
                    onChange={() => onSelect(template)}
                  />
                  <StyledTemplateDetails>
                    <strong>{template.displayName}</strong>
                    <span>{template.language}</span>
                  </StyledTemplateDetails>
                </StyledTemplateOption>
              ))}
            </StyledTemplateList>
          )}
        </StyledTemplateCatalog>
        <StyledTemplatePane aria-label={t`Template preview and variables`}>
          {selectedTemplate === null ? (
            <StyledComposerStatus>{t`Choose a template to preview its message.`}</StyledComposerStatus>
          ) : (
            <>
              <strong>
                {selectedTemplate.displayName} · {selectedTemplate.language}
              </strong>
              <StyledTemplatePreview aria-label={t`Message preview`}>
                {renderPreview(selectedTemplate.body, variableValues)}
              </StyledTemplatePreview>
              <StyledTemplateVariables>
                {selectedTemplate.variables.map((variable) => (
                  <TextInput
                    key={variable.key}
                    label={t`Variable ${variable.key}`}
                    value={variableValues[variable.key] ?? ''}
                    maxLength={variable.maxLength}
                    required={variable.required}
                    disabled={sending}
                    onChange={(value) => onVariableChange(variable.key, value)}
                    fullWidth
                  />
                ))}
              </StyledTemplateVariables>
            </>
          )}
        </StyledTemplatePane>
      </StyledTemplatePanels>
      {errorMessage !== null && (
        <StyledComposerError role="alert">{errorMessage}</StyledComposerError>
      )}
      <StyledTemplateModalActions>
        <Button
          type="button"
          title={t`Cancel`}
          variant="secondary"
          onClick={handleClose}
          disabled={sending}
        />
        <Button
          type="button"
          title={sending ? t`Sending…` : t`Send template`}
          variant="primary"
          accent="blue"
          onClick={onSend}
          disabled={loading || loadFailed || !variablesComplete || sending}
        />
      </StyledTemplateModalActions>
    </ModalStatefulWrapper>
  );
};
