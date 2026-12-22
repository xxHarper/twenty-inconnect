import { currentWorkspaceState } from '@/auth/states/currentWorkspaceState';
import { SettingsPageContainer } from '@/settings/components/SettingsPageContainer';
import { SettingsPageLayout } from '@/settings/components/layout/SettingsPageLayout';
import {
  LeadCaptureFormEditor,
  StyledLeadCaptureLabel,
  StyledLeadCaptureRows,
  StyledLeadCaptureToolbar,
} from '@/settings/lead-capture/LeadCaptureFormEditor';
import { LeadCaptureHistory } from '@/settings/lead-capture/LeadCaptureHistory';
import { LeadCaptureHistorical } from '@/settings/lead-capture/LeadCaptureHistorical';
import {
  leadCaptureApi,
  LeadCaptureRequestError,
  type LeadCaptureMetaForm,
  type LeadCaptureSettingsData,
} from '@/settings/lead-capture/leadCaptureApi';
import { useLeadCaptureOAuth } from '@/settings/lead-capture/useLeadCaptureOAuth';
import { useHasPermissionFlag } from '@/settings/roles/hooks/useHasPermissionFlag';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { useLingui } from '@lingui/react/macro';
import { useCallback, useEffect, useState } from 'react';
import { SettingsPath } from 'twenty-shared/types';
import { getSettingsPath } from 'twenty-shared/utils';
import { Button } from 'twenty-ui/input';
import { Section } from 'twenty-ui/layout';
import { H2Title } from 'twenty-ui/typography';
import { PermissionFlagType } from '~/generated-metadata/graphql';

const LeadCapturePage = () => {
  const { t } = useLingui();
  const [settings, setSettings] = useState<LeadCaptureSettingsData>();
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [identityConfirmed, setIdentityConfirmed] = useState(false);
  const canPublishIdentity = useHasPermissionFlag(
    PermissionFlagType.DATA_MODEL,
  );
  const [version, setVersion] = useState(0);
  const [accountId, setAccountId] = useState('');
  const [availablePages, setAvailablePages] = useState<
    { id: string; name: string }[]
  >([]);
  const [candidate, setCandidate] = useState('');
  const [pageId, setPageId] = useState('');
  const [availableForms, setAvailableForms] = useState<LeadCaptureMetaForm[]>(
    [],
  );
  const [formId, setFormId] = useState('');
  const [tab, setTab] = useState<'CONFIGURATION' | 'HISTORY'>('CONFIGURATION');
  const report = useCallback(
    (issue: unknown) =>
      setError(
        issue instanceof LeadCaptureRequestError
          ? issue.code
          : 'REQUEST_FAILED',
      ),
    [],
  );

  useEffect(() => {
    const controller = new AbortController();
    void leadCaptureApi
      .list(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setSettings(result);
      })
      .catch((issue: unknown) => {
        if (!controller.signal.aborted) report(issue);
      });
    return () => controller.abort();
  }, [report, version]);

  const action = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      await work();
    } catch (issue) {
      report(issue);
    } finally {
      setBusy(false);
    }
  };
  const reload = () => setVersion((current) => current + 1);
  const loadPages = async (id: string) => {
    setAccountId(id);
    setAvailablePages([]);
    setCandidate('');
    if (id) setAvailablePages(await leadCaptureApi.pages(id));
  };
  const loadForms = async (id: string, selectedForm = '') => {
    setPageId(id);
    setAvailableForms([]);
    setFormId('');
    if (id) {
      setAvailableForms(await leadCaptureApi.forms(id));
      setFormId(selectedForm);
    }
  };
  const oauth = useLeadCaptureOAuth({
    onConnected: (id) =>
      action(async () => {
        setSettings(await leadCaptureApi.list());
        await loadPages(id);
        setNotice(t`Facebook account connected.`);
      }),
    onError: report,
  });
  const isConnecting = oauth.pending || oauth.isPopupCallback;
  const registered = settings?.forms.find(
    (form) => form.pageId === pageId && form.formId === formId,
  );
  const chosen = availableForms.find((form) => form.id === formId);
  const page = settings?.pages.find((item) => item.pageId === pageId);
  const pageStatus: Record<string, string> = {
    CONNECTED: t`Connected`,
    SUBSCRIBED: t`Subscribed`,
    RECONNECT_REQUIRED: t`Reconnect required`,
  };
  const errorMessage =
    error === 'LEAD_CAPTURE_DISABLED'
      ? t`Lead Capture is disabled in this environment.`
      : error === 'FORBIDDEN'
        ? t`You do not have access to Lead Capture.`
        : error === 'LEAD_CAPTURE_WORKSPACE_NOT_READY'
          ? t`This workspace requires a Lead Capture deployment configuration.`
          : error === 'META_PERMISSIONS_REQUIRED'
            ? t`Facebook has not granted all Lead Ads permissions. Reconnect, review the requested permissions, and authorize the intended page.`
            : error === 'META_NO_AUTHORIZED_PAGES'
              ? t`Facebook returned no authorized pages. Reconnect, choose Edit access in Facebook if prompted, select your page, and verify that your account has page access and leads access.`
              : error === 'META_RECONNECT'
                ? t`Facebook access expired or was revoked. Reconnect and authorize the page again.`
                : error === 'OAUTH_INVALID_STATE'
                  ? t`The Facebook authorization is no longer valid. Start a new connection.`
                  : error === 'OAUTH_CONNECTION_TIMEOUT'
                    ? t`Facebook authorization timed out. Close the connection window and try again.`
                    : error === 'OAUTH_PROVIDER_ERROR'
                      ? t`Facebook could not complete authorization. Try reconnecting.`
                      : t`The request could not be completed.`;

  return (
    <SettingsPageLayout
      title={t`Lead Capture`}
      links={[
        { children: t`Workspace`, href: getSettingsPath(SettingsPath.General) },
        { children: t`Lead Capture` },
      ]}
    >
      <SettingsPageContainer>
        <Section>
          <H2Title
            title={t`Meta Lead Ads`}
            description={t`Connect your pages and route instant form submissions to Leads.`}
          />
          {error && (
            <p role="alert">
              {errorMessage} <code>{error}</code>
            </p>
          )}
          {notice && <p role="status">{notice}</p>}
          {!settings && !error && (
            <p role="status">{t`Loading Lead Capture…`}</p>
          )}
          {settings && (
            <StyledLeadCaptureToolbar>
              <Button
                title={t`Configuration`}
                variant={tab === 'CONFIGURATION' ? 'primary' : 'secondary'}
                onClick={() => setTab('CONFIGURATION')}
              />
              <Button
                title={t`History`}
                variant={tab === 'HISTORY' ? 'primary' : 'secondary'}
                onClick={() => setTab('HISTORY')}
              />
            </StyledLeadCaptureToolbar>
          )}
        </Section>
        {settings && tab === 'CONFIGURATION' && (
          <>
            {canPublishIdentity && (
              <Section>
                <H2Title
                  title={t`Commercial intake identity`}
                  description={t`Publish the configured phone and email identity authority. Publication stops if existing identities conflict.`}
                />
                <StyledLeadCaptureRows>
                  <label>
                    <input
                      type="checkbox"
                      checked={identityConfirmed}
                      onChange={(event) =>
                        setIdentityConfirmed(event.target.checked)
                      }
                      disabled={busy}
                    />
                    {t`I confirm publication of the configured identity and Folio attribution authority.`}
                  </label>
                  <StyledLeadCaptureToolbar>
                    <Button
                      title={t`Publish identity authority`}
                      disabled={!identityConfirmed || busy || isConnecting}
                      onClick={() => {
                        setIdentityConfirmed(false);
                        void action(async () => {
                          await leadCaptureApi.publishIdentity(true);
                          reload();
                          setNotice(
                            t`Commercial intake identity authority published.`,
                          );
                        });
                      }}
                    />
                  </StyledLeadCaptureToolbar>
                </StyledLeadCaptureRows>
              </Section>
            )}
            <Section>
              <H2Title title={t`Accounts and pages`} />
              <StyledLeadCaptureRows>
                <StyledLeadCaptureToolbar>
                  <Button
                    title={t`Connect or reconnect Facebook`}
                    disabled={busy || isConnecting}
                    onClick={() => {
                      setError(undefined);
                      setNotice(undefined);
                      oauth.connect();
                    }}
                  />
                  {oauth.phase === 'BLOCKED' && (
                    <>
                      <p role="status">{t`Your browser blocked the Facebook window. You can allow pop-ups and retry, or continue in this tab.`}</p>
                      <Button
                        title={t`Continue in this tab`}
                        disabled={busy || isConnecting}
                        onClick={oauth.continueInThisTab}
                      />
                    </>
                  )}
                  {oauth.pending && (
                    <>
                      <p role="status">
                        {oauth.phase === 'COMPLETING'
                          ? t`Completing Facebook connection…`
                          : t`Waiting for authorization in Facebook. Select the page you want to connect. If you closed the window, cancel and try again.`}
                      </p>
                      {!oauth.isPopupCallback &&
                        oauth.phase !== 'COMPLETING' && (
                          <Button
                            title={t`Cancel connection`}
                            variant="secondary"
                            onClick={oauth.cancel}
                          />
                        )}
                    </>
                  )}
                  {oauth.phase === 'CANCELLED' && (
                    <p role="status">{t`Facebook connection cancelled. You can reconnect at any time.`}</p>
                  )}
                  {oauth.phase === 'COMPLETED' && oauth.isPopupCallback && (
                    <p role="status">{t`Facebook account connected. You can close this window.`}</p>
                  )}
                  <StyledLeadCaptureLabel>
                    {t`Account`}
                    <select
                      value={accountId}
                      disabled={busy || isConnecting}
                      onChange={(event) => {
                        const value = event.target.value;
                        void action(() => loadPages(value));
                      }}
                    >
                      <option value="">{t`Select an account`}</option>
                      {settings.accounts.map((account) => (
                        <option
                          key={account.accountId}
                          value={account.accountId}
                        >
                          {account.name}
                        </option>
                      ))}
                    </select>
                  </StyledLeadCaptureLabel>
                  {accountId && (
                    <Button
                      title={t`Refresh authorized pages`}
                      disabled={busy || isConnecting}
                      variant="secondary"
                      onClick={() => void action(() => loadPages(accountId))}
                    />
                  )}
                  <StyledLeadCaptureLabel>
                    {t`Available page`}
                    <select
                      value={candidate}
                      disabled={busy || isConnecting || !availablePages.length}
                      onChange={(event) => setCandidate(event.target.value)}
                    >
                      <option value="">{t`Select a page`}</option>
                      {availablePages.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </StyledLeadCaptureLabel>
                  <Button
                    title={t`Save page connection`}
                    disabled={!candidate || busy || isConnecting}
                    onClick={() =>
                      void action(async () => {
                        await leadCaptureApi.connect(accountId, candidate);
                        reload();
                        await loadForms(candidate);
                      })
                    }
                  />
                </StyledLeadCaptureToolbar>
                <StyledLeadCaptureToolbar>
                  <StyledLeadCaptureLabel>
                    {t`Connected page`}
                    <select
                      value={pageId}
                      disabled={busy || isConnecting}
                      onChange={(event) => {
                        const value = event.target.value;
                        void action(() => loadForms(value));
                      }}
                    >
                      <option value="">{t`Select a page`}</option>
                      {settings.pages.map((item) => (
                        <option key={item.pageId} value={item.pageId}>
                          {item.name} · {pageStatus[item.status]}
                        </option>
                      ))}
                    </select>
                  </StyledLeadCaptureLabel>
                  {page?.status === 'CONNECTED' && (
                    <Button
                      title={t`Subscribe to lead notifications`}
                      disabled={busy || isConnecting}
                      onClick={() =>
                        void action(async () => {
                          await leadCaptureApi.subscribe(page.pageId);
                          reload();
                          setNotice(t`Subscription saved.`);
                        })
                      }
                    />
                  )}
                  {page?.status === 'RECONNECT_REQUIRED' && (
                    <p>{t`Reconnect the Facebook account, then save this page connection again.`}</p>
                  )}
                </StyledLeadCaptureToolbar>
              </StyledLeadCaptureRows>
            </Section>
            <Section>
              <H2Title title={t`Forms`} />
              <StyledLeadCaptureRows>
                <StyledLeadCaptureLabel>
                  {t`Available form`}
                  <select
                    value={formId}
                    onChange={(event) => setFormId(event.target.value)}
                    disabled={busy || isConnecting || !availableForms.length}
                  >
                    <option value="">{t`Select a form`}</option>
                    {availableForms.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </StyledLeadCaptureLabel>
                {chosen && (
                  <LeadCaptureFormEditor
                    key={`${pageId}/${chosen.id}/${registered?.revision ?? ''}`}
                    settings={settings}
                    form={chosen}
                    saved={registered}
                    busy={busy}
                    onError={report}
                    canActivate={
                      page?.status === 'SUBSCRIBED' &&
                      chosen.status === 'ACTIVE'
                    }
                    onSave={(configuration, active) =>
                      void action(async () => {
                        await leadCaptureApi.save({
                          pageId,
                          formId: chosen.id,
                          configuration,
                          active,
                          expectedRevision: registered?.revision,
                        });
                        reload();
                        setNotice(t`Form configuration saved.`);
                      })
                    }
                  />
                )}
                {settings.forms.map((form) => (
                  <StyledLeadCaptureToolbar key={form.id}>
                    <strong>{form.name}</strong>
                    <span>{form.active ? t`Active` : t`Paused`}</span>
                    {form.scanThrough && (
                      <span>
                        {t`Recovered through`}{' '}
                        {new Date(form.scanThrough).toLocaleString()}
                      </span>
                    )}
                    {form.scanError && <code>{form.scanError}</code>}
                    <Button
                      title={t`Edit`}
                      disabled={busy || isConnecting}
                      onClick={() =>
                        void action(() => loadForms(form.pageId, form.formId))
                      }
                    />
                    {form.active && (
                      <Button
                        title={t`Pause`}
                        disabled={busy || isConnecting}
                        onClick={() =>
                          void action(async () => {
                            await leadCaptureApi.pause(form);
                            reload();
                            setNotice(t`Form paused.`);
                          })
                        }
                      />
                    )}
                  </StyledLeadCaptureToolbar>
                ))}
              </StyledLeadCaptureRows>
            </Section>
            {(settings.historicalEnabled ||
              settings.historicalRuns.length > 0) && (
              <Section>
                <H2Title title={t`Historical import`} />
                <LeadCaptureHistorical
                  settings={settings}
                  busy={busy}
                  onImport={(id, input) =>
                    void action(async () => {
                      await leadCaptureApi.historical(id, input);
                      reload();
                      setNotice(t`Historical import queued.`);
                    })
                  }
                />
              </Section>
            )}
          </>
        )}
        {settings && tab === 'HISTORY' && (
          <Section>
            <LeadCaptureHistory
              forms={settings.forms}
              pages={settings.pages}
              report={report}
            />
          </Section>
        )}
      </SettingsPageContainer>
    </SettingsPageLayout>
  );
};

export const SettingsLeadCapture = () => {
  const currentWorkspace = useAtomStateValue(currentWorkspaceState);
  return currentWorkspace ? (
    <LeadCapturePage key={currentWorkspace.id} />
  ) : null;
};
