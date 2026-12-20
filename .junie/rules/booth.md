# Event station

- A visitor can use one screen and the offline HTML with no network, storage or pop-ups.
- Keep the spectator optional. One game clock drives both windows. The spectator cannot control play.
- Keep per-visitor state separate from the local top five and personal records. Booth days use
  the venue's local calendar. Daily Challenge uses UTC.
- Check every entry point to shared UI. Scope event handlers and scheduled work to the lifetime
  of their owner. Reopening or switching modes must never inherit a previous visit's callbacks.
