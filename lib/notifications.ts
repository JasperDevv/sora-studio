import { nowIso, uid } from "@/lib/helpers";
import { readStore, updateStore } from "@/lib/store";
import { NotificationItem } from "@/types/studio";

export function addNotification(level: NotificationItem["level"], title: string, message: string, relatedJobId?: string) {
  const item: NotificationItem = {
    id: uid("note"),
    level,
    title,
    message,
    relatedJobId,
    createdAt: nowIso()
  };

  updateStore((store) => {
    store.notifications.unshift(item);
    store.notifications = store.notifications.slice(0, 200);
  });

  return item;
}

async function postJson(url: string, payload: unknown) {
  await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload)
  });
}

export async function dispatchExternalNotifications(title: string, message: string) {
  const store = readStore();
  const { slackWebhookUrl, telegramWebhookUrl } = store.settings.notifications;

  const tasks: Promise<unknown>[] = [];

  if (slackWebhookUrl) {
    tasks.push(
      postJson(slackWebhookUrl, {
        text: `*${title}*\n${message}`
      })
    );
  }

  if (telegramWebhookUrl) {
    tasks.push(
      postJson(telegramWebhookUrl, {
        text: `${title}\n${message}`
      })
    );
  }

  await Promise.allSettled(tasks);
}
