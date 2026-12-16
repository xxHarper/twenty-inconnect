import { fetchInconnectMessagingAttachment } from '@/inconnect-messaging/utils/fetchInconnectMessagingAttachment';
import type { InconnectMessagingMessage } from '@/inconnect-messaging/types/InconnectMessagingRead';
import { styled } from '@linaria/react';
import { useLingui } from '@lingui/react/macro';
import { atom, useStore } from 'jotai';
import { useCallback, useEffect, useState } from 'react';
import { themeCssVariables } from 'twenty-ui/theme-constants';

const StyledMedia = styled.img`
  border-radius: ${themeCssVariables.border.radius.md};
  display: block;
  max-height: 360px;
  max-width: 100%;
  object-fit: contain;
`;

const StyledSticker = styled(StyledMedia)`
  background: transparent;
  max-height: 220px;
  width: 220px;
`;

const StyledAudio = styled.audio`
  max-width: 100%;
`;

const StyledVideo = styled.video`
  border-radius: ${themeCssVariables.border.radius.md};
  max-height: 360px;
  max-width: 100%;
`;

const StyledAction = styled.button`
  background: transparent;
  border: 0;
  color: ${themeCssVariables.font.color.primary};
  cursor: pointer;
  font: inherit;
  padding: 0;
  text-decoration: underline;

  &:disabled {
    cursor: default;
  }
`;

type MessagingAttachment = InconnectMessagingMessage['media'][number];
type AvailableAttachment = MessagingAttachment & {
  id: string;
  accessUrl: string;
  contentType: string;
};
type Preview =
  | { state: 'idle' | 'loading' | 'error' }
  | { state: 'ready'; url: string };

const inlineImageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);

const AvailableMessagingAttachment = ({
  attachment,
}: {
  attachment: AvailableAttachment;
}) => {
  const { t, i18n } = useLingui();
  const { id, accessUrl, contentType, filename, size, type } = attachment;
  const image = type === 'IMAGE' || type === 'STICKER';
  const inlineImage = image && inlineImageTypes.has(contentType);
  const playableMedia = type === 'AUDIO' || type === 'VIDEO';
  const [preview, setPreview] = useState<Preview>({ state: 'idle' });
  const [downloadStatus, setDownloadStatus] = useState<
    'idle' | 'loading' | 'error'
  >('idle');
  const store = useStore();
  const [resources] = useState(() =>
    atom({
      previewRequest: null as AbortController | null,
      downloadRequest: null as AbortController | null,
      objectUrl: null as string | null,
    }),
  );

  const readAttachment = useCallback(
    (controller: AbortController) =>
      fetchInconnectMessagingAttachment({
        attachmentId: id,
        accessUrl,
        contentType,
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(45_000),
        ]),
      }),
    [id, accessUrl, contentType],
  );

  const releasePreview = useCallback(() => {
    const url = store.get(resources).objectUrl;
    if (url === null) return;

    URL.revokeObjectURL(url);
    store.set(resources, (current) => ({ ...current, objectUrl: null }));
  }, [resources, store]);

  const loadPreview = useCallback(async () => {
    if (store.get(resources).previewRequest !== null) return;

    const controller = new AbortController();
    store.set(resources, (current) => ({
      ...current,
      previewRequest: controller,
    }));
    setPreview({ state: 'loading' });

    try {
      const blob = await readAttachment(controller);
      if (controller.signal.aborted) return;

      releasePreview();
      const url = URL.createObjectURL(blob);
      store.set(resources, (current) => ({ ...current, objectUrl: url }));
      setPreview({ state: 'ready', url });
    } catch {
      if (!controller.signal.aborted) setPreview({ state: 'error' });
    } finally {
      if (store.get(resources).previewRequest === controller)
        store.set(resources, (current) => ({
          ...current,
          previewRequest: null,
        }));
    }
  }, [readAttachment, releasePreview, resources, store]);

  useEffect(() => {
    if (inlineImage) void loadPreview();

    return () => {
      store.get(resources).previewRequest?.abort();
      store.set(resources, (current) => ({ ...current, previewRequest: null }));
      store.get(resources).downloadRequest?.abort();
      store.set(resources, (current) => ({
        ...current,
        downloadRequest: null,
      }));
      releasePreview();
    };
  }, [inlineImage, loadPreview, releasePreview, resources, store]);

  const showPreviewError = () => {
    releasePreview();
    setPreview({ state: 'error' });
  };

  const download = async () => {
    if (store.get(resources).downloadRequest !== null) return;

    const controller = new AbortController();
    store.set(resources, (current) => ({
      ...current,
      downloadRequest: controller,
    }));
    setDownloadStatus('loading');

    try {
      const blob = await readAttachment(controller);
      if (controller.signal.aborted) return;

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename || t`Download attachment`;
      try {
        link.click();
      } finally {
        window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
      }
      setDownloadStatus('idle');
    } catch {
      if (!controller.signal.aborted) setDownloadStatus('error');
    } finally {
      if (store.get(resources).downloadRequest === controller)
        store.set(resources, (current) => ({
          ...current,
          downloadRequest: null,
        }));
    }
  };

  const MediaImage = type === 'STICKER' ? StyledSticker : StyledMedia;
  const showFilename =
    Boolean(filename) && (type === 'DOCUMENT' || type === 'CONTACT');

  return (
    <div>
      {type === 'CONTACT' && <div>{t`Shared contact`}</div>}
      {showFilename && <div>{filename}</div>}
      {type === 'DOCUMENT' && size != null && (
        <div>
          {new Intl.NumberFormat(i18n.locale, {
            style: 'unit',
            unit: 'kilobyte',
            maximumFractionDigits: 1,
          }).format(size / 1024)}
        </div>
      )}
      {preview.state === 'loading' && (
        <div role="status">{t`Loading preview…`}</div>
      )}
      {preview.state === 'error' && (
        <div>
          <div role="status">{t`Preview unavailable`}</div>
          <StyledAction type="button" onClick={() => void loadPreview()}>
            {t`Retry preview`}
          </StyledAction>
        </div>
      )}
      {playableMedia && preview.state === 'idle' && (
        <StyledAction type="button" onClick={() => void loadPreview()}>
          {type === 'AUDIO' ? t`Load audio` : t`Load video`}
        </StyledAction>
      )}
      {preview.state === 'ready' && (
        <>
          {inlineImage && (
            <a
              href={preview.url}
              target="_blank"
              rel="noreferrer"
              aria-label={t`Open image`}
            >
              <MediaImage
                src={preview.url}
                alt={
                  type === 'STICKER'
                    ? t`Sticker`
                    : filename || t`Received image`
                }
                loading="lazy"
                onError={showPreviewError}
              />
            </a>
          )}
          {type === 'AUDIO' && (
            <StyledAudio
              controls
              preload="metadata"
              src={preview.url}
              onError={showPreviewError}
            >
              {t`Audio playback is not supported by this browser.`}
            </StyledAudio>
          )}
          {type === 'VIDEO' && (
            <StyledVideo
              controls
              preload="metadata"
              src={preview.url}
              onError={showPreviewError}
            >
              {t`Video playback is not supported by this browser.`}
            </StyledVideo>
          )}
        </>
      )}
      <StyledAction
        type="button"
        disabled={downloadStatus === 'loading'}
        onClick={() => void download()}
      >
        {downloadStatus === 'loading' ? t`Downloading…` : t`Download`}
      </StyledAction>
      {downloadStatus === 'error' && (
        <div role="status">{t`Download failed`}</div>
      )}
    </div>
  );
};

export const InconnectMessagingMessageAttachment = ({
  attachment,
}: {
  attachment: MessagingAttachment;
}) => {
  const { t } = useLingui();

  if (
    attachment.availabilityState === 'PENDING' ||
    attachment.availabilityState === 'PROCESSING'
  ) {
    return <div>{t`Processing attachment…`}</div>;
  }

  const { accessUrl, contentType, id } = attachment;
  if (
    attachment.availabilityState !== 'AVAILABLE' ||
    !accessUrl ||
    !contentType ||
    !id
  ) {
    return <div>{t`File unavailable`}</div>;
  }

  return (
    <AvailableMessagingAttachment
      key={accessUrl + '|' + contentType}
      attachment={{ ...attachment, accessUrl, contentType, id }}
    />
  );
};
