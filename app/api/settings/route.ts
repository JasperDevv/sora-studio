import { fail, ok, parseJson } from "@/lib/http";
import { updateStore } from "@/lib/store";
import { AppSettings } from "@/types/studio";

interface Payload {
  settings: Partial<AppSettings>;
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  let settings: AppSettings | undefined;

  updateStore((store) => {
    settings = store.settings;
  });

  return ok({ settings });
}

export async function PATCH(request: Request) {
  const payload = await parseJson<Payload>(request);

  if (!payload.settings) {
    return fail("settings payload is required");
  }

  let settings: AppSettings | undefined;

  updateStore((store) => {
    store.settings = {
      ...store.settings,
      ...payload.settings,
      notifications: {
        ...store.settings.notifications,
        ...payload.settings.notifications
      },
      advanced: {
        ...store.settings.advanced,
        ...payload.settings.advanced
      }
    };

    settings = store.settings;
  });

  return ok({ settings });
}
