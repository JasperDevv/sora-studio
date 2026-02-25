import { ok } from "@/lib/http";
import { updateStore } from "@/lib/store";
import { NotificationItem } from "@/types/studio";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  let notifications: NotificationItem[] = [];

  updateStore((store) => {
    notifications = store.notifications;
  });

  return ok({ notifications });
}

export async function DELETE() {
  updateStore((store) => {
    store.notifications = [];
  });

  return ok({ cleared: true });
}
