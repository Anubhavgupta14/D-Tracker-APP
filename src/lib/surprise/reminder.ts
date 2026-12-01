import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import { router, useRootNavigationState } from "expo-router";
import { useEffect } from "react";
import { Platform } from "react-native";
import { useAppState } from "@/lib/store";
import { hasPortrait, useSurpriseOpened } from "./index";

/**
 * "Something's waiting for you" at 4:30 PM, when her day calms down, every day until she
 * opens the gift. It's a local notification scheduled on her phone (no server push), so it
 * works on the installed APK, which has no Firebase setup for remote pushes. It's scheduled
 * the first time the app runs this code, and cancelled as soon as she opens the surprise.
 */
export const REMINDER_TIME = { hour: 16, minute: 30 };

const ID = "surprise-reminder";
const CHANNEL = "surprise";
const ROUTE = "/surprise";

async function schedule(partnerName: string) {
  try {
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        name: "Surprises",
        importance: AndroidImportance.HIGH,
        vibrationPattern: [0, 180, 120, 180],
      });
    }
    let { status, canAskAgain } = await Notifications.getPermissionsAsync();
    if (status !== "granted" && canAskAgain) ({ status } = await Notifications.requestPermissionsAsync());
    if (status !== "granted") return;
    // Same identifier every time, so this replaces rather than stacks up.
    await Notifications.scheduleNotificationAsync({
      identifier: ID,
      content: {
        title: "Something's waiting for you 🎁",
        body: `A little surprise from ${partnerName}. Open it now 💗`,
        data: { url: ROUTE },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, channelId: CHANNEL, ...REMINDER_TIME },
    });
  } catch {
    /* no permission or not supported: the gift on Today still waits for her */
  }
}

function cancel() {
  void Notifications.cancelScheduledNotificationAsync(ID).catch(() => {});
}

/**
 * Keeps the 4:30 reminder scheduled while the gift is unopened, and opens the portrait
 * when she taps it (also when the tap is what launched the app). Mount once, inside the
 * signed-in app.
 */
export function useSurpriseReminder() {
  const opened = useSurpriseOpened();
  const { settings } = useAppState();

  useEffect(() => {
    if (!hasPortrait) return;
    if (opened) cancel();
    else void schedule(settings.partnerName);
  }, [opened, settings.partnerName]);

  const response = Notifications.useLastNotificationResponse();
  const navReady = !!useRootNavigationState()?.key;
  useEffect(() => {
    if (!navReady || !response || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const { identifier, content } = response.notification.request;
    if (identifier !== ID && content.data?.url !== ROUTE) return;
    void Notifications.clearLastNotificationResponseAsync().catch(() => {});
    router.push(ROUTE);
  }, [response, navReady]);
}
