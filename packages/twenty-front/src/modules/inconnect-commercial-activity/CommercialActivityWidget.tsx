import {
  commercialHistorySchema,
  commercialSummarySchema,
  type CommercialHistory,
  type CommercialSummary,
} from '@/inconnect-commercial-activity/commercialActivityApi';
import {
  StyledActivity,
  StyledChannel,
  StyledChannelHeader,
  StyledChannelHeading,
  StyledChannelTotal,
  StyledChannels,
  StyledHint,
  StyledHistory,
  StyledLastActivity,
  StyledMetrics,
  StyledToolbar,
} from '@/inconnect-commercial-activity/CommercialActivityWidget.styles';
import { useCommercialActivity } from '@/inconnect-commercial-activity/useCommercialActivity';
import { CommunicationChannelFilter } from '@/inconnect-communication-channel/components/CommunicationChannelFilter';
import { useObjectMetadataItems } from '@/object-metadata/hooks/useObjectMetadataItems';
import { useLayoutRenderingContext } from '@/ui/layout/contexts/LayoutRenderingContext';
import { useLingui } from '@lingui/react/macro';
import { Fragment, useState } from 'react';
import { TintedIconTile } from 'twenty-ui/data-display';
import {
  IconBrandWhatsapp,
  IconMail,
  IconPhone,
  IconRefresh,
} from 'twenty-ui/icon';
import { Button } from 'twenty-ui/input';

type ActivityState = 'loading' | 'denied' | 'unavailable' | 'error';

const channelIcons = {
  voice: { Icon: IconPhone, color: 'blue' },
  whatsapp: { Icon: IconBrandWhatsapp, color: 'green' },
  email: { Icon: IconMail, color: 'gray' },
};

type ActivityChannel = keyof typeof channelIcons;

const ChannelHeading = ({
  channel,
  title,
}: {
  channel: ActivityChannel;
  title: string;
}) => {
  const { Icon, color } = channelIcons[channel];

  return (
    <StyledChannelHeading>
      <div aria-hidden="true">
        <TintedIconTile Icon={Icon} color={color} />
      </div>
      <h3>{title}</h3>
    </StyledChannelHeading>
  );
};

const ActivityNotice = ({ state }: { state: ActivityState }) => {
  const { t } = useLingui();
  const labels = {
    loading: t`Loading activity…`,
    denied: t`You do not have access to this activity.`,
    unavailable: t`Activity is not available for this channel.`,
    error: t`Activity could not be loaded.`,
  };

  return (
    <StyledHint role={state === 'error' ? 'alert' : 'status'}>
      {labels[state]}
    </StyledHint>
  );
};

const ChannelMetrics = ({
  channel,
  title,
  total,
  rows,
  empty,
}: {
  channel: ActivityChannel;
  title: string;
  total: string;
  rows: [string, string][];
  empty: boolean;
}) => {
  const { t } = useLingui();

  return (
    <StyledChannel aria-label={title}>
      <StyledChannelHeader>
        <ChannelHeading channel={channel} title={title} />
        <StyledChannelTotal>
          <dt>{t`Total`}</dt>
          <dd>{total}</dd>
        </StyledChannelTotal>
      </StyledChannelHeader>
      {empty && <StyledHint>{t`No activity yet.`}</StyledHint>}
      <StyledMetrics>
        {rows.map(([label, value]) => (
          <Fragment key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </Fragment>
        ))}
      </StyledMetrics>
    </StyledChannel>
  );
};

const ChannelNotice = ({
  channel,
  title,
  state,
}: {
  channel: ActivityChannel;
  title: string;
  state: Exclude<ActivityState, 'loading'>;
}) => {
  const { t } = useLingui();
  const labels = {
    denied: t`Access denied`,
    unavailable: t`Unavailable`,
    error: t`Could not load`,
  };

  return (
    <StyledChannel aria-label={title}>
      <StyledChannelHeader>
        <ChannelHeading channel={channel} title={title} />
        <StyledHint role={state === 'error' ? 'alert' : 'status'}>
          {labels[state]}
        </StyledHint>
      </StyledChannelHeader>
    </StyledChannel>
  );
};

const CommercialActivitySummary = ({
  summary,
}: {
  summary: CommercialSummary;
}) => {
  const { t, i18n } = useLingui();
  const formatNumber = new Intl.NumberFormat(i18n.locale);
  const seconds = new Intl.NumberFormat(i18n.locale, {
    style: 'unit',
    unit: 'second',
  });
  const formatDate = new Intl.DateTimeFormat(i18n.locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const { voice, whatsapp, email, lastActivityAt } = summary;

  return (
    <>
      <StyledLastActivity>
        <span>{t`Last activity`}</span>
        {lastActivityAt ? (
          <time dateTime={lastActivityAt}>
            {formatDate.format(new Date(lastActivityAt))}
          </time>
        ) : (
          t`No date available`
        )}
      </StyledLastActivity>
      <StyledChannels>
        {voice.state === 'available' ? (
          <ChannelMetrics
            channel="voice"
            title={t`Phone`}
            total={formatNumber.format(voice.data.total)}
            empty={voice.data.total === 0}
            rows={[
              [t`Incoming`, formatNumber.format(voice.data.inbound)],
              [t`Outgoing`, formatNumber.format(voice.data.outbound)],
              [t`10 s or more`, formatNumber.format(voice.data.long)],
              [t`Under 10 s`, formatNumber.format(voice.data.short)],
              [
                t`Confirmed duration`,
                voice.data.durationSeconds === null
                  ? t`Unavailable`
                  : seconds.format(BigInt(voice.data.durationSeconds)),
              ],
              [
                t`Duration unconfirmed`,
                formatNumber.format(voice.data.durationUnknown),
              ],
            ]}
          />
        ) : (
          <ChannelNotice channel="voice" title={t`Phone`} state={voice.state} />
        )}
        {whatsapp.state === 'available' ? (
          <ChannelMetrics
            channel="whatsapp"
            title="WhatsApp"
            total={formatNumber.format(whatsapp.data.total)}
            empty={whatsapp.data.total === 0}
            rows={[
              [t`Incoming`, formatNumber.format(whatsapp.data.inbound)],
              [t`Outgoing`, formatNumber.format(whatsapp.data.outbound)],
              [t`Failed`, formatNumber.format(whatsapp.data.failed)],
            ]}
          />
        ) : (
          <ChannelNotice
            channel="whatsapp"
            title="WhatsApp"
            state={whatsapp.state}
          />
        )}
        <ChannelNotice channel="email" title={t`Email`} state={email.state} />
      </StyledChannels>
    </>
  );
};

const ActivityHistoryRows = ({ history }: { history: CommercialHistory }) => {
  const { t, i18n } = useLingui();
  const formatDate = new Intl.DateTimeFormat(i18n.locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const seconds = new Intl.NumberFormat(i18n.locale, {
    style: 'unit',
    unit: 'second',
  });
  const labels: Record<string, string> = {
    answered: t`Answered`,
    'no-answer': t`No answer`,
    busy: t`Busy`,
    canceled: t`Canceled`,
    declined: t`Declined`,
    failed: t`Failed`,
    connecting: t`Connecting`,
    ringing: t`Ringing`,
    INBOUND: t`Received`,
    QUEUED: t`Queued`,
    SENDING: t`Sending`,
    SENT: t`Sent`,
    DELIVERED: t`Delivered`,
    READ: t`Read`,
    FAILED: t`Failed`,
    UNKNOWN: t`Unknown`,
  };

  return (
    <>
      {history.voice !== 'available' && (
        <ChannelNotice channel="voice" title={t`Phone`} state={history.voice} />
      )}
      {history.whatsapp !== 'available' && (
        <ChannelNotice
          channel="whatsapp"
          title="WhatsApp"
          state={history.whatsapp}
        />
      )}
      <ChannelNotice channel="email" title={t`Email`} state={history.email} />
      {history.rows.length === 0 &&
        (history.voice === 'available' || history.whatsapp === 'available') && (
          <StyledHint role="status">{t`No activity on this page.`}</StyledHint>
        )}
      {history.rows.length > 0 && (
        <StyledHistory aria-label={t`Commercial activity history`}>
          {history.rows.map((row) => (
            <li key={`${row.channel}:${row.id}`}>
              <span>
                <strong>
                  {row.channel === 'voice' ? t`Phone` : 'WhatsApp'}
                </strong>
                {' · '}
                {row.direction === 'inbound' ? t`Incoming` : t`Outgoing`}
                {' · '}
                {labels[row.status] ?? t`Unknown`}
                {row.channel === 'voice' && (
                  <>
                    {' '}
                    {' · '}
                    {row.durationSeconds === null
                      ? t`Duration unconfirmed`
                      : seconds.format(row.durationSeconds)}
                  </>
                )}
              </span>
              <time dateTime={row.occurredAt}>
                {formatDate.format(new Date(row.occurredAt))}
              </time>
            </li>
          ))}
        </StyledHistory>
      )}
    </>
  );
};

const CommercialActivityHistory = ({
  recordPath,
  revision,
  channelId,
  onChannelChange,
}: {
  recordPath: string;
  revision: number;
  channelId?: string;
  onChannelChange: (channelId?: string) => void;
}) => {
  const { t } = useLingui();
  const [cursors, setCursors] = useState<string[]>([]);
  const cursor = cursors.at(-1);
  const query = new URLSearchParams({ view: 'history' });

  if (cursor) query.set('before', cursor);
  if (channelId !== undefined) query.set('channelId', channelId);

  const path = `${recordPath}?${query}`;
  const history = useCommercialActivity(
    path,
    commercialHistorySchema,
    revision,
  );

  const nextCursor =
    history.state === 'available' ? history.data.nextCursor : null;

  return (
    <>
      {history.state === 'available' ? (
        <>
          <CommunicationChannelFilter
            channels={history.data.channels ?? []}
            channelId={channelId}
            onChange={onChannelChange}
          />
          <ActivityHistoryRows history={history.data} />
        </>
      ) : (
        <ActivityNotice state={history.state} />
      )}
      {(cursors.length > 0 || nextCursor) && (
        <StyledToolbar>
          <Button
            title={t`Previous page`}
            ariaLabel={t`Previous page`}
            size="small"
            disabled={cursors.length === 0}
            onClick={() => setCursors((current) => current.slice(0, -1))}
          />
          <Button
            title={t`Next page`}
            ariaLabel={t`Next page`}
            size="small"
            disabled={!nextCursor}
            onClick={() =>
              nextCursor && setCursors((current) => [...current, nextCursor])
            }
          />
        </StyledToolbar>
      )}
    </>
  );
};

const CommercialActivitySummaryView = ({
  recordPath,
  revision,
  channelId,
  onChannelChange,
}: {
  recordPath: string;
  revision: number;
  channelId?: string;
  onChannelChange: (channelId?: string) => void;
}) => {
  const path =
    channelId === undefined
      ? recordPath
      : `${recordPath}?channelId=${encodeURIComponent(channelId)}`;
  const summary = useCommercialActivity(
    path,
    commercialSummarySchema,
    revision,
  );

  return summary.state === 'available' ? (
    <>
      <CommunicationChannelFilter
        channels={summary.data.channels ?? []}
        channelId={channelId}
        onChange={onChannelChange}
      />
      <CommercialActivitySummary summary={summary.data} />
    </>
  ) : (
    <ActivityNotice state={summary.state} />
  );
};

const CommercialActivityRecord = ({ recordPath }: { recordPath: string }) => {
  const { t } = useLingui();
  const [showHistory, setShowHistory] = useState(false);
  const [revision, setRevision] = useState(0);
  const [channelId, setChannelId] = useState<string>();
  const viewLabel = showHistory ? t`Summary` : t`History`;
  const refreshLabel = t`Refresh`;

  return (
    <StyledActivity aria-label={t`Commercial activity`}>
      <StyledToolbar>
        <Button
          title={viewLabel}
          ariaLabel={viewLabel}
          size="small"
          variant="secondary"
          onClick={() => setShowHistory((current) => !current)}
        />
        <Button
          title={refreshLabel}
          ariaLabel={refreshLabel}
          Icon={IconRefresh}
          size="small"
          variant="tertiary"
          onClick={() => setRevision((current) => current + 1)}
        />
      </StyledToolbar>
      {showHistory ? (
        <CommercialActivityHistory
          key={channelId ?? ''}
          recordPath={recordPath}
          revision={revision}
          channelId={channelId}
          onChannelChange={setChannelId}
        />
      ) : (
        <CommercialActivitySummaryView
          recordPath={recordPath}
          revision={revision}
          channelId={channelId}
          onChannelChange={setChannelId}
        />
      )}
    </StyledActivity>
  );
};

export const CommercialActivityWidget = () => {
  const { targetRecordIdentifier } = useLayoutRenderingContext();
  const { objectMetadataItems } = useObjectMetadataItems();
  const object = objectMetadataItems.find(
    ({ nameSingular }) =>
      nameSingular === targetRecordIdentifier?.targetObjectNameSingular,
  );

  if (!object || !targetRecordIdentifier)
    return <ActivityNotice state="unavailable" />;

  const recordPath = `${encodeURIComponent(object.id)}/${encodeURIComponent(targetRecordIdentifier.id)}`;

  return <CommercialActivityRecord key={recordPath} recordPath={recordPath} />;
};
