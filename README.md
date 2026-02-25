# Sora Studio (Full Functional Build)

Production-style Sora web app built with Next.js App Router.

## Included features

- Project and job management with autosave, duplication, archive/delete, tags, and version history.
- Prompt control panel (main/negative prompts, templates, presets, history, favorites, optimizer).
- Video settings panel (model, duration, resolution, aspect ratio, FPS).
- Batch and variation generation (variants, seed controls, queue).
- Reference image uploads with resolution validation and role assignment.
- Remix panel with source selection and side-by-side compare.
- Long-video builder with one-click 60s flow, segment chaining, continuity frame carryover.
- Timeline editor with drag reorder, rename, trim metadata, replace/delete clips.
- Auto stitching job and export/download endpoints (MP4, thumbnail, spritesheet, last frame).
- Webhook endpoint for `video.completed` and `video.failed`.
- Queue/progress monitoring with status, progress bars, ETA, queue position, cancel/retry.
- Video library dashboard with preview, download, remix, delete, add-to-timeline.
- Storage tools (archive local, prune unused, optional provider delete).
- Advanced/client settings (safe prompt validator toggle, watermark/branding/subtitles/music flags).
- Optional power features: AI storyboard generator + script-to-video segment pipeline.

## Stack

- Next.js + React + TypeScript
- Local JSON persistence (`.data/store.json`)
- In-process worker/queue
- OpenAI Video API integration for real Sora mode
- Mock mode fallback for fully local function
- ffmpeg-static for generated clips, frames, spritesheets, and stitching

## Run locally

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open: `http://localhost:3000`

## Real Sora mode

Preferred flow: leave `OPENAI_API_KEY` empty and connect your key in the app UI (`Connect API Key`).

- The key is stored as an HTTP-only cookie per browser session.
- This allows multi-user testing where each person uses their own API key.

Optional fallback: set `OPENAI_API_KEY` in `.env.local` if you want a single server key for all users.

If `SORA_MODE=mock`, generation runs in mock mode.

### Supported OpenAI video routes used

- `POST /v1/videos`
- `GET /v1/videos/{video_id}`
- `GET /v1/videos/{video_id}/content?variant=video|thumbnail|spritesheet`
- `POST /v1/videos/{video_id}/remix`
- `GET /v1/videos`
- `DELETE /v1/videos/{video_id}`

## Webhook endpoint

`POST /api/webhooks/sora`

Payload types handled:
- `video.completed`
- `video.failed`

If `SORA_WEBHOOK_SECRET` is set, pass it in `x-sora-webhook-secret`.

## Notes

- Runtime storage is filesystem-based:
- local defaults: `./.data` and `./generated`
- Vercel defaults: `/tmp/sora-studio/.data` and `/tmp/sora-studio/generated`
- Local archive copies go to `<dataDir>/archives`.
- This build is app-router fullstack with queue workers in-process. For high scale, move queue/worker to dedicated services.
