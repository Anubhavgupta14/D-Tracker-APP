import * as Notifications from "expo-notifications";
import { router, useRootNavigationState, type Href } from "expo-router";
import { useEffect } from "react";
import { requestWakeTurn } from "./jarvis/wake";

/**
 * Opening the right screen when she taps a notification Anubhav sent from the admin
 * page (its data carries `url`), including when that tap is what launched the app.
 * Only these screens can be opened this way.
 */
const ALLOWED = new Set(["/surprise", "/jarvis", "/care"]);

/** The old automatic 4:30 reminder (removed): make sure no copy of it stays scheduled. */
const OLD_REMINDER_ID = "surprise-reminder";

export function useNotificationTaps() {
  useEffect(() => {
    void Notifications.cancelScheduledNotificationAsync(OLD_REMINDER_ID).catch(() => {});
  }, []);

  const response = Notifications.useLastNotificationResponse();
  const navReady = !!useRootNavigationState()?.key;
  useEffect(() => {
    if (!navReady || !response || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const data = response.notification.request.content.data;
    const url = data?.url;
    if (typeof url !== "string" || !ALLOWED.has(url)) return;
    void Notifications.clearLastNotificationResponseAsync().catch(() => {});
    // "Yes, Miss Dhruvi? Tap to talk": open Jarvis already listening.
    if (data?.wake === true) requestWakeTurn();
    else router.push(url as Href);
  }, [response, navReady]);
}
