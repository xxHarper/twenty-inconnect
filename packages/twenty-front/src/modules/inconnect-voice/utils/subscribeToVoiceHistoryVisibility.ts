export const subscribeToVoiceHistoryVisibility = (refresh: () => void) => {
  const onVisible = () => {
    if (!document.hidden) refresh();
  };

  window.addEventListener('focus', onVisible);
  document.addEventListener('visibilitychange', onVisible);

  return () => {
    window.removeEventListener('focus', onVisible);
    document.removeEventListener('visibilitychange', onVisible);
  };
};
